-- Cube Academy — migrazione 11: verifica a due passaggi (codice via email) controllata anche dal database.
-- Esegui nel SQL Editor di Supabase DOPO le migrazioni 9 e 10. È idempotente e NON cambia nulla finché non accendi l'interruttore (vedi sotto).
--
-- Perché serve: il pannello legge e scrive corsi, eventi e iscrizioni direttamente da Supabase, con il token dell'utente.
-- Le rotte /api/admin del sito chiedono già il codice, ma senza questa migrazione chi conosce email e password potrebbe
-- parlare direttamente con Supabase e saltare la verifica. Con questa, le regole di sicurezza (RLS) pretendono anche la verifica.
--
-- Livelli interessati: administrator e superuser. Il trainer non è toccato.
-- Il codice del sito scrive nel profilo dell'utente (app_metadata.mfa_until) fino a quando vale la verifica; il token ne porta copia.
--
-- ORDINE (importante, per non restare fuori dal pannello):
--   1. pubblica il sito con la verifica a due passaggi e controlla che l'accesso con il codice funzioni;
--   2. esegui questo file (non cambia ancora nessun comportamento);
--   3. accendi l'interruttore:   update public.admin_security set require_2fa = true where id = 1;
--   Per spegnerlo in caso di problemi:   update public.admin_security set require_2fa = false where id = 1;

create table if not exists public.admin_security (
  id int primary key default 1 check (id = 1),
  require_2fa boolean not null default false
);
insert into public.admin_security (id) values (1) on conflict (id) do nothing;
alter table public.admin_security enable row level security; -- nessuna policy: non leggibile dal client

-- La verifica è a posto? Vero se l'interruttore è spento, oppure se il token porta una verifica ancora valida (millisecondi dal 1970).
create or replace function public.admin_mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select not coalesce((select require_2fa from public.admin_security where id = 1), false)
      or coalesce(nullif(auth.jwt() -> 'app_metadata' ->> 'mfa_until', '')::numeric, 0) > extract(epoch from now()) * 1000;
$$;

-- livello dell'utente: per administrator e superuser, senza verifica valida, è come se non fossero abilitati
create or replace function public.admin_role() returns text
language sql stable security definer set search_path = public as $$
  select case when ruolo in ('administrator', 'superuser') and not public.admin_mfa_ok() then null else ruolo end
  from public.admin_emails
  where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

-- is_admin() è usata dalle regole di corsi, eventi, iscrizioni e storage (un trainer non è amministratore)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_emails
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and ruolo in ('administrator', 'superuser')
  ) and public.admin_mfa_ok();
$$;

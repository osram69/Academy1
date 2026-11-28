# Cube Academy — sito + gestione corsi

Sito React in un'app **Next.js** (come romaofficesharing.it). I corsi
vivono in un database **Supabase** (Postgres) e il sito li legge dal browser; iscrizioni e pagamenti
(Stripe, PayPal, SumUp, bonifico) passano dal server, che custodisce le chiavi segrete. Il pannello
`/admin` sostituisce il plugin WordPress "Cube Academy - Gestione Corsi".

## Area materiali (`/materiali`)

Pagine separate dal sito (nessun link dalla home, `noindex`, `Disallow` in robots) per distribuire slide e materiali.
Tutto vive in `MATERIALI_DIR`, una cartella **fuori dall'app**, così file, utenti e chiave di sessione restano tra un build e l'altro
(su Hostinger: `/home/<utente>/domains/cubeacademy.eu/hbuilds/cpsaf_training`, vedi `.env.example`):

```
<MATERIALI_DIR>/pubblico/…              scaricabili senza login da /materiali/p/<percorso>; la cartella non è elencabile (404)
<MATERIALI_DIR>/riservato/<corso>/…     con login: elenco e download, solo per gli utenti abilitati a quel corso
<MATERIALI_DIR>/_config/users.json      utenti (password salvate come hash scrypt)
<MATERIALI_DIR>/_config/session.secret  chiave dei cookie, creata da sola
```

- **Studente**: vede solo le cartelle `riservato/` a cui è abilitato e scarica.
- **Trainer** (`"role": "trainer"`): in più carica file, crea ed elimina cartelle e file (anche in `pubblico/`, dove vede il link da condividere).
  Con `folders: ["*"]` accede a tutti i corsi e può creare/eliminare le cartelle corso di primo livello.
- **Pannello admin** (`/admin/materiali`): scheda **File** (sfoglia corsi e cartella pubblica, carica, crea ed elimina cartelle e file,
  copia il link dei file pubblici) e scheda **Utenti**.
- **Pagina dello studente**: dopo il login vede solo i suoi corsi, con numero di file e ultimo aggiornamento, in sola lettura.
  Gli account di `/materiali` sono separati da quelli del pannello (Supabase): lo studente non ha accesso a `/admin`.
- **Utenti**: si gestiscono dal pannello, in `/admin/materiali` (nome utente, email, ruolo, cartelle). Alla creazione l'utente riceve
  un'email d'invito con il link per scegliere la password (valido 7 giorni); si può anche impostarla a mano. Serve la posta SMTP
  (`SMTP_*`, come per le iscrizioni). Si accede con nome utente **o** email.
- **Password dimenticata**: dalla pagina di accesso (`/materiali/password-dimenticata`) l'utente riceve un link valido 1 ora e a uso
  singolo; la risposta è la stessa anche se l'indirizzo non esiste, con limiti di richieste per IP e per account. Cambiando password
  le sessioni aperte e gli altri link già emessi smettono di valere.
- Alternativa da riga di comando (senza posta): `node --env-file=.env scripts/materiali-utente.mjs aggiungi <utente> <cartella[,cartella]|*> <studente|trainer> [password]`
  (anche `password`, `rimuovi`, `elenco`); poi carica `users.json` via FTP in `_config/`. Gli utenti creati così non hanno email:
  aggiungila dal pannello per abilitare il reset.
- Il caricamento è limitato da `MATERIALI_MAX_UPLOAD_MB` (default 200) e dal limite del proxy del server.

## Deploy su Hostinger (app Next.js)

Il progetto è un'app **Next.js** (come romaofficesharing.it): l'interfaccia è una single-page app a rotte con
percorsi veri (`/corsi`, `/admin`, ...) e le API di iscrizione e pagamento sono Route Handler (`src/app/api`).

1. hPanel → **Siti web → Aggiungi sito → App Node.js**, collega il repository GitHub (branch `main`).
2. Framework **Next.js**, Node 20+, build `npm run build`, output `.next`, start `npm start`.
3. **Environment variables**: copia i nomi da `.env.example` (stessi nomi di romaofficesharing:
   `STRIPE_SECRET_TEST`, `PAYPAL_CLIENT_ID_TEST`, `SUMUP_API_KEY_TEST`, `BANK_IBAN`, ...) più
   `SITE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL` e
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` (queste ultime servono **al momento della build**; vanno bene anche i
   vecchi nomi `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`).
4. Supabase → SQL Editor: esegui `supabase/orders.sql` (tabella `iscrizioni`, accessibile solo al server) e poi
   `supabase/migrazione-2.sql` (modalità di fruizione dei corsi e tabella `impostazioni`) e
   `supabase/migrazione-3.sql` (sconto privati per corso e ambito dei codici sconto),
   `supabase/migrazione-4.sql` (workshop: immagine, link LinkedIn, archivio immagini),
   `supabase/migrazione-5.sql` (tabella eventi gestita dal pannello) e
   `supabase/migrazione-6.sql` (titolo dei workshop nelle altre lingue) e
   `supabase/migrazione-9.sql` (livelli degli amministratori: **superuser** = tutto; **administrator** = tutto tranne Impostazioni;
   chi è già amministratore diventa superuser. Il livello si assegna da Impostazioni → Amministratori).
5. Webhook: Stripe → `https://<dominio>/api/webhook/stripe`, PayPal → `https://<dominio>/api/webhook/paypal`.
   (SumUp non ha webhook firmati: il pagamento è verificato dal server al ritorno dal checkout.)
6. Per passare in produzione: valorizza le chiavi live e, da `/admin/impostazioni`, porta il metodo da Sandbox a Live.
7. Email: imposta `SMTP_HOST` (es. `smtp.hostinger.com`), `SMTP_PORT` (465), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`,
   `MAIL_FROM_NAME` (e, se vuoi cambiarli, `MAIL_STAFF_TO` / `MAIL_STAFF_CC`: di default entrambi
   `info@cubeacademy.eu`). Senza SMTP le iscrizioni funzionano ma le email non partono.
   Lo stesso SMTP serve al **modulo di contatto** (`/contatti`): il messaggio arriva a `MAIL_STAFF_TO` con
   Reply-To del mittente, e il mittente riceve una copia.
   **Traduzioni automatiche**: il pulsante «Traduci per le altre lingue» dei workshop e degli eventi usa Claude se
   imposti `ANTHROPIC_API_KEY` (modello in `TRANSLATE_MODEL`, default `claude-haiku-5-5`); senza chiave ripiega
   sul servizio gratuito MyMemory (qualità inferiore e limite giornaliero, alzabile con `TRANSLATE_EMAIL`).
   Per i testi HTML (descrizione dei corsi) tag e link restano identici e si traduce solo il testo; con il servizio gratuito la qualità è inferiore, con Claude è nettamente migliore. Il risultato va sempre controllato prima di salvare.
8. Verifica: `https://<dominio>/api/config` deve rispondere con un JSON (`privateDiscount`, `methods`).

Il server calcola prezzo, sconti e IVA da solo (il browser non decide l'importo), accetta al massimo
12 partecipanti per edizione (limite iSAQB con un solo docente) e verifica ogni pagamento direttamente
sul provider prima di segnare l'ordine come pagato. Un metodo senza chiavi configurate resta disattivato.

## SEO e indirizzi

Gli indirizzi sono percorsi veri (`/corsi`, `/corso/<id>-<descrizione>`, `/eventi/<id>-<titolo>`, `/contatti`, `/privacy`,
`/condizioni`, `/cookie-policy`): per ciascuno il server consegna titolo, descrizione, canonical, Open Graph e dati
strutturati (Course, Event, ItemList, BreadcrumbList, Organization), letti dal database e rinfrescati ogni 5 minuti.
`/sitemap.xml` e `/robots.txt` si generano da soli (corsi in programma ed eventi inclusi); un corso concluso o inesistente
risponde 404. I vecchi indirizzi con hash (`/#/corso/12`) e gli indirizzi brevi (`/corso/12`) si portano al nuovo.
Il dominio si imposta con `SITE_URL` (default `https://cubeacademy.eu`): da lui dipendono canonical, hreflang, sitemap, dati
strutturati e gli indirizzi di ritorno dai pagamenti. Il vecchio dominio `academy.cubeng.eu` e la variante `www.` hanno un
redirect permanente verso `SITE_URL` (stesso percorso; fanno eccezione `/api`, `/_next` e `/pagamento`, dove i webhook dei
provider non seguono i redirect), configurato in `next.config.ts`.

I vecchi indirizzi del sito WordPress (`/corsi-it/`, `/en/...`, `/de/...`, `/fr/...`, moduli di iscrizione, articoli sugli eventi)
hanno un redirect permanente verso la pagina equivalente: l'elenco è in `next.config.ts` (`redirects()`).

## Lingue (IT · EN · FR · DE)

Il sito pubblico è tradotto in quattro lingue; il pannello `/admin` resta in italiano. Ogni lingua ha i suoi indirizzi:
l'italiano è senza prefisso (`/corsi`), le altre stanno sotto `/en`, `/fr`, `/de` (`/en/corsi`). La lingua si sceglie
dal selettore in alto, che apre la stessa pagina nella lingua scelta; non c'è un cambio automatico in base al browser,
così ogni indirizzo mostra sempre la stessa lingua. Titoli, descrizioni, canonical, `hreflang` e sitemap sono generati
per ogni lingua dal server (`src/lib/page-seo.ts`, testi in `src/lib/seo-text.ts`). I link interni nel codice si scrivono
senza prefisso: li completa `navigate()` e, nel DOM, `installLangLinks()` in `src/lib/nav.ts`.
I testi stanno in `src/i18n/{en,fr,de}.ts`: la chiave è il testo italiano usato nel codice con `t("...")`.
Un testo senza traduzione compare in italiano. Luogo e lingua dei corsi vengono dalle colonne
`luogo_xx`/`lingua_xx` del database, già modificabili dal pannello.

## Privacy e cookie

Informativa privacy e cookie policy (IT/EN/FR/DE) stanno in `src/legal/content.ts` e si aprono come pagine
(`/privacy`, `/cookie-policy`) e come popup dal footer, dal banner e dal consenso privacy dei moduli.
All'apertura del sito il banner chiede la scelta sui cookie (necessari, analitici, marketing; si riapre da
"Impostazioni cookie" nel footer). Google Tag Manager si attiva solo con `NEXT_PUBLIC_GTM_ID` e dopo il consenso.
I testi vanno rivisti dal titolare / dal consulente legale prima della pubblicazione.

### Misurazione e conversioni (GTM · GA4 · Google Ads)

Con `NEXT_PUBLIC_GTM_ID` impostato e dopo il consenso agli analitici, il sito scrive questi eventi nel `dataLayer`
(`src/lib/track.ts`; nomi degli eventi consigliati di GA4, importi in euro):

| Evento | Quando | Uso consigliato |
| --- | --- | --- |
| `view_item` | scheda di un'edizione (una volta per edizione e sessione) | pubblico, funnel |
| `begin_checkout` | apertura del modulo d'iscrizione | funnel, remarketing |
| `generate_lead` (`form: "contatto"`) | invio del modulo di contatto riuscito | conversione secondaria |
| `generate_lead` (`form: "iscrizione_bonifico"`) | iscrizione registrata con bonifico, da pagare | conversione secondaria |
| `purchase` | pagamento riuscito (`transaction_id` = riferimento ordine) | **conversione principale** |

`purchase` e il lead da bonifico portano il valore IVA esclusa; non partono per gli ordini di prova (sandbox) e una sola volta per ordine,
anche se la pagina viene ricaricata. Senza consenso non parte nulla e GTM non si carica.

Per usarli: in GTM un tag "GA4 – Evento" con l'evento dal `dataLayer` per ciascuno; in GA4 segna `purchase` e `generate_lead`
come eventi chiave; in Google Ads (Obiettivi → Conversioni) importa da GA4 `purchase` come azione principale e `generate_lead`
come secondaria, e imposta l'offerta della campagna sulle conversioni solo quando ce ne sono abbastanza.

## Pannello di gestione (`/admin`)

- **Corsi**: edizioni, prezzi, early bird, posti, modalità di fruizione e calendario delle sessioni.
- **Iscrizioni**: elenco degli ordini (sandbox marcati "prova").
- **Impostazioni**: metodi di pagamento attivi, sandbox/live per ogni provider (con l'elenco delle variabili
  d'ambiente mancanti), sconto privati (default 50% sul listino, in aggiunta all'early bird) e codici sconto
  globali con periodo di validità e tipologie di fatturazione. Le modifiche valgono entro pochi secondi.

Sviluppo locale: `npm run dev` (sito e API sulla stessa porta, 3000).

### Indirizzo del pannello

Di default è `/admin`. In produzione imposta `NEXT_PUBLIC_ADMIN_PATH` (per esempio `/gestione-k7q2m9x4`) nelle variabili di build di Hostinger e
ricompila: il pannello passa a quell'indirizzo e `/admin` mostra la home. Non è una protezione da sola (la protezione è l'accesso con la verifica
a due passaggi), serve a non essere trovati dai tentativi automatici. Non scrivere il valore in documenti pubblici: il repository è pubblico.

### Verifica a due passaggi

Per **administrator** e **superuser** (non per i trainer; gli studenti usano l'area `/materiali`, che è un'altra cosa), dopo email e password il sito
invia un **codice a 6 cifre all'email registrata** e lo chiede in sei riquadri (si può incollare). Il codice vale 10 minuti, la verifica 12 ore.

- Serve la posta SMTP configurata (`SMTP_*`): senza, la verifica non parte, per non lasciare tutti fuori. `ADMIN_2FA=off` la spegne.
- Le rotte `/api/admin/*` la controllano sempre. Per fare controllare la verifica anche al database (così chi ha solo email e password non può
  parlare direttamente con Supabase) esegui `supabase/migrazione-11.sql` **dopo** aver provato l'accesso con il codice, poi accendi l'interruttore:
  `update public.admin_security set require_2fa = true where id = 1;`. Per spegnerlo: stessa riga con `false`.
- Se perdi l'accesso alla posta di un amministratore, un altro superuser può cambiargli la email; in emergenza `ADMIN_2FA=off` sul server.

## Setup Supabase (una tantum)

1. Crea un progetto su supabase.com.
2. **SQL Editor** → esegui `supabase/schema.sql` (tabella `corsi`, vista pubblica, sicurezza RLS).
3. **SQL Editor** → esegui `corsi_seed_supabase.sql` (i 19 corsi esistenti, generato dal dump `wp_corsi`;
   contiene i codici sconto, quindi non è nel repository).
4. **Authentication → Users → Add user**: crea il tuo utente (email + password).
   **Authentication → Sign In / Providers → Email**: disattiva "Allow new users to sign up".
5. Abilita l'utente come amministratore (SQL Editor):
   ```sql
   insert into public.admin_emails (email) values ('tua@email.it');
   ```
6. **Project Settings → API**: copia *Project URL* e la chiave *anon public*.

## Variabili d'ambiente

Copia `.env.example` in `.env` (sviluppo) e imposta le stesse due variabili nelle impostazioni di build
di Hostinger (vengono incorporate nel sito al momento della build):

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

L'URL e la chiave `anon` sono pubblici per progetto: la protezione dei dati è nella RLS del database.
Non usare mai la chiave `service_role` nel frontend.

## Sviluppo e build

```
npm install
npm run dev      # sviluppo
npm run build    # produzione (.next/)
npm start        # avvia la build di produzione
```

## Come i dati diventano le card

| Campo | Sul sito |
| --- | --- |
| `stato` 0 / 1 / 3 / 4 | edizione in programma (card completa) |
| `stato` 5 (Completato) | card "Edizione conclusa" nello storico (senza prezzo né CTA) |
| `stato` 2 (Non visualizzato) | nascosto |
| `iscrizioni_aperte` = false | badge "Lista d'attesa" |
| `early_bird_price` + `early_bird_start/end` | prezzo scontato e countdown (il prezzo esplicito ha la precedenza sulla percentuale) |
| `luogo_it` = "Online" | formato Live Online; titolo con "Residential" → Prestige; altrimenti In Aula |
| `posti_totali` / `posti_disponibili` | barra posti (nascosta se vuoti) |

## Sicurezza

- Il sito legge solo la vista `corsi_public`: solo corsi visibili, senza codici sconto né HTML lungo.
- La tabella `corsi` è accessibile soltanto agli utenti la cui email è in `admin_emails` (policy RLS).
- Il pannello usa Supabase Auth (sessione JWT); le registrazioni pubbliche vanno disattivate (punto 4).

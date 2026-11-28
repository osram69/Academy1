import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { emptyCells } from "../../shared/code-input.mjs";
import { supabase } from "../lib/supabase";
import { CodeBoxes } from "./CodeBoxes";

/* Seconda parte dell'accesso al pannello (administrator e superuser): un codice a 6 cifre inviato all'email registrata.
   Si apre da solo dopo email e password e invia subito il codice; il codice vale 10 minuti, la verifica 12 ore. */

const RESEND_SECONDS = 30;

export function TwoFactor({ session, onVerified }: { session: Session; onVerified: () => void }) {
  const [cells, setCells] = useState<string[]>(emptyCells());
  const [challenge, setChallenge] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(true);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const [focusKey, setFocusKey] = useState(0);
  const started = useRef(false);

  const call = useCallback(
    async (body: object) => {
      const r = await fetch("/api/admin/2fa", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, j };
    },
    [session.access_token]
  );

  const send = useCallback(async () => {
    setSending(true);
    setError("");
    setCells(emptyCells());
    const { ok, j } = await call({ action: "send" });
    setSending(false);
    if (!ok) return setError(j.error || "Non riesco a inviare il codice.");
    setChallenge(j.challenge);
    setTo(j.to);
    setWait(RESEND_SECONDS);
    setFocusKey((k) => k + 1);
  }, [call]);

  // il codice parte appena si apre la pagina (una volta sola, anche con il doppio avvio dello sviluppo)
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void send();
  }, [send]);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const verify = async (code: string) => {
    if (busy || !challenge) return;
    setBusy(true);
    setError("");
    const { ok, j } = await call({ action: "verify", challenge, code });
    if (!ok) {
      setBusy(false);
      setCells(emptyCells());
      setFocusKey((k) => k + 1);
      return setError(j.error || "Verifica non riuscita.");
    }
    // il nuovo token porta la verifica anche nel database (le regole di sicurezza di Supabase la leggono da lì)
    await supabase.auth.refreshSession();
    setBusy(false);
    onVerified();
  };

  return (
    <div className="grid min-h-screen place-items-center bg-paper px-5">
      <div className="w-full max-w-sm rounded-2xl border border-ink/10 bg-white p-7 shadow-card">
        <h1 className="font-display text-2xl font-bold tracking-tight">Verifica dell'accesso</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-steel" aria-live="polite">
          {sending && !challenge
            ? "Invio del codice…"
            : to
              ? <>Abbiamo inviato un codice a 6 cifre a <strong className="text-ink">{to}</strong>. Scrivilo qui sotto oppure incollalo: i riquadri si riempiono da soli. Vale 10 minuti.</>
              : "Non è stato possibile inviare il codice."}
        </p>

        <div className="mt-6">
          <CodeBoxes cells={cells} onChange={setCells} onComplete={verify} disabled={busy || !challenge} invalid={!!error} focusKey={focusKey} />
        </div>

        {error && <p role="alert" className="mt-4 text-center text-[13px] font-medium text-err">{error}</p>}
        {busy && <p className="mt-4 text-center text-[13px] text-steel">Verifico…</p>}

        <div className="mt-6 flex items-center justify-between text-[13px]">
          <button type="button" className="font-semibold text-flame hover:underline disabled:text-steel disabled:no-underline" disabled={sending || busy || wait > 0} onClick={() => void send()}>
            {wait > 0 ? `Invia di nuovo tra ${wait} s` : "Invia un nuovo codice"}
          </button>
          <button type="button" className="text-steel hover:text-ink" onClick={() => supabase.auth.signOut()}>Esci</button>
        </div>
      </div>
    </div>
  );
}

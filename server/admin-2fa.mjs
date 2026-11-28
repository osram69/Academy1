// Verifica a due passaggi del pannello: dopo email e password, un codice a 6 cifre inviato all'email registrata dell'amministratore.
// Vale per administrator e superuser (non per i trainer; gli studenti usano l'area /materiali, che non c'entra).
//
// Come funziona, senza archivio dei codici:
//  - "challenge" = scadenza + email firmate con una chiave del server (HMAC), legate al codice: il server non conserva il codice.
//    La chiave non esce dal server, quindi dalla sola challenge non si ricava il codice (nemmeno provandoli tutti offline).
//  - verificato il codice, il server scrive nell'utente Supabase (app_metadata.mfa_until) fino a quando vale la verifica (12 ore).
//    Le rotte /api/admin controllano quel campo; con la migrazione 11 lo controlla anche il database (RLS).
import crypto from "node:crypto";

export const CODE_MINUTES = 10;
export const SESSION_HOURS = 12;
/** Livelli per cui la verifica è richiesta. */
export const ROLES_2FA = ["administrator", "superuser"];

const b64 = (v) => Buffer.from(v).toString("base64url");
const secret = () => crypto.createHash("sha256").update(`admin2fa|${process.env.ADMIN_2FA_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ""}`).digest();
const mac = (text) => crypto.createHmac("sha256", secret()).update(text).digest("base64url");

/**
 * La verifica è richiesta per questo livello? Serve la posta (senza SMTP il codice non può partire: meglio non bloccare tutti fuori)
 * e si può spegnere con ADMIN_2FA=off.
 */
export const twoFactorRequired = (ruolo, mailOk) => ROLES_2FA.includes(ruolo) && mailOk === true && String(process.env.ADMIN_2FA || "").toLowerCase() !== "off";

/** Codice casuale di 6 cifre (con gli zeri iniziali). */
export const newCode = (rnd = crypto.randomInt) => String(rnd(0, 1_000_000)).padStart(6, "0");

export function makeChallenge(email, code, now = Date.now()) {
  const body = b64(JSON.stringify({ e: String(email).toLowerCase(), x: now + CODE_MINUTES * 60_000 }));
  return `${body}.${mac(`c|${body}|${code}`)}`;
}

/** "ok", oppure il motivo: "invalid" (formato o email diversa), "expired", "wrong" (codice sbagliato). */
export function checkChallenge(challenge, email, code, now = Date.now()) {
  const [body, sig, extra] = String(challenge ?? "").split(".");
  if (!body || !sig || extra !== undefined) return "invalid";
  let p;
  try {
    p = JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    return "invalid";
  }
  if (!p || p.e !== String(email).toLowerCase() || typeof p.x !== "number") return "invalid";
  if (p.x <= now) return "expired";
  const good = mac(`c|${body}|${String(code ?? "").replace(/\D/g, "")}`);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good)) ? "ok" : "wrong";
}

/** La verifica scritta nell'utente vale ancora? (`app_metadata` di Supabase) */
export const mfaValid = (appMetadata, now = Date.now()) => Number(appMetadata?.mfa_until) > now;
export const mfaUntil = (now = Date.now()) => now + SESSION_HOURS * 3_600_000;

/** a***@dominio.it: l'indirizzo a cui è partito il codice, senza mostrarlo per intero. */
export function maskEmail(email) {
  const [user = "", domain = ""] = String(email).split("@");
  return `${user.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(5, user.length - 1)))}@${domain}`;
}

const MESSAGES = {
  invalid: "Codice non valido: richiedine uno nuovo.",
  expired: `Il codice è scaduto (dura ${CODE_MINUTES} minuti): richiedine uno nuovo.`,
  wrong: "Codice non corretto.",
};

/**
 * Passaggi del flusso, con le dipendenze passate dal chiamante (così si provano senza rete):
 *  deps = { send(email, code), rateLimited(key, max, windowMs), setMfa(user, until), now() }
 * `who` = { email, user } dell'amministratore già riconosciuto dalla password.
 */
export async function sendCode(who, deps) {
  if (deps.rateLimited(`2fa-send:${who.email}`, 3, 10 * 60_000)) return { status: 429, body: { error: "Troppi codici richiesti: riprova tra qualche minuto." } };
  const code = newCode();
  const challenge = makeChallenge(who.email, code, deps.now());
  try {
    await deps.send(who.email, code);
  } catch (e) {
    console.error("Invio del codice di accesso non riuscito:", e?.message ?? e);
    return { status: 502, body: { error: "Non riesco a inviare l'email con il codice: controlla le impostazioni della posta." } };
  }
  return { status: 200, body: { challenge, to: maskEmail(who.email), minutes: CODE_MINUTES } };
}

export async function verifyCode(who, body, deps) {
  if (deps.rateLimited(`2fa-verify:${who.email}`, 6, 10 * 60_000)) return { status: 429, body: { error: "Troppi tentativi: richiedi un nuovo codice tra qualche minuto." } };
  const r = checkChallenge(body?.challenge, who.email, body?.code, deps.now());
  if (r !== "ok") return { status: r === "wrong" ? 401 : 400, body: { error: MESSAGES[r], reason: r } };
  const until = mfaUntil(deps.now());
  try {
    await deps.setMfa(who.user, until);
  } catch (e) {
    console.error("Salvataggio della verifica a due passaggi non riuscito:", e?.message ?? e);
    return { status: 500, body: { error: "Verifica riuscita ma non salvata: riprova." } };
  }
  return { status: 200, body: { ok: true, until } };
}

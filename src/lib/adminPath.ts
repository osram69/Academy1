// Indirizzo del pannello di gestione. Di default è /admin; in produzione si imposta un percorso non indovinabile con la variabile
// NEXT_PUBLIC_ADMIN_PATH (per esempio /gestione-xxxxxxxx, solo lettere minuscole, numeri e trattini), impostata nel pannello Hostinger
// prima della compilazione. Dentro il pannello i percorsi restano scritti /admin/...: qui si traducono da e verso l'indirizzo vero.
// Non è una protezione da sola (la sicurezza è nell'accesso e nella verifica a due passaggi): serve a non essere trovati dai tentativi automatici.

const RAW = (process.env.NEXT_PUBLIC_ADMIN_PATH || "").trim().replace(/\/+$/, "");
/** Percorso vero del pannello, con la barra iniziale; /admin se la variabile manca o non è valida. */
export const ADMIN_BASE = /^\/[a-z0-9][a-z0-9-]{5,63}$/.test(RAW) && RAW !== "/api" ? RAW : "/admin";

const startsWithPath = (path: string, base: string) => path === base || path.startsWith(`${base}/`) || path.startsWith(`${base}?`) || path.startsWith(`${base}#`);

/** Da percorso interno (/admin/corsi...) a indirizzo vero. */
export function adminHref(path: string): string {
  return startsWithPath(path, "/admin") ? ADMIN_BASE + path.slice("/admin".length) : path;
}

/** Da indirizzo vero a percorso interno (/admin/...); gli altri percorsi restano come sono. */
export function adminInternal(path: string): string {
  return ADMIN_BASE !== "/admin" && startsWithPath(path, ADMIN_BASE) ? "/admin" + path.slice(ADMIN_BASE.length) : path;
}

/** Questo percorso (senza lingua) è il pannello? Con un percorso personalizzato /admin non lo è più. */
export const isAdminPath = (path: string): boolean => startsWithPath(path, ADMIN_BASE);

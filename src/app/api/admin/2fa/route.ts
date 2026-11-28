import { adminTwoFactor } from "@server/core.mjs";
import { ipOf, respond } from "@server/http.mjs";

export const dynamic = "force-dynamic";

// Verifica a due passaggi dell'accesso al pannello (codice a 6 cifre inviato all'email registrata).
// Qui basta l'accesso con email e password: è la rotta con cui si completa la verifica.

export async function GET(request: Request) {
  return respond(await adminTwoFactor(request.headers.get("authorization"), "GET", null, ipOf(request)));
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return respond(await adminTwoFactor(request.headers.get("authorization"), "POST", body, ipOf(request)));
}

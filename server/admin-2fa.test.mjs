import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { checkChallenge, makeChallenge, maskEmail, mfaValid, newCode, sendCode, twoFactorRequired, verifyCode, CODE_MINUTES } from "./admin-2fa.mjs";

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "chiave-di-prova";
  delete process.env.ADMIN_2FA;
  delete process.env.ADMIN_2FA_SECRET;
});

const NOW = 1_800_000_000_000;
const who = { email: "anna@cubeacademy.eu", user: { id: "u1", app_metadata: {} } };

test("twoFactorRequired: solo administrator e superuser, con la posta configurata e senza ADMIN_2FA=off", () => {
  assert.equal(twoFactorRequired("administrator", true), true);
  assert.equal(twoFactorRequired("superuser", true), true);
  assert.equal(twoFactorRequired("trainer", true), false, "i trainer non la fanno");
  assert.equal(twoFactorRequired(null, true), false);
  assert.equal(twoFactorRequired("superuser", false), false, "senza SMTP il codice non può partire");
  process.env.ADMIN_2FA = "OFF";
  assert.equal(twoFactorRequired("superuser", true), false, "spenta a mano");
});

test("newCode: sempre 6 cifre, anche con zeri iniziali", () => {
  assert.equal(newCode(() => 7), "000007");
  assert.equal(newCode(() => 999_999), "999999");
  for (let i = 0; i < 200; i++) assert.match(newCode(), /^\d{6}$/);
});

test("challenge: il codice giusto passa (anche con spazi), uno sbagliato no", () => {
  const c = makeChallenge("Anna@CubeAcademy.eu", "042917", NOW);
  assert.equal(checkChallenge(c, "anna@cubeacademy.eu", "042917", NOW + 1000), "ok");
  assert.equal(checkChallenge(c, "anna@cubeacademy.eu", "042 917", NOW + 1000), "ok");
  assert.equal(checkChallenge(c, "anna@cubeacademy.eu", "042918", NOW + 1000), "wrong");
  assert.equal(checkChallenge(c, "anna@cubeacademy.eu", "", NOW + 1000), "wrong");
});

test("challenge: scade dopo 10 minuti, vale solo per la sua email, non si falsifica", () => {
  const c = makeChallenge("anna@cubeacademy.eu", "111111", NOW);
  assert.equal(checkChallenge(c, "anna@cubeacademy.eu", "111111", NOW + CODE_MINUTES * 60_000 - 1), "ok");
  assert.equal(checkChallenge(c, "anna@cubeacademy.eu", "111111", NOW + CODE_MINUTES * 60_000), "expired");
  assert.equal(checkChallenge(c, "altro@cubeacademy.eu", "111111", NOW), "invalid", "challenge di un altro utente");
  const [body, sig] = c.split(".");
  const forged = Buffer.from(JSON.stringify({ e: "anna@cubeacademy.eu", x: NOW + 9e12 })).toString("base64url");
  assert.equal(checkChallenge(`${forged}.${sig}`, "anna@cubeacademy.eu", "111111", NOW), "wrong", "scadenza allungata a mano");
  for (const bad of ["", "abc", "a.b.c", `${body}.`, null, undefined]) assert.equal(checkChallenge(bad, "anna@cubeacademy.eu", "111111", NOW), "invalid");
  process.env.SUPABASE_SERVICE_ROLE_KEY = "altra-chiave";
  assert.equal(checkChallenge(c, "anna@cubeacademy.eu", "111111", NOW), "wrong", "firmata con un'altra chiave");
});

test("mfaValid: serve un istante di fine nel futuro", () => {
  assert.equal(mfaValid({ mfa_until: NOW + 1 }, NOW), true);
  assert.equal(mfaValid({ mfa_until: NOW }, NOW), false);
  for (const v of [undefined, null, {}, { mfa_until: "no" }, { mfa_until: 0 }]) assert.equal(mfaValid(v, NOW), false);
});

test("maskEmail: non mostra l'indirizzo per intero", () => {
  assert.equal(maskEmail("patrick@cubeng.it").endsWith("@cubeng.it"), true);
  assert.ok(!maskEmail("patrick@cubeng.it").includes("atrick"));
  assert.equal(maskEmail("a@b.it"), "a**@b.it");
});

const deps = (over = {}) => {
  const sent = [];
  const set = [];
  return { sent, set, send: async (e, c) => sent.push([e, c]), rateLimited: () => false, setMfa: async (u, t) => set.push([u.id, t]), now: () => NOW, ...over };
};

test("sendCode: manda il codice all'email registrata e restituisce la challenge, mai il codice", async () => {
  const d = deps();
  const r = await sendCode(who, d);
  assert.equal(r.status, 200);
  assert.equal(d.sent.length, 1);
  assert.equal(d.sent[0][0], "anna@cubeacademy.eu");
  assert.match(d.sent[0][1], /^\d{6}$/);
  assert.ok(!JSON.stringify(r.body).includes(d.sent[0][1]), "il codice non torna al browser");
  assert.equal(checkChallenge(r.body.challenge, who.email, d.sent[0][1], NOW), "ok");
});

test("sendCode: limite di richieste e errore di posta", async () => {
  assert.equal((await sendCode(who, deps({ rateLimited: () => true }))).status, 429);
  const r = await sendCode(who, deps({ send: async () => { throw new Error("SMTP giù"); } }));
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(r.body).includes("SMTP giù"), "il dettaglio tecnico non va al browser");
});

test("verifyCode: con il codice giusto scrive la verifica; con uno sbagliato no", async () => {
  const d = deps();
  await sendCode(who, d);
  const challenge = (await sendCode(who, d)).body.challenge;
  const code = d.sent.at(-1)[1];
  const bad = await verifyCode(who, { challenge, code: code === "000000" ? "000001" : "000000" }, d);
  assert.deepEqual([bad.status, bad.body.reason], [401, "wrong"]);
  assert.equal(d.set.length, 0, "niente scritto con il codice sbagliato");
  const good = await verifyCode(who, { challenge, code }, d);
  assert.equal(good.status, 200);
  assert.deepEqual(d.set, [["u1", good.body.until]]);
  assert.equal(good.body.until, NOW + 12 * 3_600_000);
});

test("verifyCode: scaduto, di un altro utente, troppi tentativi, errore di salvataggio", async () => {
  const d = deps();
  const challenge = makeChallenge(who.email, "123456", NOW);
  const late = deps({ now: () => NOW + 11 * 60_000 });
  assert.deepEqual((await verifyCode(who, { challenge, code: "123456" }, late)).body.reason, "expired");
  const other = { email: "altro@cubeacademy.eu", user: { id: "u2" } };
  assert.equal((await verifyCode(other, { challenge, code: "123456" }, d)).status, 400);
  assert.equal((await verifyCode(who, { challenge, code: "123456" }, deps({ rateLimited: () => true }))).status, 429);
  const r = await verifyCode(who, { challenge, code: "123456" }, deps({ setMfa: async () => { throw new Error("db"); } }));
  assert.equal(r.status, 500);
});

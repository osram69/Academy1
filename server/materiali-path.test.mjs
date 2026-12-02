// Path traversal su /materiali: resolve() deve restare dentro la radice della cartella e rifiutare tutto il resto.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const base = fs.mkdtempSync(path.join(os.tmpdir(), "materiali-path-"));
process.env.MATERIALI_DIR = base;
process.env.MATERIALI_SESSION_SECRET = "segreto-di-prova";
const m = await import("./materiali.mjs");

const outside = fs.mkdtempSync(path.join(os.tmpdir(), "fuori-"));
fs.writeFileSync(path.join(outside, "segreto.txt"), "riservato");
fs.mkdirSync(path.join(base, "riservato", "CORSO", "sub"), { recursive: true });
fs.mkdirSync(path.join(base, "pubblico"), { recursive: true });
fs.mkdirSync(path.join(base, "_config"), { recursive: true });
fs.writeFileSync(path.join(base, "riservato", "CORSO", "slide.pdf"), "pdf");
fs.writeFileSync(path.join(base, "_config", "users.json"), "{}");

test("percorsi legittimi: radice, sottocartella e file si risolvono dentro la cartella del corso", () => {
  const root = m.resolve(["CORSO"]);
  assert.ok(root?.isRoot);
  assert.ok(m.resolve(["CORSO", "sub"]));
  const f = m.resolve(["CORSO", "slide.pdf"]);
  assert.equal(f.full, path.join(base, "riservato", "CORSO", "slide.pdf"));
  assert.ok(m.resolve(["CORSO", "non-ancora-creato.pdf"]), "un file nuovo (upload) è ammesso");
});

test("tentativi di uscita (.., separatori, nascosti, byte nulli) restituiscono null", () => {
  const bad = [
    [".."],
    ["CORSO", ".."],
    ["CORSO", "..", ".."],
    ["CORSO", "../_config", "users.json"],
    ["CORSO", "../../_config/users.json"],
    ["CORSO", "..\\..\\_config\\users.json"],
    ["../CORSO"],
    ["CORSO/sub"],
    ["CORSO\\sub"],
    ["/etc/passwd"],
    ["C:\\Windows\\win.ini"],
    ["CORSO", ".htaccess"],
    ["CORSO", ".env"],
    ["."],
    ["CORSO", "slide.pdf\0.png"],
    ["CORSO", "a\nb"],
    ["CORSO", " slide.pdf"],
    ["CORSO", ""],
    ["CORSO", "x".repeat(151)],
    [],
    "CORSO/slide.pdf",
    null,
    [42],
  ];
  for (const parts of bad) assert.equal(m.resolve(parts), null, JSON.stringify(parts));
});

test("la cartella di configurazione (_config) con utenti e segreto di sessione non è raggiungibile", () => {
  assert.equal(m.resolve(["_config"]), null);
  assert.equal(m.resolve(["_config", "users.json"]), null);
  assert.equal(m.resolve(["_config", "session.secret"]), null);
  assert.equal(m.resolve(["_altro"]), null, "nessuna cartella che inizia con _ (tranne quella pubblica)");
});

test("i nomi codificati restano nomi: %2e%2e e simili non diventano ..", () => {
  assert.ok(m.resolve(["CORSO", "%2e%2e"]).full.endsWith("%2e%2e"), "è solo un nome strano, non una risalita");
  const r = m.resolve(["CORSO", "%2e%2e", "_config"]);
  assert.ok(!r || r.full.startsWith(path.join(base, "riservato", "CORSO")), "non esce mai dalla cartella del corso");
});

test("un link simbolico che punta fuori dalla cartella è rifiutato", (t) => {
  const link = path.join(base, "riservato", "CORSO", "uscita");
  try {
    fs.symlinkSync(outside, link, "junction");
  } catch {
    return t.skip("link simbolici non permessi su questo sistema");
  }
  assert.equal(m.resolve(["CORSO", "uscita"]), null);
  assert.equal(m.resolve(["CORSO", "uscita", "segreto.txt"]), null);
  assert.equal(m.resolve(["CORSO", "uscita", "nuovo.txt"]), null, "nemmeno per un file non ancora esistente");
});

test("una radice che non esiste non si risolve", () => {
  assert.equal(m.resolve(["INESISTENTE"]), null);
});

test("upload e nuove cartelle: i nomi pericolosi sono neutralizzati o rifiutati", async () => {
  const dir = path.join(base, "riservato", "CORSO", "sub");
  const up = (name) => m.saveUpload(dir, { name, size: 3, arrayBuffer: async () => new ArrayBuffer(3) });
  const r = await up("../fuga.txt");
  assert.equal(r.name, "_fuga.txt", "i separatori diventano _ e i punti iniziali spariscono");
  assert.ok(fs.existsSync(path.join(dir, "_fuga.txt")));
  assert.ok(!fs.existsSync(path.join(base, "riservato", "CORSO", "fuga.txt")), "niente file fuori dalla cartella");
  assert.ok((await up("shell.php")).error, "estensioni eseguibili rifiutate");
  const h = await up(".htaccess");
  assert.ok(h.error || h.name === "htaccess", "il punto iniziale viene tolto");
  assert.ok(!fs.existsSync(path.join(dir, ".htaccess")), "i nomi nascosti non vengono creati");
  const f = m.makeFolder(dir, "../fuori");
  assert.equal(f.name, "_fuori");
  assert.ok(!fs.existsSync(path.join(base, "riservato", "CORSO", "fuori")), "niente cartella fuori dalla cartella");
});

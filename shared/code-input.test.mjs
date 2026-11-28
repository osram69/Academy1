import assert from "node:assert/strict";
import { test } from "node:test";
import { applyInput, backspace, codeOf, digitsOf, emptyCells } from "./code-input.mjs";

test("una cifra scritta passa al riquadro successivo; l'ultimo resta dov'è", () => {
  let r = applyInput(emptyCells(), 0, "4");
  assert.deepEqual([r.cells.join(""), r.focus], ["4", 1]);
  r = applyInput(["1", "2", "3", "4", "5", ""], 5, "6");
  assert.deepEqual([r.cells.join(""), r.focus], ["123456", 5]);
});

test("incollare il codice completo riempie tutti i riquadri, da qualunque riquadro e con spazi o trattini", () => {
  for (const idx of [0, 3, 5]) {
    const r = applyInput(emptyCells(), idx, " 123-456 ");
    assert.deepEqual([r.cells, r.focus], [["1", "2", "3", "4", "5", "6"], 5], `incollato nel riquadro ${idx}`);
  }
  assert.deepEqual(applyInput(["9", "9", "", "", "", ""], 1, "654321").cells, ["6", "5", "4", "3", "2", "1"], "sostituisce quello che c'era");
});

test("un codice più lungo di 6 cifre si tronca alle prime 6", () => {
  assert.equal(applyInput(emptyCells(), 0, "123456789").cells.join(""), "123456");
});

test("incollare meno di 6 cifre le mette dal riquadro scelto in poi", () => {
  const r = applyInput(["1", "2", "", "", "", ""], 2, "345");
  assert.deepEqual([r.cells.join(""), r.focus], ["12345", 5]);
  const over = applyInput(emptyCells(), 4, "789");
  assert.deepEqual(over.cells, ["", "", "", "", "7", "8"], "quello che avanza si scarta");
  assert.equal(over.focus, 5);
});

test("lettere e simboli non entrano; un testo senza cifre svuota il riquadro", () => {
  assert.equal(digitsOf("a1b2-3"), "123");
  const r = applyInput(["1", "2", "3", "", "", ""], 1, "x");
  assert.deepEqual([r.cells.join("|"), r.focus], ["1||3|||", 1]);
});

test("backspace: toglie la cifra del riquadro, oppure torna indietro e toglie la precedente", () => {
  assert.deepEqual(backspace(["1", "2", "3", "", "", ""], 2), { cells: ["1", "2", "", "", "", ""], focus: 2 });
  assert.deepEqual(backspace(["1", "2", "3", "", "", ""], 3), { cells: ["1", "2", "", "", "", ""], focus: 2 });
  assert.deepEqual(backspace(emptyCells(), 0), { cells: emptyCells(), focus: 0 });
});

test("codeOf: il codice solo con tutti i riquadri pieni", () => {
  assert.equal(codeOf(["1", "2", "3", "4", "5", "6"]), "123456");
  assert.equal(codeOf(["1", "2", "3", "4", "5", ""]), null);
  assert.equal(codeOf([]), null);
});

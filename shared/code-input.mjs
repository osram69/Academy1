// Logica dei riquadri per il codice a 6 cifre (verifica a due passaggi): scrivere, incollare, cancellare.
// Separata dal componente per poterla provare con i test. Lo stato è un array di `len` stringhe (una cifra o vuoto).
export const CODE_LENGTH = 6;

export const emptyCells = (len = CODE_LENGTH) => Array.from({ length: len }, () => "");

/** Le sole cifre di un testo. */
export const digitsOf = (text) => String(text ?? "").replace(/\D/g, "");

/**
 * Dopo aver scritto o incollato `text` nel riquadro `index`.
 * - testo vuoto (nessuna cifra): svuota quel riquadro;
 * - un codice completo (almeno `len` cifre, per esempio incollato o compilato dal telefono): riempie tutti i riquadri da capo, da qualunque riquadro;
 * - meno cifre: le mette a partire da `index`, nei riquadri successivi (quello che avanza si scarta).
 * `focus` è il riquadro in cui portare il cursore.
 */
export function applyInput(cells, index, text, len = cells.length || CODE_LENGTH) {
  const next = emptyCells(len).map((_, i) => cells[i] ?? "");
  const digits = digitsOf(text);
  if (!digits) {
    next[index] = "";
    return { cells: next, focus: index };
  }
  if (digits.length >= len) return { cells: digits.slice(0, len).split(""), focus: len - 1 };
  let at = index;
  for (const d of digits) {
    if (at >= len) break;
    next[at++] = d;
  }
  return { cells: next, focus: Math.min(at, len - 1) };
}

/** Backspace nel riquadro `index`: se ha una cifra la toglie, altrimenti toglie quella del riquadro precedente e ci va. */
export function backspace(cells, index) {
  const next = [...cells];
  if (next[index]) {
    next[index] = "";
    return { cells: next, focus: index };
  }
  const prev = Math.max(0, index - 1);
  next[prev] = "";
  return { cells: next, focus: prev };
}

/** Il codice se i riquadri sono tutti pieni, altrimenti `null`. */
export const codeOf = (cells) => (cells.length > 0 && cells.every((c) => /^\d$/.test(c)) ? cells.join("") : null);

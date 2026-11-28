import { useEffect, useRef } from "react";
import { CODE_LENGTH, applyInput, backspace, codeOf } from "../../shared/code-input.mjs";

/**
 * Codice a 6 cifre in sei riquadri. Si scrive una cifra alla volta (il cursore avanza da solo), si cancella con Backspace,
 * e incollando il codice (o compilandolo dal telefono) si riempiono tutti i riquadri insieme.
 * Lo stato (`cells`, sei stringhe) sta nel genitore; `onComplete` scatta appena il sesto riquadro è pieno.
 */
export function CodeBoxes({ cells, onChange, onComplete, disabled, invalid, focusKey }: {
  cells: string[];
  onChange: (cells: string[]) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** Cambiandolo, il cursore torna sul primo riquadro (dopo un errore o un nuovo codice). */
  focusKey?: number;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (i: number) => {
    const el = refs.current[i];
    if (el) {
      el.focus();
      el.select();
    }
  };

  useEffect(() => focus(0), [focusKey]);

  const commit = (next: string[], at: number) => {
    onChange(next);
    focus(at);
    const code = codeOf(next);
    if (code) onComplete?.(code);
  };

  return (
    <div role="group" aria-label="Codice di verifica a 6 cifre" className="flex justify-center gap-2 sm:gap-3">
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={cells[i] ?? ""}
          disabled={disabled}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Cifra ${i + 1} di ${CODE_LENGTH}`}
          aria-invalid={invalid || undefined}
          className={`size-11 rounded-lg border bg-white text-center font-mono text-xl font-bold text-ink outline-none transition-colors focus:border-flame focus:ring-2 focus:ring-flame/20 disabled:opacity-50 sm:size-12 sm:text-2xl ${invalid ? "border-err" : "border-ink/20"}`}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const r = applyInput(cells, i, e.target.value);
            commit(r.cells, r.focus);
          }}
          onPaste={(e) => {
            e.preventDefault();
            const r = applyInput(cells, i, e.clipboardData.getData("text"));
            commit(r.cells, r.focus);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              const r = backspace(cells, i);
              commit(r.cells, r.focus);
            } else if (e.key === "ArrowLeft") {
              e.preventDefault();
              focus(Math.max(0, i - 1));
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              focus(Math.min(CODE_LENGTH - 1, i + 1));
            }
          }}
        />
      ))}
    </div>
  );
}

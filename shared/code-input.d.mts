export const CODE_LENGTH: number;
export function emptyCells(len?: number): string[];
export function digitsOf(text: unknown): string;
export function applyInput(cells: string[], index: number, text: string, len?: number): { cells: string[]; focus: number };
export function backspace(cells: string[], index: number): { cells: string[]; focus: number };
export function codeOf(cells: string[]): string | null;

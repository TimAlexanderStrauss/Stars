// „Fernrohr“: Zahlen am Rand nennen die Längen der gefüllten Blöcke, daraus
// entsteht ein Bild. Jedes Bild ist Reihe für Reihe ohne Raten lösbar.

import { B64 } from '../code.js';

export const OPEN = 0;
export const FULL = 1;
export const BLANK = 2;

export const SIZES = { leicht: 8, mittel: 10, schwer: 12, experte: 15 };

/** Längen der gefüllten Blöcke einer Reihe */
export function runs(line) {
  const out = [];
  let k = 0;
  for (const v of line) {
    if (v === FULL) k++;
    else if (k) {
      out.push(k);
      k = 0;
    }
  }
  if (k) out.push(k);
  return out;
}

/** Reihe 0 bis n-1 sind Zeilen, danach kommen die Spalten. */
export const lineCells = (n, line) =>
  Array.from({ length: n }, (_, k) => (line < n ? line * n + k : k * n + line - n));

/** „Titel|Palette+Felder“ → { n, title, solution, colors, clues }; mirror spiegelt links und rechts. */
export function decode(entry, n, mirror = false) {
  const cut = entry.lastIndexOf('|');
  const code = entry.slice(cut + 1);
  const count = B64.indexOf(code[0]);
  const palette = Array.from({ length: count }, (_, k) => {
    const rgb = [...code.slice(1 + 4 * k, 5 + 4 * k)].reduce((v, ch) => v * 64 + B64.indexOf(ch), 0);
    return `#${rgb.toString(16).padStart(6, '0')}`;
  });
  const cells = [...code.slice(1 + 4 * count)].map((ch) => B64.indexOf(ch));
  const at = (i) => (mirror ? i - (i % n) + (n - 1 - (i % n)) : i);
  const solution = cells.map((_, i) => (cells[at(i)] & 32 ? FULL : BLANK));
  return {
    n,
    title: entry.slice(0, cut),
    solution,
    colors: cells.map((_, i) => palette[(cells[at(i)] & 31) - 1] || null),
    clues: Array.from({ length: 2 * n }, (_, k) => runs(lineCells(n, k).map((i) => solution[i]))),
  };
}

/**
 * Was steht in einer Reihe schon fest? Gibt je Feld FULL, BLANK oder OPEN zurück,
 * oder null, wenn die Blöcke gar nicht mehr passen.
 */
export function squeeze(clue, line) {
  const n = line.length;
  const k = clue.length;
  // left[j][i]: die ersten j Blöcke passen in die ersten i Felder (rechts genauso)
  const table = (blocks, cells) => {
    const t = Array.from({ length: k + 1 }, () => new Uint8Array(n + 1));
    t[0][0] = 1;
    for (let i = 1; i <= n; i++) t[0][i] = t[0][i - 1] && cells[i - 1] !== FULL ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const size = blocks[j - 1];
      let free = 0; // zusammenhängende Felder ohne X
      for (let i = 1; i <= n; i++) {
        free = cells[i - 1] === BLANK ? 0 : free + 1;
        let ok = cells[i - 1] !== FULL && t[j][i - 1];
        if (!ok && free >= size) {
          const before = i - size;
          ok = before === 0 ? j === 1 : cells[before - 1] !== FULL && (before === 1 ? j === 1 : t[j - 1][before - 1]);
        }
        t[j][i] = ok ? 1 : 0;
      }
    }
    return t;
  };
  const left = table(clue, line);
  if (!left[k][n]) return null;
  const right = table([...clue].reverse(), [...line].reverse());
  const canFill = new Uint8Array(n);
  const canBlank = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (line[i] === FULL) continue;
    for (let j = 0; j <= k; j++) if (left[j][i] && right[k - j][n - 1 - i]) canBlank[i] = 1;
  }
  for (let j = 0; j < k; j++) {
    const size = clue[j];
    for (let s = 0; s + size <= n; s++) {
      if (s > 0 && line[s - 1] === FULL) continue;
      if (s + size < n && line[s + size] === FULL) continue;
      let clear = true;
      for (let i = s; i < s + size; i++) if (line[i] === BLANK) clear = false;
      if (!clear) continue;
      const before = s === 0 ? j === 0 : left[j][s - 1];
      const after = s + size === n ? j === k - 1 : right[k - 1 - j][n - s - size - 1];
      if (before && after) for (let i = s; i < s + size; i++) canFill[i] = 1;
    }
  }
  return line.map((_, i) => (canFill[i] && canBlank[i] ? OPEN : canFill[i] ? FULL : BLANK));
}

const sameRuns = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Reihen, deren gefüllte Blöcke schon genau stimmen, und Reihen, die nicht mehr aufgehen. */
export function review({ n, clues }, state) {
  const complete = new Set();
  const broken = new Set();
  for (let k = 0; k < 2 * n; k++) {
    const line = lineCells(n, k).map((i) => state[i]);
    if (sameRuns(runs(line), clues[k])) complete.add(k);
    else if (!squeeze(clues[k], line)) broken.add(k);
  }
  return { complete, broken };
}

export function isSolved({ n, clues }, state) {
  return clues.every((clue, k) => sameRuns(runs(lineCells(n, k).map((i) => state[i])), clue));
}

/** Einfachster nächster Schritt: { line, done, full, blank } oder null */
export function nextStep({ n, clues }, state) {
  let best = null;
  for (let k = 0; k < 2 * n; k++) {
    const cells = lineCells(n, k);
    const line = cells.map((i) => state[i]);
    if (!line.includes(OPEN)) continue;
    const known = squeeze(clues[k], line);
    if (!known) continue;
    const full = [];
    const blank = [];
    known.forEach((v, i) => {
      if (line[i] !== OPEN || v === OPEN) return;
      (v === FULL ? full : blank).push(cells[i]);
    });
    if (!full.length && !blank.length) continue;
    const done = sameRuns(runs(line), clues[k]);
    // Fertige Reihen zuerst, dann die ergiebigsten
    const worth = (done ? 100 : 0) + full.length * 2 + blank.length - clues[k].length;
    if (!best || worth > best.worth) best = { line: k, done, full, blank, worth };
  }
  return best;
}

/** Löst Reihe für Reihe. Gibt die Felder zurück; bleibt eins offen, ginge es nicht ohne Raten. */
export function solve(puzzle) {
  const state = new Array(puzzle.n ** 2).fill(OPEN);
  for (let step = nextStep(puzzle, state); step; step = nextStep(puzzle, state)) {
    for (const i of step.full) state[i] = FULL;
    for (const i of step.blank) state[i] = BLANK;
  }
  return state;
}

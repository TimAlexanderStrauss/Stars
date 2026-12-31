// Erzeugt „Frachtraum“-Rätsel: erst eine lückenlose Ladung, dann ein Stapel aus
// denselben Kisten, der Schritt für Schritt so verändert wird, dass er mehr Züge braucht.

import { heightOf, survey } from '../js/games/cargo.js';
import { pickOne, shuffled } from './generator.mjs';

/**
 * holds   mögliche Laderäume: Breite, Höhe, Zahl der Kisten von–bis
 * best    kleinste Zahl an Zügen von–bis
 * states  Zahl der Stellungen von–bis: genug zum Verlaufen, aber auch ein Handy rechnet sie schnell durch
 * dead    so groß ist der Anteil der Sackgassen mindestens
 * rows    höchster Stapel
 */
export const LEVELS = {
  leicht: { holds: [[4, 3, 5, 6], [3, 4, 4, 6]], best: [3, 4], states: [60, 2000], dead: 0.2, rows: 8 },
  mittel: { holds: [[4, 3, 5, 7], [3, 5, 5, 7], [4, 4, 6, 7]], best: [5, 7], states: [250, 6000], dead: 0.4, rows: 9 },
  schwer: { holds: [[4, 4, 6, 8], [4, 5, 7, 9], [5, 3, 6, 8]], best: [8, 10], states: [700, 14000], dead: 0.5, rows: 10 },
  experte: { holds: [[4, 5, 7, 9], [5, 4, 7, 9], [4, 4, 7, 9]], best: [11, 14], states: [1500, 20000], dead: 0.5, rows: 11 },
};
const SMALL = 2; // höchstens so viele Kisten mit nur einem Feld

/** Teilt den Laderaum zufällig in Kisten auf. */
function pack(w, goal, rnd) {
  const taken = new Array(w * goal).fill(false);
  const boxes = [];
  const end = [];
  for (let p = 0; p < w * goal; p++) {
    if (taken[p]) continue;
    const fits = [];
    for (let bw = 1; bw < w && bw <= 3 && (p % w) + bw <= w && !taken[p + bw - 1]; bw++) {
      for (let bh = 1; bh <= 3 && Math.floor(p / w) + bh <= goal; bh++) if (bw * bh <= 6) fits.push({ w: bw, h: bh });
    }
    const box = pickOne(fits, rnd);
    for (let y = 0; y < box.h; y++) taken.fill(true, p + y * w, p + y * w + box.w);
    boxes.push(box);
    end.push(p);
  }
  return { boxes, end };
}

/** Stapelt die Kisten in dieser Reihenfolge in diesen Spalten. */
function stack({ w, boxes }, order, columns) {
  const top = new Array(w).fill(0);
  const start = [];
  for (const i of order) {
    const y = Math.max(...top.slice(columns[i], columns[i] + boxes[i].w));
    top.fill(y + boxes[i].h, columns[i], columns[i] + boxes[i].w);
    start[i] = y * w + columns[i];
  }
  return start;
}

export function levelFits(level, puzzle, map) {
  const { best, states, dead, rows } = LEVELS[level];
  const within = (v, [least, most]) => v >= least && v <= most;
  return (
    map.left(puzzle.start) === puzzle.best && within(puzzle.best, best) && within(puzzle.rows, [puzzle.goal + 2, rows]) &&
    within(map.states.length, states) && map.dead / map.states.length >= dead
  );
}

export function makeCargo(level, rnd) {
  const { holds, best: [least, most], states: [, limit], rows } = LEVELS[level];
  const [w, goal, few, many] = pickOne(holds, rnd);
  const { boxes, end } = pack(w, goal, rnd);
  if (boxes.length < few || boxes.length > many || boxes.filter((b) => b.w * b.h === 1).length > SMALL) return null;
  const hold = { w, goal, boxes };
  const want = least + Math.floor(rnd() * (most - least + 1));
  let start = null;
  let best = 0;
  for (let t = 0; t < 120 && best < want; t++) {
    // Erst irgendein Stapel, danach kleine Änderungen am bisher besten
    const order = start ? [...boxes.keys()].sort((a, b) => start[a] - start[b]) : shuffled([...boxes.keys()], rnd);
    const columns = boxes.map((b, i) => (start ? start[i] % w : Math.floor(rnd() * (w - b.w + 1))));
    for (let k = start ? 1 + Math.floor(rnd() * 2) : 0; k > 0; k--) {
      const i = Math.floor(rnd() * boxes.length);
      if (rnd() < 0.5) columns[i] = Math.floor(rnd() * (w - boxes[i].w + 1));
      else order.splice(Math.floor(rnd() * boxes.length), 0, ...order.splice(i, 1));
    }
    const next = stack(hold, order, columns);
    const top = heightOf(hold, next);
    if (top > rows || top < goal + 2) continue;
    const seen = survey({ ...hold, start: next }, limit);
    if (!seen || seen.left(next) < 0) continue;
    // Manchmal ist eine Stellung unterwegs weiter von der Lösung entfernt als der Anfang.
    for (const places of [next, ...seen.states]) {
      const left = seen.left(places);
      if (left < best || left > want || (left === best && places !== next) || heightOf(hold, places) < goal + 2) continue;
      best = left;
      start = places;
    }
  }
  if (best < want) return null;
  const puzzle = { ...hold, best, start, end, rows: heightOf(hold, start) };
  return levelFits(level, puzzle, survey(puzzle)) ? { puzzle } : null;
}

// Erzeugt einzelne Rätsel: zufällige Sterne, Regionen darum herum, dann so
// lange Grenzen verschieben, bis genau eine Lösung übrig bleibt.

import { N, STARS, CELLS, orthogonal, solve } from '../js/engine.js';

/** Alle Spaltenpaare einer Zeile, die sich nicht berühren. */
const PAIRS = [];
for (let a = 0; a < N; a++) for (let b = a + 2; b < N; b++) PAIRS.push([a, b]);

/** Kleiner, reproduzierbarer Zufallsgenerator (mulberry32). */
export function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pickOne = (list, rnd) => list[(rnd() * list.length) | 0];

export function shuffled(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = (rnd() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function randomStars(rnd) {
  const cols = new Array(N).fill(0);
  const rows = [];
  const walk = (r) => {
    if (r === N) return true;
    for (const [a, b] of shuffled(PAIRS, rnd)) {
      if (cols[a] >= STARS || cols[b] >= STARS) continue;
      const prev = rows[r - 1];
      if (prev && prev.some((p) => Math.abs(p - a) < 2 || Math.abs(p - b) < 2)) continue;
      cols[a]++;
      cols[b]++;
      rows.push([a, b]);
      if (walk(r + 1)) return true;
      rows.pop();
      cols[a]--;
      cols[b]--;
    }
    return false;
  };
  walk(0);
  return rows.flatMap((p, r) => p.map((c) => r * N + c));
}

/** Verbindet Sterne paarweise über kurze Wege und füllt den Rest zufällig auf. */
function randomRegions(stars, rnd) {
  const regions = new Array(CELLS).fill(-1);
  const isStar = new Set(stars);
  let open = shuffled(stars, rnd);
  let id = 0;
  while (open.length) {
    const start = open.pop();
    regions[start] = id;
    const from = new Map([[start, -1]]);
    let queue = [start];
    let goal = -1;
    while (queue.length && goal < 0) {
      const next = [];
      for (const i of shuffled(queue, rnd)) {
        for (const n of shuffled(orthogonal(i), rnd)) {
          if (from.has(n) || regions[n] >= 0) continue;
          from.set(n, i);
          if (isStar.has(n)) {
            goal = n;
            break;
          }
          next.push(n);
        }
        if (goal >= 0) break;
      }
      queue = next;
    }
    if (goal < 0) return null;
    for (let i = goal; i !== start; i = from.get(i)) regions[i] = id;
    open = open.filter((s) => s !== goal);
    id++;
  }
  // Ungleiche Wachstumslust ergibt abwechslungsreiche Regionsgrößen.
  const appetite = Array.from({ length: N }, () => 0.08 + rnd() ** 2);
  let empty = regions.filter((r) => r < 0).length;
  while (empty) {
    const i = (rnd() * CELLS) | 0;
    if (regions[i] >= 0) continue;
    const near = orthogonal(i).filter((n) => regions[n] >= 0);
    if (!near.length) continue;
    const g = regions[near[(rnd() * near.length) | 0]];
    if (rnd() < appetite[g]) {
      regions[i] = g;
      empty--;
    }
  }
  return regions;
}

/** Bleibt die Region zusammenhängend, wenn `cell` sie verlässt? */
function staysConnected(regions, cell) {
  const g = regions[cell];
  const near = orthogonal(cell).filter((n) => regions[n] === g);
  if (near.length < 2) return true;
  const seen = new Set([cell, near[0]]);
  const stack = [near[0]];
  while (stack.length) {
    for (const n of orthogonal(stack.pop())) {
      if (regions[n] === g && !seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return near.every((n) => seen.has(n));
}

export function makePuzzle(rnd, tries = 150) {
  const stars = randomStars(rnd);
  const regions = randomRegions(stars, rnd);
  if (!regions) return null;
  const isStar = new Set(stars);
  for (let t = 0; t < tries; t++) {
    const solutions = solve(regions, 6);
    if (solutions.length === 1) return regions;
    const wrong = solutions.filter((s) => s.some((i) => !isStar.has(i)));
    // Ein Feld verschieben, das möglichst viele falsche Lösungen trägt.
    const votes = new Map();
    for (const s of wrong) {
      for (const i of s) if (!isStar.has(i)) votes.set(i, (votes.get(i) || 0) + 1);
    }
    const order = shuffled([...votes.keys()], rnd).sort((a, b) => votes.get(b) - votes.get(a));
    let moved = false;
    for (const i of order) {
      const others = [...new Set(orthogonal(i).map((n) => regions[n]))].filter(
        (g) => g !== regions[i]
      );
      if (!others.length || !staysConnected(regions, i)) continue;
      regions[i] = others[(rnd() * others.length) | 0];
      moved = true;
      break;
    }
    if (!moved) return null;
  }
  return null;
}

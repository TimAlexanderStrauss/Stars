// Erzeugt „Umlaufbahn“-Rätsel: erst eine zufällige Bahn, dann so viele Mauern,
// dass sie die einzige ist, dann alles Überflüssige wieder weg.

import { gridOf, edgeBetween, startState, orbitModel, SIZES } from '../js/games/orbit.js';
import { solveLogically } from '../js/logic.js';
import { pickOne, shuffled } from './generator.mjs';


/** Bahn, die höchstens `rocks` Felder frei lässt. Feldliste in Reihenfolge oder null. */
function randomLoop(n, rocks, rnd) {
  const mid = Math.floor(n / 2);
  let path = [mid * n + mid, mid * n + mid + 1, (mid - 1) * n + mid + 1, (mid - 1) * n + mid];
  const used = new Set(path);
  const row = (i) => Math.floor(i / n);
  const inside = (r, c) => r >= 0 && r < n && c >= 0 && c < n;
  for (let t = 0; t < 40000; t++) {
    if (n * n - used.size <= rocks && t > 1500) return path;
    const k = (rnd() * path.length) | 0;
    const at = (j) => path[(k + j) % path.length];
    const what = rnd();
    if (what < 0.5) {
      // Ausbeulen: a–d wird zu a–b–c–d
      const [a, d] = [at(0), at(1)];
      const side = rnd() < 0.5 ? 1 : -1;
      const [dr, dc] = row(a) === row(d) ? [side, 0] : [0, side];
      const cells = [a, d].map((x) => [row(x) + dr, (x % n) + dc]);
      if (!cells.every(([r, c]) => inside(r, c) && !used.has(r * n + c))) continue;
      const [b, c] = cells.map(([r, x]) => r * n + x);
      path.splice(k + 1, 0, b, c);
      used.add(b).add(c);
    } else if (what < 0.93) {
      // Ecke umklappen: a–b–c wird zu a–d–c
      const [a, b, c] = [at(0), at(1), at(2)];
      if (row(a) === row(c) || a % n === c % n) continue;
      const d = a + c - b;
      if (used.has(d)) continue;
      path[(k + 1) % path.length] = d;
      used.delete(b);
      used.add(d);
    } else if (path.length > 8) {
      // Beule zurücknehmen: a–b–c–d wird zu a–d
      const [a, b, c, d] = [at(0), at(1), at(2), at(3)];
      if (edgeBetween(n, a, d) < 0) continue;
      used.delete(b);
      used.delete(c);
      path = path.filter((x) => x !== b && x !== c);
    }
  }
  return null;
}

const ROCKS = { leicht: [0, 2, 4], mittel: [1, 3, 5], schwer: [0, 2, 4, 6], experte: [1, 3, 5, 7] };

/**
 * leicht   jeder Schritt ergibt sich direkt
 * mittel   höchstens zwei kurze Gedankenketten
 * schwer   einige kurze Ketten
 * experte  mehrere, auch längere Ketten
 */
export function levelFits(level, g) {
  if (!g.solved) return false;
  const longest = Math.max(0, ...g.chains);
  if (level === 'leicht') return g.chains.length === 0;
  if (level === 'mittel') return g.chains.length >= 1 && g.chains.length <= 2 && longest <= 5;
  if (level === 'schwer') return g.chains.length >= 3 && g.chains.length <= 6 && longest <= 8;
  return g.chains.length >= 6 && g.chains.length <= 12 && longest >= 6 && longest <= 14;
}

export function makeOrbit(level, rnd) {
  const n = SIZES[level];
  const want = pickOne(ROCKS[level], rnd);
  const path = randomLoop(n, want, rnd);
  if (!path || n * n - path.length !== want) return null;
  const grid = gridOf(n);
  const loop = new Array(grid.ends.length).fill(0);
  path.forEach((a, k) => (loop[edgeBetween(n, a, path[(k + 1) % path.length])] = 1));
  const walls = new Array(loop.length).fill(0);
  const rocks = grid.edges.map((list) => (list.some((e) => loop[e]) ? 0 : 1));
  const puzzle = { n, loop, walls, rocks };
  const model = orbitModel(puzzle);
  const maxLength = level === 'leicht' ? 0 : level === 'mittel' ? 5 : level === 'schwer' ? 8 : 14;
  const maxChains = { leicht: 0, mittel: 2, schwer: 6, experte: 12 }[level];
  const grade = () => solveLogically(model, startState(puzzle), maxLength, maxChains, true);

  // Mauern dort setzen, wo der Löser nicht weiterkommt
  let g = grade();
  for (let guard = 0; !g.solved; guard++) {
    const open = [];
    g.state.forEach((s, e) => s === 0 && !loop[e] && open.push(e));
    if (!open.length || guard > 40) return null;
    walls[pickOne(open, rnd)] = 1;
    g = grade();
  }
  // Überflüssige Mauern entfernen, solange die Stufe nicht überschritten wird
  for (const e of shuffled(walls.flatMap((w, i) => (w ? [i] : [])), rnd)) {
    walls[e] = 0;
    const next = grade();
    if (next.solved) g = next;
    else walls[e] = 1;
  }
  g = solveLogically(model, startState(puzzle), maxLength);
  return levelFits(level, g) ? { puzzle, grade: g } : null;
}

// Erzeugt „Tag & Nacht“-Rätsel: erst ein zufälliges Muster mit handlichen Flächen,
// dann Zahlen, dann so viel verstecken, wie die Stufe erlaubt.

import { SECRET, SIZES, areasOf, dayNightModel, startState } from '../js/games/daynight.js';
import { solveLogically } from '../js/logic.js';
import { pickOne, shuffled } from './generator.mjs';


const LARGEST = { leicht: 6, mittel: 8, schwer: 9, experte: 10 };

function randomPattern(n, largest, rnd) {
  const state = Array.from({ length: n * n }, () => (rnd() < 0.5 ? 1 : 2));
  const cost = () => {
    let sum = 0;
    for (const { cells } of areasOf(n, state).areas) {
      const s = cells.length;
      sum += s === 1 ? 1.6 : s === 2 ? 0.6 : s > largest ? 2 + (s - largest) : 0;
    }
    return sum;
  };
  let now = cost();
  for (let t = 0; t < 900; t++) {
    const i = (rnd() * state.length) | 0;
    state[i] = 3 - state[i];
    const next = cost();
    if (next <= now + (rnd() < 0.06 ? 1 : 0)) now = next;
    else state[i] = 3 - state[i];
  }
  const sizes = areasOf(n, state).areas.map((a) => a.cells.length);
  return Math.max(...sizes) <= largest ? state : null;
}

const LIMITS = {
  leicht: { chains: 0, longest: 0, secrets: 0.1, given: 0.45 },
  mittel: { chains: 3, longest: 5, secrets: 0.25, given: 0.3 },
  schwer: { chains: 7, longest: 8, secrets: 0.35, given: 0.15 },
  experte: { chains: 14, longest: 12, secrets: 0.45, given: 0 },
};

/** Wie bei der Umlaufbahn zählt, wie oft und wie weit man vorausdenken muss. */
export function levelFits(level, g) {
  if (!g.solved) return false;
  const count = g.chains.length;
  const longest = Math.max(0, ...g.chains);
  if (level === 'leicht') return count === 0;
  if (level === 'mittel') return count >= 1 && count <= 3 && longest <= 5;
  if (level === 'schwer') return count >= 3 && count <= 7 && longest <= 8;
  return count >= 6 && count <= 14 && longest <= 12;
}

export function makeDayNight(level, rnd) {
  const n = SIZES[level];
  const solution = randomPattern(n, LARGEST[level], rnd);
  if (!solution) return null;
  const { areas, id } = areasOf(n, solution);
  const clues = new Array(n * n).fill(0);
  const given = new Array(n * n).fill(0);
  const places = areas.map(({ cells }) => pickOne(cells, rnd));
  places.forEach((i, a) => (clues[i] = areas[a].cells.length));
  const puzzle = { n, solution, clues, given };
  const limit = LIMITS[level];
  const grade = (longest = limit.longest, chains = limit.chains, quick = true) =>
    solveLogically(dayNightModel(puzzle), startState(puzzle), longest, chains, quick);
  const right = (g) => g.solved && g.state.every((s, i) => s === solution[i]);

  // Zuerst mit allen Farben und fast ohne Vorausdenken lösbar machen
  const first = () => grade(Math.min(limit.longest, 4), Math.min(limit.chains, 2));
  for (const i of places) given[i] = 1;
  let g = first();
  const open = (x) => x.state.filter((s) => !s).length;
  const extra = [];
  for (let guard = 0; !right(g); guard++) {
    const stuck = [...g.state].flatMap((s, i) => (s ? [] : [i]));
    if (!stuck.length || extra.length > n - 2) return null;
    if (guard < 14) {
      // Zahl in einer Fläche verschieben, bei der es noch hakt; nur behalten, wenn es hilft
      const a = id[pickOne(stuck, rnd)];
      const old = places[a];
      const move = (from, to) => {
        clues[from] = given[from] = 0;
        clues[to] = areas[a].cells.length;
        given[to] = 1;
        places[a] = to;
      };
      move(old, pickOne(areas[a].cells, rnd));
      const next = first();
      if (open(next) <= stuck.length) g = next;
      else move(places[a], old);
    } else {
      // Sonst ein Feld ohne Zahl vorgeben
      const i = pickOne(stuck, rnd);
      given[i] = 1;
      extra.push(i);
      g = first();
    }
  }
  const keep = (change, back) => {
    change();
    const next = grade();
    if (right(next) && next.chains.length <= limit.chains) g = next;
    else back();
  };
  for (const i of extra) keep(() => (given[i] = 0), () => (given[i] = 1));
  if (extra.filter((i) => given[i] && !clues[i]).length > (level === 'experte' ? 4 : 3)) return null;
  let shown = places.length;
  for (const i of shuffled(places, rnd)) {
    if (shown <= Math.max(1, Math.round(limit.given * places.length))) break;
    keep(() => ((given[i] = 0), shown--), () => ((given[i] = 1), shown++));
  }
  let secrets = 0;
  for (const i of shuffled(places, rnd)) {
    if (secrets >= limit.secrets * places.length) break;
    const size = clues[i];
    if (size < 2) continue;
    keep(() => ((clues[i] = SECRET), secrets++), () => ((clues[i] = size), secrets--));
  }
  g = grade(limit.longest, Infinity, false);
  return levelFits(level, g) ? { puzzle, grade: g } : null;
}

// „Umlaufbahn“: eine geschlossene Bahn durch alle freien Felder.
//
// Kanten zwischen Nachbarfeldern sind durchnummeriert, erst die waagerechten
// (r, c)–(r, c+1), dann die senkrechten (r, c)–(r+1, c). Antworten: PATH oder NONE.

import { B64 } from '../code.js';

export const OPEN = 0;
export const PATH = 1;
export const NONE = 2;

export const SIZES = { leicht: 6, mittel: 7, schwer: 8, experte: 9 };

const grids = new Map();

/** Nachbarschaften eines n×n-Felds: ends[Kante] = [a, b], edges[Feld] = [Kanten]. */
export function gridOf(n) {
  if (grids.has(n)) return grids.get(n);
  const ends = [];
  const edges = Array.from({ length: n * n }, () => []);
  const link = (a, b) => {
    edges[a].push(ends.length);
    edges[b].push(ends.length);
    ends.push([a, b]);
  };
  for (let r = 0; r < n; r++) for (let c = 0; c < n - 1; c++) link(r * n + c, r * n + c + 1);
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n; c++) link(r * n + c, r * n + c + n);
  const grid = { n, ends, edges };
  grids.set(n, grid);
  return grid;
}

export function edgeBetween(n, a, b) {
  if (b < a) [a, b] = [b, a];
  const r = Math.floor(a / n);
  if (b === a + 1 && a % n < n - 1) return r * (n - 1) + (a % n);
  if (b === a + n) return n * (n - 1) + a;
  return -1;
}

/**
 * Ein Rätsel: { n, loop, walls, rocks }
 * loop = Kanten der Lösung (0/1), walls = gesperrte Kanten (0/1), rocks = gesperrte Felder (0/1)
 */
export function encode({ loop, walls }) {
  let out = '';
  for (let e = 0; e < loop.length; e += 3) {
    let v = 0;
    for (let k = 0; k < 3; k++) v = v * 4 + (loop[e + k] ? 2 : walls[e + k] ? 1 : 0);
    out += B64[v];
  }
  return out;
}

export const codeLength = (n) => Math.ceil((2 * n * (n - 1)) / 3);

function finish(n, loop, walls) {
  const { edges } = gridOf(n);
  return { n, loop, walls, rocks: edges.map((list) => (list.some((e) => loop[e]) ? 0 : 1)) };
}

export function decode(code, n) {
  const total = 2 * n * (n - 1);
  const loop = [];
  const walls = [];
  for (const ch of code) {
    const v = B64.indexOf(ch);
    for (const d of [v >> 4, (v >> 2) & 3, v & 3]) {
      if (loop.length === total) break;
      loop.push(d === 2 ? 1 : 0);
      walls.push(d === 1 ? 1 : 0);
    }
  }
  return finish(n, loop, walls);
}

/** Dreht und spiegelt ein Rätsel, t = 0–7. */
export function transform({ n, loop, walls }, t) {
  const move = (cell) => {
    let r = Math.floor(cell / n);
    let c = cell % n;
    if (t & 4) [r, c] = [c, r];
    if (t & 1) r = n - 1 - r;
    if (t & 2) c = n - 1 - c;
    return r * n + c;
  };
  const newLoop = new Array(loop.length).fill(0);
  const newWalls = new Array(loop.length).fill(0);
  gridOf(n).ends.forEach(([a, b], e) => {
    const target = edgeBetween(n, move(a), move(b));
    newLoop[target] = loop[e];
    newWalls[target] = walls[e];
  });
  return finish(n, newLoop, newWalls);
}

/** Ausgangslage: Mauern und Kanten an Hindernissen stehen fest, der Rest ist offen. */
export function startState({ n, walls, rocks }) {
  return gridOf(n).ends.map(([a, b], e) => (walls[e] || rocks[a] || rocks[b] ? NONE : OPEN));
}

/** Folgt der Bahn ab Kante e über Feld `cell` hinaus. { end, length, closed } */
function follow(grid, state, e, cell) {
  let edge = e;
  let at = cell;
  let length = 1;
  for (;;) {
    let next = -1;
    for (const x of grid.edges[at]) if (x !== edge && state[x] === PATH) next = x;
    if (next < 0) return { end: at, length, closed: false };
    if (next === e) return { end: at, length, closed: true };
    edge = next;
    at = grid.ends[edge][0] === at ? grid.ends[edge][1] : grid.ends[edge][0];
    length++;
  }
}

export function orbitModel(puzzle) {
  const grid = gridOf(puzzle.n);
  const free = puzzle.rocks.filter((x) => !x).length;
  return {
    size: grid.ends.length,
    clash(state, i) {
      for (const cell of grid.ends[i]) {
        let path = 0;
        let open = 0;
        for (const e of grid.edges[cell]) {
          if (state[e] === PATH) path++;
          else if (state[e] === OPEN) open++;
        }
        if (path > 2) return { kind: 'fork', cell, cost: 1 };
        if (!puzzle.rocks[cell] && path + open < 2) return { kind: 'dead', cell, cost: 1 };
      }
      if (state[i] === PATH) {
        const run = follow(grid, state, i, grid.ends[i][0]);
        if (run.closed && run.length < free) return { kind: 'loop', cell: grid.ends[i][0], length: run.length, cost: 2 };
      }
      return null;
    },
    near(state, i) {
      const [a, b] = grid.ends[i];
      const out = [...grid.edges[a], ...grid.edges[b]];
      if (state[i] === PATH) {
        // Die beiden Enden der längeren Bahn dürfen sich nun nicht mehr treffen.
        const x = follow(grid, state, i, a);
        if (!x.closed) out.push(...grid.edges[x.end], ...grid.edges[follow(grid, state, i, b).end]);
      }
      return out;
    },
  };
}

/** Kanten der geschlossenen Schleife oder Bahn, zu der Kante e gehört. */
export function runOf(n, state, e) {
  const grid = gridOf(n);
  const seen = new Set([e]);
  const stack = [e];
  while (stack.length) {
    for (const cell of grid.ends[stack.pop()]) {
      for (const x of grid.edges[cell]) {
        if (state[x] === PATH && !seen.has(x)) {
          seen.add(x);
          stack.push(x);
        }
      }
    }
  }
  return [...seen];
}

/** Regelverstöße: Felder mit Abzweigung und zu früh geschlossene Bahnen. */
export function conflicts(puzzle, state) {
  const { n, rocks } = puzzle;
  const grid = gridOf(n);
  const cells = new Set();
  const edges = new Set();
  const degree = grid.edges.map((list) => list.filter((e) => state[e] === PATH).length);
  degree.forEach((d, cell) => {
    if (d <= 2) return;
    cells.add(cell);
    for (const e of grid.edges[cell]) if (state[e] === PATH) edges.add(e);
  });
  const free = rocks.filter((x) => !x).length;
  const seen = new Set();
  state.forEach((s, e) => {
    if (s !== PATH || seen.has(e)) return;
    const run = runOf(n, state, e);
    for (const x of run) seen.add(x);
    const ring = run.every((x) => grid.ends[x].every((cell) => degree[cell] === 2));
    if (ring && run.length < free) for (const x of run) edges.add(x);
  });
  return { cells, edges };
}

export function isSolved(puzzle, state) {
  const { n, rocks } = puzzle;
  const grid = gridOf(n);
  const paths = [];
  state.forEach((s, e) => s === PATH && paths.push(e));
  const free = rocks.filter((x) => !x).length;
  if (paths.length !== free) return false;
  if (!grid.edges.every((list, cell) => list.filter((e) => state[e] === PATH).length === (rocks[cell] ? 0 : 2))) return false;
  return runOf(n, state, paths[0]).length === free;
}

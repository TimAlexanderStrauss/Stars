// „Tag & Nacht“: jedes Feld ist hell oder dunkel. Zusammenhängende Felder einer
// Farbe bilden eine Fläche, jede Fläche enthält genau eine Zahl oder ein „?“.

import { B64 } from '../code.js';

export const OPEN = 0;
export const DAY = 1;
export const NIGHT = 2;
export const SECRET = -1; // „?“: Größe unbekannt

export const SIZES = { leicht: 6, mittel: 7, schwer: 8, experte: 9 };

const flat = new Map();
/** Dieselben Nachbarn als flache Liste, vier Plätze je Feld, -1 = Rand. Nur zum Rechnen. */
function flatGrid(n) {
  if (!flat.has(n)) {
    flat.set(n, Int16Array.from(gridOf(n).flatMap((list) => [0, 1, 2, 3].map((k) => list[k] ?? -1))));
  }
  return flat.get(n);
}

const grids = new Map();
export function gridOf(n) {
  if (!grids.has(n)) {
    grids.set(
      n,
      Array.from({ length: n * n }, (_, i) => {
        const out = [];
        if (i >= n) out.push(i - n);
        if (i % n > 0) out.push(i - 1);
        if (i % n < n - 1) out.push(i + 1);
        if (i < n * (n - 1)) out.push(i + n);
        return out;
      })
    );
  }
  return grids.get(n);
}

/** Zusammenhängende Flächen: { id: [Fläche je Feld, -1 offen], areas: [{ color, cells }] } */
export function areasOf(n, state) {
  const near = gridOf(n);
  const id = new Int16Array(n * n).fill(-1);
  const areas = [];
  for (let i = 0; i < id.length; i++) {
    if (!state[i] || id[i] >= 0) continue;
    const cells = [i];
    id[i] = areas.length;
    for (let h = 0; h < cells.length; h++) {
      for (const x of near[cells[h]]) {
        if (state[x] === state[i] && id[x] < 0) {
          id[x] = areas.length;
          cells.push(x);
        }
      }
    }
    areas.push({ color: state[i], cells });
  }
  return { id, areas };
}

/**
 * Ein Rätsel: { n, solution, clues, given }
 * solution = Farbe je Feld, clues = Zahl, SECRET oder 0, given = Farbe von Anfang an sichtbar
 */
export function encode({ solution, clues, given }) {
  return solution
    .map((s, i) => B64[(s - 1) + (clues[i] ? (clues[i] === SECRET ? 2 : 1) : 0) * 2 + (given[i] ? 8 : 0)])
    .join('');
}

export function decode(code, n) {
  const v = [...code].map((ch) => B64.indexOf(ch));
  const solution = v.map((x) => (x & 1) + 1);
  const { id, areas } = areasOf(n, solution);
  return {
    n,
    solution,
    clues: v.map((x, i) => [0, areas[id[i]].cells.length, SECRET][(x >> 1) & 3]),
    given: v.map((x) => x >> 3),
  };
}

/** t = 0–15: acht Drehungen und Spiegelungen, dazu die Farben vertauscht. */
export function transform({ n, solution, clues, given }, t) {
  const from = (i) => {
    let r = Math.floor(i / n);
    let c = i % n;
    if (t & 1) r = n - 1 - r;
    if (t & 2) c = n - 1 - c;
    if (t & 4) [r, c] = [c, r];
    return r * n + c;
  };
  const turned = (list) => list.map((_, i) => list[from(i)]);
  const colors = turned(solution);
  return {
    n,
    solution: t & 8 ? colors.map((s) => 3 - s) : colors,
    clues: turned(clues),
    given: turned(given),
  };
}

export const startState = ({ solution, given }) => solution.map((s, i) => (given[i] ? s : OPEN));

// Arbeitsspeicher für check(), damit beim Rechnen nichts neu angelegt wird.
const LIMIT = 81;
const label = new Int16Array(LIMIT); // Fläche je Feld
const order = new Int16Array(LIMIT); // Felder, nach Flächen sortiert
const from = new Int16Array(LIMIT + 1); // Beginn jeder Fläche in `order`
const clueOf = new Int16Array(LIMIT);
const steps = new Int16Array(LIMIT);
const stamp = new Int32Array(LIMIT);
const queue = new Int16Array(LIMIT);
let round = 0;

const cellsOf = (a) => [...order.subarray(from[a], from[a + 1])];

/**
 * Prüft jede Fläche: Kann sie noch genau eine Zahl enthalten und deren Größe
 * erreichen? Gibt den leichtesten Widerspruch zurück oder null.
 */
function check(near, clues, state) {
  const total = clues.length;
  label.fill(-1);
  let count = 0;
  let end = 0;
  for (let i = 0; i < total; i++) {
    const color = state[i];
    if (!color || label[i] >= 0) continue;
    from[count] = end;
    order[end++] = i;
    label[i] = count;
    let clue = 0;
    let two = false;
    for (let h = from[count]; h < end; h++) {
      const cell = order[h];
      if (clues[cell]) {
        if (clue) two = true;
        clue = clues[cell];
      }
      for (let k = 4 * cell; k < 4 * cell + 4; k++) {
        const x = near[k];
        if (x >= 0 && state[x] === color && label[x] < 0) {
          label[x] = count;
          order[end++] = x;
        }
      }
    }
    clueOf[count] = clue;
    from[++count] = end;
    if (two) return { kind: 'two', cells: cellsOf(count - 1), cost: 1 };
    if (clue > 0 && end - from[count - 1] > clue) return { kind: 'big', cells: cellsOf(count - 1), clue, cost: 1 };
  }

  let worst = null;
  for (let a = 0; a < count; a++) {
    const clue = clueOf[a];
    const own = from[a + 1] - from[a];
    if (clue === SECRET || own === clue) continue;
    // Wohin kann die Fläche wachsen? Felder, die zwei Zahlen verbänden, zählen nicht.
    const color = state[order[from[a]]];
    round++;
    let tail = 0;
    for (let h = from[a]; h < from[a + 1]; h++) {
      const i = order[h];
      stamp[i] = round;
      steps[i] = 0;
      queue[tail++] = i;
    }
    let fine = false;
    let open = false;
    search: for (let h = 0; h < tail; h++) {
      const at = 4 * queue[h];
      const d = steps[queue[h]];
      for (let k = at; k < at + 4; k++) {
        const x = near[k];
        if (x < 0 || stamp[x] === round) continue;
        if (state[x]) {
          if (state[x] !== color) continue;
          const b = label[x]; // angrenzende Fläche gleicher Farbe
          if (clueOf[b]) {
            if (!clue && (clueOf[b] === SECRET || own + d + from[b + 1] - from[b] <= clueOf[b])) {
              fine = true;
              break search;
            }
            continue;
          }
          for (let y = from[b]; y < from[b + 1]; y++) {
            stamp[order[y]] = round;
            steps[order[y]] = d;
            queue[tail++] = order[y];
          }
        } else {
          if (clues[x]) {
            if (!clue && (clues[x] === SECRET || own + d + 1 <= clues[x])) {
              fine = true;
              break search;
            }
            continue;
          }
          if (clue) {
            // Berührt das Feld schon eine Fläche mit eigener Zahl?
            let blocked = false;
            for (let y = 4 * x; y < 4 * x + 4; y++) {
              const b = near[y] < 0 ? -1 : label[near[y]];
              if (b >= 0 && b !== a && clueOf[b] && state[near[y]] === color) blocked = true;
            }
            if (blocked) continue;
          }
          open = true;
          stamp[x] = round;
          steps[x] = d + 1;
          queue[tail++] = x;
        }
        if (clue && tail >= clue) {
          fine = true;
          break search;
        }
      }
    }
    if (fine) continue;
    const cost = !open ? 1 : clue ? 2 : 3;
    if (!worst || cost < worst.cost) {
      worst = { kind: clue ? 'small' : 'none', cells: cellsOf(a), clue, reach: [...queue.subarray(0, tail)], cost };
      if (cost === 1) return worst;
    }
  }
  return worst;
}

export function dayNightModel({ n, clues }) {
  const near = gridOf(n);
  const beside = flatGrid(n);
  const numbers = Int16Array.from(clues);
  const around = near.map((list, i) => [...new Set([...list, ...list.flatMap((x) => near[x])])].filter((x) => x !== i));
  return {
    size: n * n,
    clash: (state) => check(beside, numbers, state),
    near(state, i) {
      // Felder rund um die eigene Fläche und in der Nähe
      const out = new Set(around[i]);
      const seen = new Set([i]);
      const stack = [i];
      while (stack.length) {
        for (const x of near[stack.pop()]) {
          if (state[x] === state[i] && !seen.has(x)) {
            seen.add(x);
            stack.push(x);
          } else if (!state[x]) out.add(x);
        }
      }
      return [...out];
    },
  };
}

/** Flächen, die sicher falsch sind, und Zahlen, deren Fläche fertig ist. */
export function review({ n, clues }, state) {
  const near = gridOf(n);
  const { areas } = areasOf(n, state);
  const errors = new Set();
  const finished = new Set();
  for (const { color, cells } of areas) {
    const found = cells.filter((i) => clues[i]);
    const closed = cells.every((i) => near[i].every((x) => state[x]));
    const clue = found.length ? clues[found[0]] : 0;
    const bad =
      found.length > 1 || (clue > 0 && cells.length > clue) || (closed && (!found.length || (clue > 0 && cells.length !== clue)));
    if (bad) for (const i of cells) errors.add(i);
    else if (closed) finished.add(found[0]);
  }
  return { errors, finished };
}

export function isSolved(puzzle, state) {
  return !state.includes(OPEN) && review(puzzle, state).errors.size === 0;
}

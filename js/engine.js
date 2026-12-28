// Spiellogik ohne Oberfläche: läuft im Browser und in Node.
//
// Ein Rätsel ist ein Array `regions` mit 81 Einträgen (Region 0–8 je Feld).
// Ein Brett ist ein Array `val` mit 81 Einträgen: STAR, CROSS oder EMPTY.

export const N = 9;
export const STARS = 2;
export const CELLS = N * N;
export const EMPTY = 0;
export const STAR = 1;
export const CROSS = -1;

export const rowOf = (i) => (i / N) | 0;
export const colOf = (i) => i % N;

export const NEIGHBORS = Array.from({ length: CELLS }, (_, i) => {
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = rowOf(i) + dr;
      const c = colOf(i) + dc;
      if ((dr || dc) && r >= 0 && r < N && c >= 0 && c < N) out.push(r * N + c);
    }
  }
  return out;
});

const TOUCH = Array.from({ length: CELLS }, (_, i) => {
  const t = new Uint8Array(CELLS);
  t[i] = 1;
  for (const n of NEIGHBORS[i]) t[n] = 1;
  return t;
});

/** Direkte Nachbarn (oben, unten, links, rechts). */
export function orthogonal(i) {
  const out = [];
  if (rowOf(i) > 0) out.push(i - N);
  if (rowOf(i) < N - 1) out.push(i + N);
  if (colOf(i) > 0) out.push(i - 1);
  if (colOf(i) < N - 1) out.push(i + 1);
  return out;
}

// ---------------------------------------------------------------------------
// Kodierung: 144 Kanten (Wand ja/nein) in 24 URL-sichere Base64-Zeichen
// ---------------------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function encode(regions) {
  const bits = [];
  for (let i = 0; i < CELLS; i++) {
    if (colOf(i) < N - 1) bits.push(regions[i] !== regions[i + 1] ? 1 : 0);
    if (rowOf(i) < N - 1) bits.push(regions[i] !== regions[i + N] ? 1 : 0);
  }
  let out = '';
  for (let b = 0; b < bits.length; b += 6) {
    let v = 0;
    for (let k = 0; k < 6; k++) v = (v << 1) | bits[b + k];
    out += B64[v];
  }
  return out;
}

export function decode(code) {
  const bits = [];
  for (const ch of code) {
    const v = B64.indexOf(ch);
    for (let k = 5; k >= 0; k--) bits.push((v >> k) & 1);
  }
  const open = Array.from({ length: CELLS }, () => []);
  let b = 0;
  const link = (i, j) => {
    if (!bits[b++]) {
      open[i].push(j);
      open[j].push(i);
    }
  };
  for (let i = 0; i < CELLS; i++) {
    if (colOf(i) < N - 1) link(i, i + 1);
    if (rowOf(i) < N - 1) link(i, i + N);
  }
  const regions = new Array(CELLS).fill(-1);
  let id = 0;
  for (let i = 0; i < CELLS; i++) {
    if (regions[i] >= 0) continue;
    const stack = [i];
    regions[i] = id;
    while (stack.length) {
      for (const n of open[stack.pop()]) {
        if (regions[n] < 0) {
          regions[n] = id;
          stack.push(n);
        }
      }
    }
    id++;
  }
  return regions;
}

/** Dreht/spiegelt ein Rätsel. t = 0–7 (die acht Symmetrien des Quadrats). */
export function transform(regions, t) {
  const out = new Array(CELLS);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      let a = t & 1 ? N - 1 - r : r;
      let b = t & 2 ? N - 1 - c : c;
      if (t & 4) [a, b] = [b, a];
      out[r * N + c] = regions[a * N + b];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Schneller Löser (Backtracking zeilenweise mit Bitmasken)
// ---------------------------------------------------------------------------

const PATTERNS = [];
for (let a = 0; a < N; a++) {
  for (let b = a + 2; b < N; b++) PATTERNS.push([a, b, (1 << a) | (1 << b)]);
}

// Je Region drei Bit; +1 pro Feld macht "mehr als zwei" am obersten Bit sichtbar.
const ONES = 0o111111111;
const HIGH = 0o444444444;

/** Liefert bis zu `limit` Lösungen als Arrays von Sternfeldern. */
export function solve(regions, limit = 2) {
  const lastRow = new Array(N).fill(0);
  for (let i = 0; i < CELLS; i++) lastRow[regions[i]] = rowOf(i);
  const doneMask = [];
  const doneWant = [];
  for (let r = 0; r < N; r++) {
    let m = 0;
    let w = 0;
    for (let g = 0; g < N; g++) {
      if (lastRow[g] <= r) {
        m |= 7 << (3 * g);
        w |= STARS << (3 * g);
      }
    }
    doneMask.push(m);
    doneWant.push(w);
  }
  const adds = [];
  for (let r = 0; r < N; r++) {
    adds.push(
      PATTERNS.map(([a, b]) => (1 << (3 * regions[r * N + a])) + (1 << (3 * regions[r * N + b])))
    );
  }

  const found = [];
  const picked = new Array(N);
  const walk = (r, prev, once, twice, count) => {
    if (r === N) {
      found.push(picked.flatMap((p, row) => [row * N + PATTERNS[p][0], row * N + PATTERNS[p][1]]));
      return found.length >= limit;
    }
    const blocked = prev | (prev << 1) | (prev >> 1) | twice;
    for (let p = 0; p < PATTERNS.length; p++) {
      const mask = PATTERNS[p][2];
      if (mask & blocked) continue;
      const next = count + adds[r][p];
      if ((next + ONES) & HIGH) continue;
      if ((next & doneMask[r]) !== doneWant[r]) continue;
      picked[r] = p;
      if (walk(r + 1, mask, once | mask, twice | (once & mask), next)) return true;
    }
    return false;
  };
  walk(0, 0, 0, 0, 0);
  return found;
}

// ---------------------------------------------------------------------------
// Logischer Löser: findet jeweils den einfachsten begründbaren Schritt.
// Er dient zum Einstufen der Rätsel und für die Tipps im Spiel.
// ---------------------------------------------------------------------------

/** Gruppen: 0–8 Zeilen, 9–17 Spalten, 18–26 Regionen. */
export function buildGroups(regions) {
  const groups = Array.from({ length: 27 }, () => []);
  for (let i = 0; i < CELLS; i++) {
    groups[rowOf(i)].push(i);
    groups[N + colOf(i)].push(i);
    groups[2 * N + regions[i]].push(i);
  }
  return groups;
}

export const groupsOf = (regions, i) => [rowOf(i), N + colOf(i), 2 * N + regions[i]];

function need(val, cells) {
  let n = STARS;
  for (const i of cells) if (val[i] === STAR) n--;
  return n;
}

/** Alle erlaubten Belegungen einer Gruppe mit ihren noch fehlenden Sternen. */
function placements(val, cells) {
  const n = need(val, cells);
  if (n < 0) return null;
  const free = cells.filter((i) => val[i] === EMPTY);
  if (n === 0) return [[]];
  if (n === 1) return free.map((i) => [i]);
  const out = [];
  for (let a = 0; a < free.length; a++) {
    for (let b = a + 1; b < free.length; b++) {
      if (!TOUCH[free[a]][free[b]]) out.push([free[a], free[b]]);
    }
  }
  return out;
}

/** Felder, die durch gesetzte Sterne direkt ausgeschlossen sind. */
export function directCrosses(val, groups) {
  const out = new Set();
  for (let i = 0; i < CELLS; i++) {
    if (val[i] !== STAR) continue;
    for (const n of NEIGHBORS[i]) if (val[n] === EMPTY) out.add(n);
  }
  for (const cells of groups) {
    if (need(val, cells) === 0) for (const i of cells) if (val[i] === EMPTY) out.add(i);
  }
  return [...out];
}

function settle(val, groups) {
  for (;;) {
    const x = directCrosses(val, groups);
    if (!x.length) return;
    for (const i of x) val[i] = CROSS;
  }
}

/** Erste Gruppe, die ihre Sterne nicht mehr unterbringt, sonst -1. */
function brokenGroup(val, groups) {
  for (let g = 0; g < groups.length; g++) {
    const p = placements(val, groups[g]);
    if (!p || !p.length) return g;
  }
  return -1;
}

/** Zwingende Züge innerhalb einer einzelnen Gruppe. */
function forcedInGroup(val, cells) {
  const p = placements(val, cells);
  if (!p || !p.length || !p[0].length) return null;
  const hits = new Map();
  for (const set of p) for (const i of set) hits.set(i, (hits.get(i) || 0) + 1);
  const stars = [];
  const crosses = [];
  for (const i of cells) {
    if (val[i] !== EMPTY) continue;
    const h = hits.get(i) || 0;
    if (h === p.length) stars.push(i);
    else if (h === 0) crosses.push(i);
  }
  return stars.length || crosses.length ? { stars, crosses } : null;
}

const LINE_SPANS = [];
for (let k = 1; k <= 4; k++) {
  for (const base of [0, N]) {
    for (let s = 0; s + k <= N; s++) LINE_SPANS.push({ base, from: s, size: k });
  }
}

/**
 * Zählen über Reihen hinweg: k benachbarte Zeilen (oder Spalten) brauchen
 * zusammen eine feste Zahl Sterne. Können die Regionen dort nur genau so viele
 * liefern (oder müssen sie es), ist der Rest ausgeschlossen.
 */
function countingStep(val, groups, span, regionPlacements) {
  const inSpan = new Uint8Array(CELLS);
  const lines = [];
  let want = 0;
  for (let k = 0; k < span.size; k++) {
    const g = span.base + span.from + k;
    lines.push(g);
    want += need(val, groups[g]);
    for (const i of groups[g]) inSpan[i] = 1;
  }
  if (!want) return null;

  const info = regionPlacements.map((sets) => {
    let min = 9;
    let max = 0;
    for (const set of sets) {
      let n = 0;
      for (const i of set) n += inSpan[i];
      if (n < min) min = n;
      if (n > max) max = n;
    }
    return { min, max };
  });
  const sumMin = info.reduce((s, x) => s + x.min, 0);
  const sumMax = info.reduce((s, x) => s + x.max, 0);

  for (const mode of ['min', 'max']) {
    if ((mode === 'min' ? sumMin : sumMax) !== want) continue;
    const crosses = [];
    const stars = [];
    let partial = false;
    const regions = [];
    for (let r = 0; r < N; r++) {
      const target = info[r][mode];
      if (target > 0) regions.push(2 * N + r);
      if (info[r].min === info[r].max) continue;
      const kept = regionPlacements[r].filter(
        (set) => set.reduce((n, i) => n + inSpan[i], 0) === target
      );
      for (const i of groups[2 * N + r]) {
        if (val[i] !== EMPTY) continue;
        if (!kept.some((set) => set.includes(i))) crosses.push(i);
        else if (kept.every((set) => set.includes(i))) stars.push(i);
      }
    }
    for (const r of regions) {
      const n = need(val, groups[r]);
      if (info[r - 2 * N][mode] !== n) partial = true;
    }
    if (crosses.length || stars.length) {
      return { tech: 'count', mode, lines, regions, want, partial, crosses, stars };
    }
  }
  return null;
}

/**
 * Setzt probeweise einen Stern auf `cell` und verfolgt bis zu `depth` Runden
 * zwingender Folgezüge. Liefert den Widerspruch oder null.
 */
function refute(val, groups, cell, depth) {
  const v = val.slice();
  v[cell] = STAR;
  settle(v, groups);
  let bad = brokenGroup(v, groups);
  if (bad >= 0) return { group: bad, rounds: 0, forced: [] };
  const forced = [];
  for (let round = 1; round <= depth; round++) {
    let moved = false;
    for (const cells of groups) {
      const f = forcedInGroup(v, cells);
      if (!f) continue;
      for (const i of f.stars) {
        if (v[i] === EMPTY) {
          v[i] = STAR;
          forced.push(i);
          moved = true;
        }
      }
      for (const i of f.crosses) {
        if (v[i] === EMPTY) {
          v[i] = CROSS;
          moved = true;
        }
      }
    }
    if (!moved) return null;
    settle(v, groups);
    bad = brokenGroup(v, groups);
    if (bad >= 0) return { group: bad, rounds: round, forced };
  }
  return null;
}

export const MAX_CHAIN = 5;

/**
 * Der einfachste nächste Schritt oder null.
 * Jeder Schritt hat `cost`: 0 trivial … ab 6 Widerspruchsketten.
 */
export function nextStep(val, groups, maxCost = 99) {
  const direct = directCrosses(val, groups);
  if (direct.length) return { tech: 'direct', cost: 0, stars: [], crosses: direct };

  // Eine Gruppe für sich betrachtet
  let inner = null;
  for (let g = 0; g < groups.length; g++) {
    const f = forcedInGroup(val, groups[g]);
    if (!f) continue;
    const free = groups[g].filter((i) => val[i] === EMPTY).length;
    const step = { tech: 'fit', cost: 1, group: g, free, ...f };
    if (!inner || free < inner.free) inner = step;
  }
  if (inner) return inner;
  if (maxCost < 2) return null;

  // Jede Belegung einer Gruppe berührt dasselbe Feld außerhalb
  for (let g = 0; g < groups.length; g++) {
    const p = placements(val, groups[g]);
    if (!p || !p.length || !p[0].length || p.length > 12) continue;
    const crosses = [];
    for (let i = 0; i < CELLS; i++) {
      if (val[i] !== EMPTY || groups[g].includes(i)) continue;
      if (p.every((set) => set.some((s) => TOUCH[s][i]))) crosses.push(i);
    }
    if (crosses.length) return { tech: 'touch', cost: 2, group: g, stars: [], crosses };
  }

  // Zählen über Zeilen und Spalten
  const regionPlacements = groups.slice(2 * N).map((cells) => placements(val, cells) || []);
  let count = null;
  for (const span of LINE_SPANS) {
    const step = countingStep(val, groups, span, regionPlacements);
    if (!step) continue;
    step.cost = Math.min(5, 1 + span.size + (step.partial ? 1 : 0));
    if (!count || step.cost < count.cost) count = step;
  }
  if (count && count.cost <= 3) return count.cost <= maxCost ? count : null;
  if (maxCost < 4) return null;

  // Ein Stern hier nähme einer Gruppe sofort den Platz
  for (let i = 0; i < CELLS; i++) {
    if (val[i] !== EMPTY) continue;
    const r = refute(val, groups, i, 0);
    if (r) return { tech: 'blocked', cost: 4, cell: i, group: r.group, stars: [], crosses: [i] };
  }
  if (count) return count.cost <= maxCost ? count : null;
  if (maxCost < 6) return null;

  // Widerspruch erst nach mehreren zwingenden Zügen
  for (let depth = 1; depth <= MAX_CHAIN; depth++) {
    if (5 + depth > maxCost) return null;
    let best = null;
    for (let i = 0; i < CELLS; i++) {
      if (val[i] !== EMPTY) continue;
      const r = refute(val, groups, i, depth);
      if (r && (!best || r.forced.length < best.forced.length)) {
        best = { tech: 'chain', cost: 5 + r.rounds, cell: i, stars: [], crosses: [i], ...r };
      }
    }
    if (best) return best;
  }
  return null;
}

export function applyStep(val, step) {
  for (const i of step.stars) val[i] = STAR;
  for (const i of step.crosses) val[i] = CROSS;
}

/** Löst rein logisch und protokolliert den Aufwand. */
export function grade(regions) {
  const groups = buildGroups(regions);
  const val = new Array(CELLS).fill(EMPTY);
  const steps = [];
  let left = CELLS;
  while (left > 0) {
    const step = nextStep(val, groups);
    if (!step) return { solved: false, steps };
    applyStep(val, step);
    steps.push(step);
    left = val.filter((v) => v === EMPTY).length;
  }
  const count = (from, to) => steps.filter((s) => s.cost >= from && s.cost <= to).length;
  return {
    solved: true,
    val,
    steps,
    max: Math.max(...steps.map((s) => s.cost)),
    score: steps.reduce((s, x) => s + x.cost * x.cost, 0),
    tricky: count(3, 5),
    hard: count(4, 5),
    chains: count(6, 99),
  };
}

export const LEVELS = ['leicht', 'mittel', 'schwer', 'experte'];

/**
 * Stufe eines Rätsels aus dem Lösungsprotokoll, oder -1.
 * Zwischen den Stufen bleibt absichtlich eine Lücke: Grenzfälle fliegen raus.
 *
 * leicht   eine Gruppe oder eine Reihe auf einmal betrachten genügt
 * mittel   mehrere Reihen zusammenzählen, direkte Sackgassen erkennen
 * schwer   einige kurze Widerspruchsketten
 * experte  viele, teils längere Widerspruchsketten
 */
export function levelOf(g) {
  if (!g.solved) return -1;
  if (g.max === 2) return 0;
  if (g.chains === 0) return g.tricky >= 3 && g.hard >= 1 ? 1 : -1;
  if (g.max <= 7 && g.chains >= 2 && g.chains <= 5) return 2;
  if (g.max <= 8 && g.chains >= 8 && g.chains <= 16) return 3;
  return -1;
}

// ---------------------------------------------------------------------------
// Regelprüfung während des Spiels
// ---------------------------------------------------------------------------

/** Sterne, die gegen eine Regel verstoßen (berühren sich oder zu viele). */
export function conflicts(val, groups) {
  const bad = new Set();
  for (let i = 0; i < CELLS; i++) {
    if (val[i] !== STAR) continue;
    for (const n of NEIGHBORS[i]) if (val[n] === STAR) bad.add(i);
  }
  for (const cells of groups) {
    const stars = cells.filter((i) => val[i] === STAR);
    if (stars.length > STARS) for (const i of stars) bad.add(i);
  }
  return bad;
}

export function isSolved(val, groups) {
  return groups.every((cells) => need(val, cells) === 0) && conflicts(val, groups).size === 0;
}

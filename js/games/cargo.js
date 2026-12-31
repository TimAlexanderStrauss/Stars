// „Frachtraum“: Kisten seitwärts schieben, fallen lassen, unter die Ladelinie bringen.
//
// Eine Stellung ist eine Liste von Plätzen, je Kiste einer: y * w + x, gemessen an
// ihrer linken unteren Ecke, y = 0 ist der Boden. Ein Zug schiebt eine Kiste beliebig
// weit in eine Richtung. Was dabei den Halt verliert, fällt sofort. Fällt eine andere
// Kiste, ist der Zug zu Ende; fällt nur die geschobene, darf sie unten weiterrutschen.

import { B64 } from '../code.js';

/**
 * Ein Rätsel: { w, goal, rows, best, boxes, start, end }
 * goal = Höhe der Ladelinie, rows = Höhe des Bretts, best = kleinste Zahl an Zügen,
 * boxes = [{ w, h }], start und end = Plätze am Anfang und in einer Lösung
 */
export function encode({ w, goal, best, boxes, start, end }) {
  return [w, goal, best, ...boxes.flatMap((b, i) => [(b.w - 1) * 8 + b.h - 1, start[i], end[i]])].map((v) => B64[v]).join('');
}

export function decode(code) {
  const [w, goal, best, ...rest] = [...code].map((ch) => B64.indexOf(ch));
  const boxes = [];
  const start = [];
  const end = [];
  for (let k = 0; k < rest.length; k += 3) {
    boxes.push({ w: (rest[k] >> 3) + 1, h: (rest[k] & 7) + 1 });
    start.push(rest[k + 1]);
    end.push(rest[k + 2]);
  }
  return { w, goal, best, boxes, start, end, rows: heightOf({ w, boxes }, start) };
}

/** Oberkante der höchsten Kiste */
export const heightOf = ({ w, boxes }, places) => Math.max(...places.map((p, i) => Math.floor(p / w) + boxes[i].h));

export const isSolved = ({ w, goal, boxes }, places) => boxes.every((b, i) => Math.floor(places[i] / w) + b.h <= goal);

/** Spiegelt ein Rätsel links gegen rechts. */
export function mirror(puzzle) {
  const { w, boxes } = puzzle;
  const flip = (places) => places.map((p, i) => p - (p % w) + w - (p % w) - boxes[i].w);
  return { ...puzzle, start: flip(puzzle.start), end: flip(puzzle.end) };
}

/** Überschneidet sich nichts, und hat jede Kiste Halt? Prüft gespeicherte Stände. */
export function isLegal(puzzle, places) {
  const { w, rows, boxes } = puzzle;
  if (places.length !== boxes.length) return false;
  const used = new Set();
  for (const [i, p] of places.entries()) {
    if (!(p >= 0) || (p % w) + boxes[i].w > w || Math.floor(p / w) + boxes[i].h > rows) return false;
    for (let y = 0; y < boxes[i].h; y++) {
      for (let x = 0; x < boxes[i].w; x++) {
        const cell = p + y * w + x;
        if (used.has(cell)) return false;
        used.add(cell);
      }
    }
  }
  return settle(puzzle, places).every((p, i) => p === places[i]);
}

/** Lässt alles fallen, was keinen Halt hat. Von unten nach oben landet jede Kiste auf dem, was schon liegt. */
export function settle({ w, boxes }, places) {
  const order = [];
  for (let i = 0; i < places.length; i++) {
    let k = i;
    for (; k > 0 && places[order[k - 1]] > places[i]; k--) order[k] = order[k - 1];
    order[k] = i;
  }
  const top = new Array(w).fill(0);
  const out = places.slice();
  for (const i of order) {
    const x = places[i] % w;
    const end = x + boxes[i].w;
    let y = 0;
    for (let c = x; c < end; c++) if (top[c] > y) y = top[c];
    for (let c = x; c < end; c++) top[c] = y + boxes[i].h;
    out[i] = y * w + x;
  }
  return out;
}

/**
 * Schiebt Kiste i um ein Feld nach links (-1) oder rechts (1).
 * null, wenn dort kein Platz ist, sonst { places, fell, over }:
 * fell = gefallene Kisten, over = der Zug ist damit zu Ende
 */
export function shift(puzzle, places, i, dir) {
  const { w, boxes } = puzzle;
  const x = (places[i] % w) + dir;
  const y = Math.floor(places[i] / w);
  if (x < 0 || x + boxes[i].w > w) return null;
  const edge = dir > 0 ? x + boxes[i].w - 1 : x;
  for (let j = 0; j < places.length; j++) {
    if (j === i) continue;
    const [jx, jy] = [places[j] % w, Math.floor(places[j] / w)];
    if (jx <= edge && edge < jx + boxes[j].w && jy < y + boxes[i].h && y < jy + boxes[j].h) return null;
  }
  const moved = places.slice();
  moved[i] += dir;
  const next = settle(puzzle, moved);
  const fell = [];
  for (let j = 0; j < next.length; j++) if (next[j] !== moved[j]) fell.push(j);
  return { places: next, fell, over: fell.some((j) => j !== i) };
}

/** Alle Stellungen nach genau einem Zug: { i, dir, places } */
export function moves(puzzle, places) {
  const out = [];
  for (let i = 0; i < places.length; i++) {
    for (const dir of [-1, 1]) {
      let at = places;
      for (;;) {
        const step = shift(puzzle, at, i, dir);
        if (!step) break;
        at = step.places;
        out.push({ i, dir, places: at });
        if (step.over) break;
      }
    }
  }
  return out;
}

/**
 * Karte aller Stellungen, die sich vom Anfang aus erreichen lassen, mit der Zahl der
 * Züge bis zur Lösung. Damit sind Tipps, Sackgassen und das Optimum nur noch Nachschlagen.
 *   left(places)   Züge bis zur Lösung, -1 in einer Sackgasse
 *   states         alle Stellungen
 *   dead           wie viele davon Sackgassen sind
 * Gibt null zurück, wenn es mehr als `limit` Stellungen sind.
 */
export function survey(puzzle, limit = Infinity) {
  const { boxes } = puzzle;
  // Gleiche Kisten sind austauschbar, darum zählt ihre Reihenfolge nicht.
  const kinds = new Map();
  boxes.forEach((b, i) => kinds.set(b.w * 8 + b.h, [...(kinds.get(b.w * 8 + b.h) || []), i]));
  const groups = [...kinds.values()];
  const code = new Array(boxes.length);
  const keyOf = (places) => {
    let k = 0;
    for (const group of groups) {
      if (group.length === 1) {
        code[k++] = places[group[0]];
        continue;
      }
      for (const p of group.map((i) => places[i]).sort((a, b) => a - b)) code[k++] = p;
    }
    return String.fromCharCode(...code);
  };
  const index = new Map([[keyOf(puzzle.start), 0]]);
  const states = [puzzle.start];
  const before = [[]];
  let front = [];
  for (let s = 0; s < states.length; s++) {
    if (isSolved(puzzle, states[s])) {
      front.push(s);
      continue;
    }
    for (const { places } of moves(puzzle, states[s])) {
      const key = keyOf(places);
      let t = index.get(key);
      if (t === undefined) {
        t = states.length;
        if (t >= limit) return null;
        index.set(key, t);
        states.push(places);
        before.push([]);
      }
      before[t].push(s);
    }
  }
  const left = new Int16Array(states.length).fill(-1);
  for (const s of front) left[s] = 0;
  let reached = front.length;
  for (let n = 1; front.length; n++) {
    const next = [];
    for (const t of front) {
      for (const s of before[t]) {
        if (left[s] >= 0) continue;
        left[s] = n;
        next.push(s);
      }
    }
    reached += next.length;
    front = next;
  }
  return {
    states,
    dead: states.length - reached,
    left: (places) => left[index.get(keyOf(places))] ?? -1,
  };
}

/** Ein Zug auf dem kürzesten Weg zur Lösung oder null in einer Sackgasse */
export function bestMove(puzzle, map, places) {
  const now = map.left(places);
  return now < 1 ? null : moves(puzzle, places).find((m) => map.left(m.places) === now - 1);
}

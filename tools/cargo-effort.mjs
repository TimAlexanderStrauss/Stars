// Wie schwer ist ein „Frachtraum“-Rätsel? Die Zahl der Züge allein sagt wenig: Manche
// kurze Lösung ist gut versteckt, manche lange ergibt sich von selbst.
//
// Darum sucht hier ein gedachter Spieler die Lösung. Er probiert zuerst, was nach
// Fortschritt aussieht, irrt sich dabei auch mal und merkt sich, was er schon kennt.
// Gezählt wird, wie viele Stellungen er durchdenkt, bis er am Ziel ist.

import { isSolved, moves } from '../js/games/cargo.js';
import { makeRandom } from './generator.mjs';

const RUNS = 12; // so viele Versuche, daraus der Mittelwert
const STEP = 0.6; // so viel schlechter wirkt eine Stellung mit jedem Zug, der zu ihr führt
const DOUBT = 2.5; // so weit liegt der erste Eindruck höchstens daneben

/** Was auf den ersten Blick noch fehlt: Felder über der Linie und Löcher, die verdeckt sind. */
function missing({ w, goal, boxes }, places) {
  const roof = new Array(w).fill(0);
  const filled = new Array(w).fill(0);
  let above = 0;
  places.forEach((p, i) => {
    const y = Math.floor(p / w);
    const { w: bw, h } = boxes[i];
    above += bw * Math.max(0, y + h - goal);
    for (let x = p % w; x < (p % w) + bw; x++) {
      roof[x] = Math.max(roof[x], Math.min(goal, y + h));
      filled[x] += Math.max(0, Math.min(goal, y + h) - y);
    }
  });
  return above + roof.reduce((sum, top, x) => sum + top - filled[x], 0);
}

/** Zweierlogarithmus der durchdachten Stellungen: eins mehr heißt doppelt so viel Arbeit. */
export function effort(puzzle) {
  const { boxes, start } = puzzle;
  const kinds = boxes.map((b) => (b.w * 8 + b.h) * 64);
  // Gleiche Kisten sind austauschbar.
  const keyOf = (places) => String.fromCharCode(...places.map((p, i) => kinds[i] + p).sort((a, b) => a - b));
  const known = new Map();
  const after = (key, places) => {
    if (!known.has(key)) {
      known.set(key, moves(puzzle, places).map((m) => ({
        key: keyOf(m.places), places: m.places, look: missing(puzzle, m.places), done: isSolved(puzzle, m.places),
      })));
    }
    return known.get(key);
  };
  let sum = 0;
  for (let run = 0; run < RUNS; run++) {
    const rnd = makeRandom(run * 7919 + 1);
    const first = keyOf(start);
    const seen = new Set([first]);
    const open = new Heap();
    open.push({ rank: 0, key: first, places: start, depth: 0 });
    let count = 0;
    for (let done = false; !done; ) {
      const now = open.pop();
      count++;
      for (const next of after(now.key, now.places)) {
        if (next.done) {
          done = true;
          break;
        }
        if (seen.has(next.key)) continue;
        seen.add(next.key);
        const depth = now.depth + 1;
        open.push({ rank: next.look + STEP * depth + DOUBT * rnd(), key: next.key, places: next.places, depth });
      }
    }
    sum += Math.log2(count);
  }
  return sum / RUNS;
}

/** Gibt immer den Eintrag mit dem kleinsten rank zurück. */
class Heap {
  list = [];
  push(item) {
    const { list } = this;
    let i = list.push(item) - 1;
    for (let up; i && list[(up = (i - 1) >> 1)].rank > item.rank; i = up) list[i] = list[up];
    list[i] = item;
  }
  pop() {
    const { list } = this;
    const [least] = list;
    const item = list.pop();
    if (!list.length) return least;
    let i = 0;
    for (let k; (k = 2 * i + 1) < list.length; i = k) {
      if (list[k + 1]?.rank < list[k].rank) k++;
      if (list[k].rank >= item.rank) break;
      list[i] = list[k];
    }
    list[i] = item;
    return least;
  }
}

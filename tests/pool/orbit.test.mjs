import test from 'node:test';
import assert from 'node:assert/strict';
import * as orbit from '../../js/games/orbit.js';
import pool from '../../js/games/orbit-pool.js';
import { levelFits } from '../../tools/orbit-maker.mjs';
import { checkGame } from './games.mjs';

checkGame({
  name: 'Umlaufbahn',
  pool,
  codeLength: (level) => orbit.codeLength(orbit.SIZES[level]),
  sizes: orbit.SIZES,
  decode: orbit.decode,
  encode: orbit.encode,
  transform: orbit.transform,
  turns: 8,
  model: orbit.orbitModel,
  start: orbit.startState,
  answer: (p) => p.loop.map((x) => (x ? orbit.PATH : orbit.NONE)),
  isSolved: orbit.isSolved,
  levelFits,
  exact: 60,
});

/**
 * Zählt alle geschlossenen Bahnen durch jedes freie Feld, unabhängig vom logischen Löser.
 * Feld für Feld wird nur gemerkt, wo die Bahn die Grenze zum Rest schneidet und welche
 * Enden zusammengehören: 1 öffnet, 2 schließt ein Paar, je zwei Bits pro Stelle.
 */
function countLoops({ n, rocks, ...rest }) {
  const puzzle = { n, rocks, ...rest };
  const start = orbit.startState(puzzle);
  const free = (a, b) => start[orbit.edgeBetween(n, a, b)] !== orbit.NONE;
  const last = rocks.lastIndexOf(0);
  let states = new Map([[0, 1]]);
  let found = 0;
  const get = (s, k) => (s >> (2 * k)) & 3;
  const put = (s, k, v) => (s & ~(3 << (2 * k))) | (v << (2 * k));
  const partner = (s, k) => {
    const step = get(s, k) === 1 ? 1 : -1;
    for (let depth = 0, i = k; ; i += step) {
      const v = get(s, i);
      if (v) depth += v === 1 ? 1 : -1;
      if (!depth) return i;
    }
  };
  for (let i = 0; i < n * n; i++) {
    const c = i % n;
    const next = new Map();
    const add = (s, many) => next.set(s, (next.get(s) || 0) + many);
    const right = c < n - 1 && free(i, i + 1);
    const down = i < n * (n - 1) && free(i, i + n);
    for (const [key, many] of states) {
      // Vor jeder Zeile rückt die Grenze um eine Stelle weiter.
      const s = c ? key : key << 2;
      const [left, up] = [get(s, c), get(s, c + 1)];
      const bare = put(put(s, c, 0), c + 1, 0);
      if (rocks[i]) {
        if (!left && !up) add(s, many);
      } else if (!left && !up) {
        if (right && down) add(put(put(bare, c, 1), c + 1, 2), many);
      } else if (!left || !up) {
        if (down) add(put(bare, c, left || up), many);
        if (right) add(put(bare, c + 1, left || up), many);
      } else if (left === 1 && up === 2) {
        if (i === last && !bare) found += many;
      } else if (left === 2 && up === 1) {
        add(bare, many);
      } else {
        add(put(bare, partner(s, left === 1 ? c + 1 : c), left), many);
      }
    }
    states = next;
  }
  return found;
}

test('Umlaufbahn: Zählen aller Bahnen ergibt bei jedem Rätsel genau eine', () => {
  // Das Zählverfahren selbst: bekannte Anzahl der Rundwege auf leeren Gittern
  for (const [n, many] of [[4, 6], [6, 1072], [8, 4638576]]) {
    const { ends } = orbit.gridOf(n);
    assert.equal(countLoops({ n, rocks: new Array(n * n).fill(0), walls: ends.map(() => 0) }), many);
  }
  for (const [level, n] of Object.entries(orbit.SIZES)) {
    for (const code of pool[level].match(new RegExp(`.{${orbit.codeLength(n)}}`, 'g'))) {
      assert.equal(countLoops(orbit.decode(code, n)), 1, `${level} ${code}`);
    }
  }
});

test('Umlaufbahn: Abzweigung und zu früh geschlossene Bahn fallen auf', () => {
  const puzzle = orbit.decode(pool.leicht.slice(0, orbit.codeLength(6)), 6);
  const state = new Array(60).fill(orbit.OPEN);
  const edge = (a, b) => orbit.edgeBetween(6, a, b);
  for (const [a, b] of [[0, 1], [1, 7], [7, 6], [6, 0]]) state[edge(a, b)] = orbit.PATH;
  assert.equal(orbit.conflicts(puzzle, state).edges.size, 4);
  state[edge(6, 0)] = orbit.OPEN;
  assert.equal(orbit.conflicts(puzzle, state).edges.size, 0);
  state[edge(1, 2)] = orbit.PATH;
  assert.deepEqual([...orbit.conflicts(puzzle, state).cells], [1]);
});

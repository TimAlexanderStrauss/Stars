import test from 'node:test';
import assert from 'node:assert/strict';
import * as daynight from '../../js/games/daynight.js';
import pool from '../../js/games/daynight-pool.js';
import { levelFits } from '../../tools/daynight-maker.mjs';
import { checkGame } from './games.mjs';

checkGame({
  name: 'Tag & Nacht',
  pool,
  codeLength: (level) => daynight.SIZES[level] ** 2,
  sizes: daynight.SIZES,
  decode: daynight.decode,
  encode: daynight.encode,
  transform: daynight.transform,
  turns: 16,
  model: daynight.dayNightModel,
  start: daynight.startState,
  answer: (p) => p.solution,
  isSolved: daynight.isSolved,
  levelFits,
  exact: 12,
});

/** Zählt Lösungen Feld für Feld. Verworfen wird nur, was nach den Regeln sicher falsch ist. */
function countSolutions(puzzle) {
  const state = daynight.startState(puzzle);
  let found = 0;
  const walk = (i) => {
    if (found > 1) return;
    if (i === state.length) {
      if (daynight.isSolved(puzzle, state)) found++;
      return;
    }
    if (puzzle.given[i]) {
      walk(i + 1);
      return;
    }
    for (const color of [daynight.DAY, daynight.NIGHT]) {
      state[i] = color;
      if (!daynight.review(puzzle, state).errors.size) walk(i + 1);
    }
    state[i] = daynight.OPEN;
  };
  walk(0);
  return found;
}

test('Tag & Nacht: Ausprobieren findet ebenfalls nur eine Lösung', () => {
  for (let k = 0; k < 12; k++) assert.equal(countSolutions(daynight.decode(pool.leicht.slice(k * 36, (k + 1) * 36), 6)), 1);
});

test('Tag & Nacht: zwei Zahlen, zu große und eingeschlossene Flächen fallen auf', () => {
  const puzzle = { n: 3, clues: [2, 0, 1, 0, 0, 0, 0, 0, daynight.SECRET], given: new Array(9).fill(0) };
  const wrong = (s) => daynight.review(puzzle, [...s].map(Number)).errors.size;
  assert.equal(wrong('000000000'), 0);
  assert.equal(wrong('111000000'), 3, 'zwei Zahlen verbunden');
  assert.equal(wrong('100110000'), 3, 'zu groß');
  assert.equal(wrong('120200000'), 1, 'eingeschlossen');
  assert.equal(wrong('121100000'), 0);
});

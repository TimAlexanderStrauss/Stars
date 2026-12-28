import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELLS, CROSS, EMPTY, LEVELS, STAR, buildGroups, conflicts, decode, encode, solve, transform,
} from '../js/engine.js';
import { CODE_LENGTH, POOLS } from '../js/puzzles.js';
import { makeHint } from '../js/hints.js';
import { library } from '../js/games/star-play.js';
import { FIRST_DAY, dailyLevel, fromKey, toKey, weekOf } from '../js/library.js';

const { daily, numbered, total: totalNumbers } = library;

const codes = (level) => POOLS[level].match(new RegExp(`.{${CODE_LENGTH}}`, 'g'));

test('Drehen und Spiegeln erhält die Eindeutigkeit', () => {
  const regions = decode(codes('mittel')[0]);
  const all = new Set();
  for (let t = 0; t < 8; t++) {
    const turned = transform(regions, t);
    all.add(encode(turned));
    assert.equal(solve(turned, 2).length, 1);
  }
  assert.equal(all.size, 8);
});

test('Tipp findet falsche Sterne und falsche X zuerst', () => {
  const regions = numbered('leicht', 1);
  const groups = buildGroups(regions);
  const solution = solve(regions, 1)[0];
  const val = new Array(CELLS).fill(EMPTY);
  val[solution[3]] = CROSS;
  assert.deepEqual(makeHint(val, solution, groups, false).changes, [[solution[3], EMPTY]]);
});

test('Regelverstöße: Berührung über Eck und dritter Stern', () => {
  const groups = buildGroups(numbered('leicht', 1));
  const val = new Array(CELLS).fill(EMPTY);
  val[0] = val[10] = STAR;
  assert.deepEqual([...conflicts(val, groups)].sort((a, b) => a - b), [0, 10]);
  val.fill(EMPTY);
  val[0] = val[2] = val[4] = STAR;
  assert.ok(conflicts(val, groups).size >= 3);
});

test('Tagesrätsel: gültig, wechselnd und nach Wochentag gestuft', () => {
  const week = weekOf(new Date(2026, 11, 28));
  assert.equal(toKey(week[0]), '2026-12-28');
  assert.deepEqual(week.map(dailyLevel), ['leicht', 'leicht', 'mittel', 'mittel', 'schwer', 'schwer', 'experte']);
  const seen = new Set();
  for (let d = 0; d < 3650; d++) {
    const date = new Date(FIRST_DAY.getFullYear(), 0, 1 + d);
    seen.add(encode(daily(date)));
  }
  assert.equal(seen.size, 3650);
  assert.equal(fromKey('2026-02-30'), null);
  assert.equal(fromKey('quatsch'), null);
});

test('hohe Nummern sind gültig', () => {
  for (const level of LEVELS) assert.equal(solve(numbered(level, totalNumbers(level)), 2).length, 1);
});

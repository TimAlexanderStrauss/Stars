// Prüft den ganzen Vorrat einer Stufe. Eine Datei je Stufe, damit sie parallel laufen.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELLS, EMPTY, LEVELS, STAR, buildGroups, decode, encode, grade, isSolved, levelOf, solve,
} from '../../js/engine.js';
import { CODE_LENGTH, POOLS } from '../../js/puzzles.js';
import { makeHint } from '../../js/hints.js';
import { library } from '../../js/games/star-play.js';

export function checkPool(level) {
  test(`${level}: genau eine Lösung, logisch lösbar, richtige Stufe`, () => {
    const codes = POOLS[level].match(new RegExp(`.{${CODE_LENGTH}}`, 'g'));
    assert.equal(codes.length * CODE_LENGTH, POOLS[level].length);
    assert.equal(new Set(codes).size, codes.length);
    for (const code of codes) {
      const regions = decode(code);
      assert.equal(Math.max(...regions), 8);
      assert.equal(encode(regions), code);
      const solutions = solve(regions, 2);
      assert.equal(solutions.length, 1);
      const g = grade(regions);
      assert.equal(levelOf(g), LEVELS.indexOf(level));
      const stars = g.val.flatMap((v, i) => (v === STAR ? [i] : []));
      assert.deepEqual(stars, [...solutions[0]].sort((a, b) => a - b));
    }
  });

  test(`${level}: Tipps führen fehlerfrei zur Lösung`, () => {
    for (let n = 1; n <= 60; n++) {
      const regions = library.numbered(level, n);
      const groups = buildGroups(regions);
      const solution = solve(regions, 1)[0];
      const isStar = new Set(solution);
      const val = new Array(CELLS).fill(EMPTY);
      for (let k = 0; !isSolved(val, groups); k++) {
        assert.ok(k < 200);
        const hint = makeHint(val, solution, groups, false);
        assert.ok(hint, 'kein Tipp gefunden');
        assert.doesNotMatch(hint.text, /undefined|NaN/);
        assert.ok(hint.changes.length > 0);
        for (const [i, v] of hint.changes) {
          assert.equal(v === STAR, isStar.has(i));
          val[i] = v;
        }
      }
    }
  });
}

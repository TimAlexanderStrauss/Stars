// Prüft die Vorräte von Umlaufbahn und Tag & Nacht: Der logische Löser beweist mit
// jedem Schritt, dass es nur eine Lösung gibt, und sie muss die gespeicherte sein.

import test from 'node:test';
import assert from 'node:assert/strict';
import { solveLogically } from '../../js/logic.js';

const LEVELS = ['leicht', 'mittel', 'schwer', 'experte'];

export function checkGame({ name, pool, codeLength, sizes, decode, encode, transform, turns, model, start, answer, isSolved, levelFits, exact }) {
  for (const level of LEVELS) {
    test(`${name}, ${level}: genau eine Lösung, ohne Raten`, () => {
      const codes = pool[level].match(new RegExp(`.{${codeLength(level)}}`, 'g'));
      assert.equal(codes.length * codeLength(level), pool[level].length);
      assert.equal(new Set(codes).size, codes.length);
      codes.forEach((code, k) => {
        const puzzle = decode(code, sizes[level]);
        assert.equal(encode(puzzle), code);
        const quick = k >= exact;
        const g = solveLogically(model(puzzle), start(puzzle), 40, Infinity, quick);
        assert.ok(g.solved);
        assert.deepEqual([...g.state], answer(puzzle));
        assert.ok(isSolved(puzzle, [...g.state]));
        if (!quick) assert.ok(levelFits(level, g), `${level} ${k}: Ketten ${g.chains}`);
      });
      // Gedreht und gespiegelt bleibt es dasselbe Rätsel.
      const puzzle = decode(codes[0], sizes[level]);
      const seen = new Set();
      for (let t = 0; t < turns; t++) {
        const turned = transform(puzzle, t);
        seen.add(encode(turned));
        const g = solveLogically(model(turned), start(turned), 40, Infinity, true);
        assert.deepEqual([...g.state], answer(turned));
      }
      assert.equal(seen.size, turns);
    });
  }
}

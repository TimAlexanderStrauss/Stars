import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL, BLANK, OPEN, SIZES, decode, isSolved, runs, solve, squeeze } from '../../js/games/picture.js';
import pool from '../../js/games/picture-pool.js';
import { EFFORT, effort, fits } from '../../tools/picture-effort.mjs';
import { makeRandom } from '../../tools/generator.mjs';

test('Fernrohr: jedes Bild geht Reihe für Reihe auf', () => {
  for (const [level, list] of Object.entries(pool)) {
    assert.equal(new Set(list).size, list.length);
    for (const entry of list) {
      for (const mirror of [false, true]) {
        const puzzle = decode(entry, SIZES[level], mirror);
        assert.equal(puzzle.solution.length, SIZES[level] ** 2, puzzle.title);
        assert.ok(puzzle.title.length > 1);
        const state = solve(puzzle);
        assert.deepEqual(state, puzzle.solution, puzzle.title);
        assert.ok(isSolved(puzzle, state));
        // Jedes gefüllte Feld hat am Ende eine Farbe.
        assert.ok(puzzle.solution.every((s, i) => s !== FULL || /^#[0-9a-f]{6}$/.test(puzzle.colors[i])), puzzle.title);
      }
    }
  }
});

test('Fernrohr: Die Stufen überschneiden sich im Aufwand nicht', () => {
  const bands = Object.values(EFFORT);
  for (let k = 1; k < bands.length; k++) assert.equal(bands[k][0], bands[k - 1][1]);
  for (const [level, list] of Object.entries(pool)) {
    for (const entry of list) assert.ok(fits(level, decode(entry, SIZES[level])), `${level} ${entry.split('|')[0]}`);
    // Gespiegelt, wie es im zweiten Jahr der Tagesrätsel vorkommt, ist ein Bild gleich schwer.
    const [first] = list;
    assert.ok(Math.abs(effort(decode(first, SIZES[level], true)) - effort(decode(first, SIZES[level]))) < 1e-9);
  }
  // Ob die Diagonale so oder so liegt, bleibt offen. Das geht nicht ohne Raten auf.
  assert.equal(effort({ n: 2, clues: [[1], [1], [1], [1]] }), Infinity);
});

test('Fernrohr: Reihenlogik stimmt mit vollständigem Ausprobieren überein', () => {
  const rnd = makeRandom(4);
  for (let t = 0; t < 3000; t++) {
    const n = 3 + Math.floor(rnd() * 7);
    const secret = Array.from({ length: n }, () => (rnd() < 0.55 ? FULL : BLANK));
    const clue = runs(secret);
    const line = secret.map((v) => (rnd() < 0.35 ? v : OPEN));
    if (rnd() < 0.2) line[Math.floor(rnd() * n)] = rnd() < 0.5 ? FULL : BLANK;
    const fits = [];
    for (let bits = 0; bits < 1 << n; bits++) {
      const x = Array.from({ length: n }, (_, i) => ((bits >> i) & 1 ? FULL : BLANK));
      if (line.every((v, i) => !v || v === x[i]) && String(runs(x)) === String(clue)) fits.push(x);
    }
    const want = fits.length ? line.map((_, i) => (fits.every((x) => x[i] === fits[0][i]) ? fits[0][i] : OPEN)) : null;
    assert.deepEqual(squeeze(clue, line), want);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { bestMove, decode, encode, isLegal, isSolved, mirror, moves, settle, shift, survey } from '../../js/games/cargo.js';
import pool from '../../js/games/cargo-pool.js';
import { effort } from '../../tools/cargo-effort.mjs';
import { LEVELS, levelFits } from '../../tools/cargo-maker.mjs';

/**
 * Kürzeste Lösung, unabhängig von cargo.js berechnet: ein Raster aus Feldern, in dem
 * jede Kiste Feld für Feld rutscht und fällt. So steht es in der Anleitung.
 */
function shortest({ w, goal, boxes, start }) {
  const grid = (at) => {
    const cells = new Map();
    at.forEach(([x, y], i) => {
      for (let a = 0; a < boxes[i].w; a++) for (let b = 0; b < boxes[i].h; b++) cells.set(`${x + a},${y + b}`, i);
    });
    return cells;
  };
  const free = (at, i, dx, dy) => {
    const cells = grid(at);
    const [x, y] = [at[i][0] + dx, at[i][1] + dy];
    if (x < 0 || y < 0 || x + boxes[i].w > w) return false;
    for (let a = 0; a < boxes[i].w; a++) {
      for (let b = 0; b < boxes[i].h; b++) if ((cells.get(`${x + a},${y + b}`) ?? i) !== i) return false;
    }
    return true;
  };
  const fall = (at) => {
    const fell = new Set();
    for (let go = true; go; ) {
      go = false;
      at.forEach((_, i) => {
        while (free(at, i, 0, -1)) {
          at[i] = [at[i][0], at[i][1] - 1];
          fell.add(i);
          go = true;
        }
      });
    }
    return fell;
  };
  const first = start.map((p) => [p % w, Math.floor(p / w)]);
  const seen = new Set([String(first)]);
  let front = [first];
  for (let n = 0; front.length; n++) {
    const next = [];
    for (const state of front) {
      if (state.every(([, y], i) => y + boxes[i].h <= goal)) return n;
      state.forEach((_, i) => {
        for (const dir of [-1, 1]) {
          const at = state.slice();
          while (free(at, i, dir, 0)) {
            at[i] = [at[i][0] + dir, at[i][1]];
            const fell = fall(at);
            if (!seen.has(String(at))) {
              seen.add(String(at));
              next.push(at.slice());
            }
            fell.delete(i);
            if (fell.size) break;
          }
        }
      });
    }
    front = next;
  }
  return -1;
}

for (const [level, list] of Object.entries(pool)) {
  test(`Frachtraum, ${level}: lösbar, und die angegebene Zugzahl ist die kleinste`, () => {
    const codes = list.split(' ');
    assert.equal(new Set(codes).size, codes.length);
    codes.forEach((code, k) => {
      const puzzle = decode(code);
      assert.equal(encode(puzzle), code);
      const { w, goal, boxes, start, end, best } = puzzle;
      assert.ok(isLegal(puzzle, start) && isLegal(puzzle, end), code);
      assert.ok(!isSolved(puzzle, start) && isSolved(puzzle, end), code);
      // Die Ladung füllt den Laderaum genau aus.
      assert.equal(boxes.reduce((sum, b) => sum + b.w * b.h, 0), w * goal);
      const map = survey(puzzle);
      assert.ok(levelFits(level, puzzle, map), code);
      let at = start;
      for (let n = best; n > 0; n--) {
        at = bestMove(puzzle, map, at).places;
        assert.ok(isLegal(puzzle, at));
        assert.equal(map.left(at), n - 1);
      }
      assert.ok(isSolved(puzzle, at));
      if (k % 25 === 0) {
        assert.equal(shortest(puzzle), best, code);
        const other = mirror(puzzle);
        assert.ok(isLegal(other, other.start) && isLegal(other, other.end));
        assert.equal(survey(other).left(other.start), best);
        assert.deepEqual(mirror(other), puzzle);
      }
    });
  });
}

test('Frachtraum: Die Stufen überschneiden sich im Aufwand nicht', () => {
  const list = Object.values(LEVELS);
  for (let k = 1; k < list.length; k++) assert.equal(list[k].effort[0], list[k - 1].effort[1]);
  // Ein einziger naheliegender Zug: Mehr als die Ausgangsstellung muss man nicht durchdenken.
  const easy = { w: 2, goal: 1, boxes: [{ w: 1, h: 1 }, { w: 1, h: 1 }], start: [0, 2] };
  assert.equal(effort(easy), 0);
});

test('Frachtraum: Schieben, Fallen und das Ende eines Zugs', () => {
  const make = (w, boxes, start) => ({ w, goal: 2, rows: 9, boxes: boxes.map(([bw, bh]) => ({ w: bw, h: bh })), start });
  // Die obere Kiste rutscht über die Kante, fällt und darf unten weiter.
  const step = make(4, [[2, 2], [1, 1]], [0, 9]);
  const over = shift(step, step.start, 1, 1);
  assert.deepEqual(over, { places: [0, 2], fell: [1], over: false });
  assert.deepEqual(moves(step, step.start).filter((m) => m.i === 1 && m.dir === 1).map((m) => m.places[1]), [2, 3]);
  // Fällt eine andere Kiste, ist der Zug zu Ende.
  const pull = make(4, [[1, 1], [1, 1]], [0, 4]);
  assert.deepEqual(shift(pull, pull.start, 0, 1), { places: [1, 0], fell: [1], over: true });
  assert.equal(moves(pull, pull.start).filter((m) => m.i === 0).length, 1);
  // Wände und Nachbarn halten auf, nichts wird mitgeschoben.
  const wall = make(3, [[1, 2], [2, 1]], [0, 1]);
  for (const [i, dir] of [[0, -1], [0, 1], [1, -1], [1, 1]]) assert.equal(shift(wall, wall.start, i, dir), null);
  // Alles fällt so weit, bis es aufliegt, auch übereinander.
  const high = make(3, [[2, 1], [1, 1], [3, 1]], [6, 13, 18]);
  assert.deepEqual(settle(high, high.start), [0, 4, 6]);
  assert.equal(isLegal(high, high.start), false);
  assert.equal(isLegal(wall, [0, 0]), false);
  assert.equal(isLegal(wall, [0, 2]), false);
  assert.equal(isLegal(wall, [-1, 1]), false);
});

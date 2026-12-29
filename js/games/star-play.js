// „Sterne“ auf dem Bildschirm: Eingabe, Tipps und Zeichnung des Sternspiels.

import {
  CELLS, EMPTY, STAR, CROSS, STARS, N, buildGroups, conflicts, decode, directCrosses, isSolved, solve, transform,
} from '../engine.js';
import { Board } from '../board.js';
import { makeHint } from '../hints.js';
import { makeLibrary } from '../library.js';
import { CODE_LENGTH, POOLS } from '../puzzles.js';
import { settings } from '../store.js';
import { icon } from '../text.js';

export const library = makeLibrary({
  size: (level) => POOLS[level].length / CODE_LENGTH,
  reserve: () => 200,
  turns: 8,
  pick: (level, index, turn) =>
    transform(decode(POOLS[level].slice(index * CODE_LENGTH, (index + 1) * CODE_LENGTH)), turn),
});

const VAL_CHARS = { [EMPTY]: '.', [STAR]: '*', [CROSS]: 'x' };
const CHAR_VALS = { '.': EMPTY, '*': STAR, x: CROSS };

export class StarPlay {
  feels = { '*': 'star', x: 'cross', '.': 'erase', 0: 'erase', 1: 'mark', 2: 'mark' };
  cellOf = (at) => at % CELLS;
  tools = [
    { id: 'set', html: `${icon('cross')}${icon('star')}<span>Setzen</span>` },
    { id: 'mark1', html: '<i class="swatch one"></i><span>Violett</span>' },
    { id: 'mark2', html: '<i class="swatch two"></i><span>Türkis</span>' },
  ];

  constructor(regions, host) {
    this.regions = regions;
    this.host = host;
    this.groups = buildGroups(regions);
    this.record = solve(regions, 1)[0];
    this.clear();
  }

  mount(root) {
    this.board = new Board(root, this.regions, {
      down: (cell, { right }) => this.down(cell, right),
      enter: (cell) => this.enter(cell),
      up: (cell, { moved }) => this.up(cell, moved),
      key: (e, cell) => this.key(e, cell),
    });
  }

  pack() {
    return this.val.map((v) => VAL_CHARS[v]).join('') + this.marks.join('');
  }
  load(s) {
    this.val = [...s.slice(0, CELLS)].map((ch) => CHAR_VALS[ch]);
    this.marks = [...s.slice(CELLS)].map(Number);
  }
  clear() {
    this.val = new Array(CELLS).fill(EMPTY);
    this.marks = new Array(CELLS).fill(0);
  }
  finish() {
    this.clear();
    for (const i of this.record) this.val[i] = STAR;
  }

  get touched() {
    return this.val.some((v) => v !== EMPTY) || this.marks.some((m) => m);
  }
  get solved() {
    return isSolved(this.val, this.groups);
  }
  get nearly() {
    return this.val.filter((v) => v === STAR).length === N * STARS
      ? 'Alle 18 Sterne liegen, aber irgendwo stimmt etwas noch nicht.'
      : '';
  }

  autoCrosses() {
    return new Set(settings.autoCross ? directCrosses(this.val, this.groups) : []);
  }

  down(cell, right) {
    if (this.host.done) return;
    this.host.begin();
    if (this.host.tool !== 'set') {
      const color = this.host.tool === 'mark1' ? 1 : 2;
      this.brush = { marks: this.marks[cell] === color ? 0 : color, only: this.marks[cell] === color ? color : null };
      this.paint(cell);
    } else if (right) {
      this.val[cell] = this.val[cell] === STAR ? EMPTY : STAR;
      this.brush = null;
    } else if (this.val[cell] === EMPTY && !this.autoCrosses().has(cell)) {
      this.val[cell] = CROSS;
      this.brush = { val: CROSS };
    } else {
      // Ob Tippen oder Wischen gemeint ist, zeigt sich erst beim Loslassen.
      this.brush = { val: this.val[cell] === CROSS ? EMPTY : null, start: cell };
    }
    this.host.draw();
  }

  paint(cell) {
    const b = this.brush;
    if (!b) return;
    if (b.marks !== undefined) {
      if (b.only === null || this.marks[cell] === b.only) this.marks[cell] = b.marks;
    } else if (b.val === CROSS && this.val[cell] === EMPTY) {
      this.val[cell] = CROSS;
    } else if (b.val === EMPTY && this.val[cell] === CROSS) {
      this.val[cell] = EMPTY;
    }
  }

  enter(cell) {
    if (this.host.done || !this.brush) return;
    if (this.brush.start !== undefined) {
      this.paint(this.brush.start);
      this.brush.start = undefined;
    }
    this.paint(cell);
    this.host.draw();
  }

  up(cell, moved) {
    if (this.host.done) return;
    if (!moved && this.brush?.start !== undefined) this.cycle(cell);
    this.brush = null;
    this.host.commit();
    this.host.draw();
  }

  cycle(cell) {
    const crossed = this.val[cell] === CROSS || this.autoCrosses().has(cell);
    this.val[cell] = this.val[cell] === STAR ? EMPTY : crossed ? STAR : CROSS;
  }

  key(e, cell) {
    if (this.host.done || e.ctrlKey || e.metaKey || e.altKey) return;
    const set = (v) => () => (this.val[cell] = this.val[cell] === v ? EMPTY : v);
    const mark = (c) => () => (this.marks[cell] = this.marks[cell] === c ? 0 : c);
    const action = {
      ' ': () => this.cycle(cell),
      enter: () => this.cycle(cell),
      x: set(CROSS),
      s: set(STAR),
      1: mark(1),
      2: mark(2),
      backspace: () => (this.val[cell] = EMPTY),
      delete: () => (this.val[cell] = EMPTY),
    }[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    this.host.begin();
    action();
    this.host.commit();
    this.host.draw();
  }

  /** Alles, was der Lösung widerspricht */
  mistakes() {
    const star = new Set(this.record);
    return this.val.flatMap((v, i) => ((v === STAR && !star.has(i)) || (v === CROSS && star.has(i)) ? [i] : []));
  }
  erase(cell) {
    this.val[cell] = EMPTY;
  }

  hint() {
    const hint = makeHint(this.val, this.record, this.groups, settings.autoCross);
    return (
      hint && {
        ...hint,
        apply: () => {
          for (const [i, v] of hint.changes) this.val[i] = v;
        },
      }
    );
  }

  draw({ hint }) {
    const { done } = this.host;
    const auto = done ? new Set() : this.autoCrosses();
    const errors = done ? new Set() : conflicts(this.val, this.groups);
    const complete = new Map();
    this.groups.forEach((cells, g) => {
      const stars = cells.filter((i) => this.val[i] === STAR);
      if (!done && stars.length === STARS && !stars.some((i) => errors.has(i))) complete.set(g, cells);
    });
    this.board.update({
      shown: this.val.map((v, i) => (auto.has(i) ? CROSS : v)),
      auto,
      marks: done ? new Array(CELLS).fill(0) : this.marks,
      errors: settings.showErrors ? errors : new Set(),
      ready: [...complete].flatMap(([g, cells]) => (g >= 2 * N ? cells : [])),
      hint,
    });
    return { complete, faults: errors.size };
  }

  tune = [18, 0.09];

  celebrate(animate) {
    this.draw({ hint: null });
    this.board.showFigure(this.record, animate);
  }
}

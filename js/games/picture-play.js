// „Fernrohr“ auf dem Bildschirm.

import { GridBoard, U, squares } from '../grid.js';
import { makeLibrary } from '../library.js';
import { settings } from '../store.js';
import { escape, icon, place } from '../text.js';
import { BLANK, FULL, OPEN, SIZES, decode, isSolved, lineCells, nextStep, review } from './picture.js';
import pool from './picture-pool.js';

export const library = makeLibrary({
  size: (level) => pool[level].length,
  reserve: (level) => (level === 'experte' ? 52 : 104), // ein Jahr ohne Wiederholung, danach gespiegelt
  turns: 2,
  freeTurns: 1, // gespiegelt wäre im freien Spiel dasselbe Bild noch einmal
  pick: (level, index, turn) => decode(pool[level][index], SIZES[level], turn === 1),
});

const lineName = (n, k) => (k < n ? `Zeile ${k + 1}` : `Spalte ${k - n + 1}`);

export class PicturePlay {
  tools = [
    { id: 'both', html: `<i class="swatch full"></i>${icon('cross')}<span>Wechseln</span>` },
    { id: 'full', html: '<i class="swatch full"></i><span>Füllen</span>' },
    { id: 'blank', html: `${icon('cross')}<span>X</span>` },
  ];
  record = 1;
  feels = { [FULL]: 'fill', [BLANK]: 'cross', [OPEN]: 'erase' };
  cellOf = (at) => at;

  constructor(puzzle, host) {
    this.puzzle = puzzle;
    this.host = host;
    this.cursor = -1;
    this.clear();
  }

  mount(root) {
    const { n, clues } = this.puzzle;
    const longest = Math.max(...clues.map((c) => c.length));
    const gutter = longest * 0.62 + 0.3;
    this.board = new GridBoard(root, { n, gutter, label: `Spielfeld, ${n} mal ${n} Felder`, on: this });
    const numbers = clues.map((clue, k) => {
      const list = clue.length ? clue : [0];
      const texts = list.map((v, j) => {
        const back = (list.length - 1 - j) * 62 + 38;
        const [x, y] = k < n ? [-back, (k + 0.5) * U] : [(k - n + 0.5) * U, -back];
        return `<text x="${x}" y="${y}">${v}</text>`;
      });
      return `<g class="clue" data-line="${k}">${texts.join('')}</g>`;
    });
    this.board.under.innerHTML = `<g class="colors"></g><path class="cross-lines"/><path class="tints"/><path class="filled"/><path class="filled ghost"/><g class="grid-lines">${GridBoard.lines(n, 5)}</g>`;
    this.board.over.innerHTML = `<g class="clues">${numbers.join('')}</g><path class="marks-x"/><path class="marks-x faint"/>${GridBoard.frame(n)}`;
    this.clueNodes = [...this.board.over.querySelectorAll('.clue')];
  }

  pack() {
    return this.state.join('');
  }
  load(s) {
    this.state = [...s].map(Number);
  }
  clear() {
    this.state = new Array(this.puzzle.n ** 2).fill(OPEN);
  }
  finish() {
    this.state = this.puzzle.solution.slice();
  }
  get touched() {
    return this.state.some((s) => s !== OPEN);
  }
  get solved() {
    return isSolved(this.puzzle, this.state);
  }
  get nearly() {
    return this.state.includes(OPEN) ? '' : 'Alle Felder sind ausgefüllt, aber mindestens eine Reihe passt nicht zu ihren Zahlen.';
  }
  get winNote() {
    return `Das war: <b>${escape(this.puzzle.title)}</b>`;
  }

  /** Freie Felder in Reihen, deren Blöcke schon stimmen */
  spare() {
    const { n } = this.puzzle;
    const { complete } = review(this.puzzle, this.state);
    return [...new Set([...complete].flatMap((k) => lineCells(n, k)))].filter((i) => this.state[i] === OPEN);
  }

  // --- Eingabe ---

  down(cell, { right }) {
    if (this.host.done) return;
    this.host.begin();
    const { tool } = this.host;
    const now = this.state[cell];
    this.cursor = cell;
    this.stroke = { start: cell, axis: null };
    if (right || tool === 'blank') this.stroke.value = now === BLANK ? OPEN : BLANK;
    else if (tool === 'full') this.stroke.value = now === FULL ? OPEN : FULL;
    else {
      // Tippen: gefüllt, X, leer. Wischen zieht weiter, was am Anfang steht.
      this.stroke.value = now || FULL;
      this.stroke.next = (now + 1) % 3;
      if (now) return;
    }
    this.stroke.only = now;
    this.state[cell] = this.stroke.value;
    this.host.draw();
  }

  /** Ein Strich bleibt in seiner Zeile oder Spalte, das hilft bei kleinen Feldern. */
  enter(cell) {
    const s = this.stroke;
    if (this.host.done || !s) return;
    const { n } = this.puzzle;
    const [r, c] = [Math.floor(cell / n), cell % n];
    const [r0, c0] = [Math.floor(s.start / n), s.start % n];
    s.axis ??= Math.abs(c - c0) >= Math.abs(r - r0) ? 'row' : 'col';
    const from = this.cursor;
    this.cursor = s.axis === 'row' ? r0 * n + c : r * n + c0;
    const step = Math.sign(this.cursor - from) * (s.axis === 'row' ? 1 : n);
    for (let i = from; step && i !== this.cursor + step; i += step) this.paint(i);
    this.host.draw();
  }

  /** Wischen überschreibt nur Felder, die denselben Stand hatten wie das erste. */
  paint(i) {
    const s = this.stroke;
    if (s.next !== undefined ? this.state[i] === OPEN : this.state[i] === s.only) this.state[i] = s.value;
  }

  up(cell, { moved }) {
    const s = this.stroke;
    this.stroke = null;
    this.cursor = -1;
    if (this.host.done || !s) return;
    if (!moved && s.next !== undefined) this.state[cell] = s.next;
    this.host.commit();
    this.host.draw();
  }

  key(e, cell) {
    if (this.host.done || e.ctrlKey || e.metaKey || e.altKey) return;
    const now = this.state[cell];
    const value = {
      ' ': (now + 1) % 3,
      enter: (now + 1) % 3,
      f: now === FULL ? OPEN : FULL,
      x: now === BLANK ? OPEN : BLANK,
      backspace: OPEN,
      delete: OPEN,
    }[e.key.toLowerCase()];
    if (value === undefined) return;
    e.preventDefault();
    this.host.begin();
    this.state[cell] = value;
    this.host.commit();
    this.host.draw();
  }

  // --- Tipp ---

  mistakes() {
    return this.state.flatMap((s, i) => (s && s !== this.puzzle.solution[i] ? [i] : []));
  }
  erase(cell) {
    this.state[cell] = OPEN;
  }

  hint() {
    const { n, clues } = this.puzzle;
    const [wrong] = this.mistakes();
    if (wrong !== undefined) {
      return {
        text: `Das Feld in ${place(n, wrong)} ist ${this.state[wrong] === FULL ? 'nicht gefüllt' : 'kein X, sondern gefüllt'}.`,
        wrong: true,
        action: 'Feld leeren',
        targets: [wrong],
        apply: () => this.erase(wrong),
      };
    }
    const state = this.state.slice();
    if (settings.autoCross) for (const i of this.spare()) state[i] = BLANK;
    const step = nextStep(this.puzzle, state);
    if (!step) return null;
    const { line, done, full, blank } = step;
    const name = lineName(n, line);
    const clue = clues[line].join(', ') || '0';
    let text;
    if (!clues[line].length) text = `${name} hat keinen Block. Dort kommt überall ein X hin.`;
    else if (done) text = `In ${name} liegen schon alle Blöcke (${clue}). Der Rest bekommt ein X.`;
    else {
      const what = full.length && blank.length ? 'diese Felder sind immer gleich' : full.length ? 'diese Felder sind immer gefüllt' : 'diese Felder bleiben immer leer';
      text = `${name} (${clue}): Egal, wie du ${clues[line].length > 1 ? 'die Blöcke' : 'den Block'} noch schiebst, ${what}.`;
    }
    return {
      text,
      action: 'Eintragen',
      line,
      area: lineCells(n, line),
      targets: [],
      full,
      blank,
      apply: () => {
        for (const i of full) this.state[i] = FULL;
        for (const i of blank) this.state[i] = BLANK;
      },
    };
  }

  // --- Anzeige ---

  draw({ hint }) {
    const { n, clues } = this.puzzle;
    const { under, over } = this.board;
    const { done } = this.host;
    const { complete, broken } = review(this.puzzle, this.state);
    const of = (value) => this.state.flatMap((s, i) => (s === value ? [i] : []));
    const put = (root, name, d) => root.querySelector(name).setAttribute('d', d);
    put(under, '.filled', squares(of(FULL), n));
    put(under, '.filled.ghost', squares(hint?.full || [], n));
    put(under, '.tints', squares(hint?.area || [], n));
    const lines = this.cursor < 0 ? [] : [Math.floor(this.cursor / n), n + (this.cursor % n)];
    put(under, '.cross-lines', squares([...new Set(lines.flatMap((k) => lineCells(n, k)))], n));
    const cross = (cells) =>
      cells.map((i) => `M${(i % n) * U + 30} ${Math.floor(i / n) * U + 30}l40 40m0-40l-40 40`).join('');
    put(over, '.marks-x', done ? '' : cross(of(BLANK)));
    put(over, '.marks-x.faint', cross([...(settings.autoCross && !done ? this.spare() : []), ...(hint?.blank || [])]));
    this.clueNodes.forEach((node, k) => {
      node.classList.toggle('ready', complete.has(k) && !done);
      node.classList.toggle('error', settings.showErrors && !done && broken.has(k));
      node.classList.toggle('active', lines.includes(k) || hint?.line === k);
    });
    this.state.forEach((s, i) => {
      const [r, c] = [Math.floor(i / n), i % n];
      const target = hint?.targets.includes(i);
      this.board.setCell(
        i,
        `cell${target ? ' target' : ''}${target && hint.wrong ? ' wrong' : ''}`,
        `${place(n, i)}: ${['leer', 'gefüllt', 'X'][s]}. Zeile ${clues[r].join(' ') || 0}, Spalte ${clues[n + c].join(' ') || 0}`
      );
    });
    return { complete: new Map([...complete].map((k) => [k, lineCells(n, k)])), faults: broken.size };
  }

  /** Am Ende bekommt das Bild seine Farben. */
  tune = [12, 0.09];

  celebrate(animate) {
    this.draw({ hint: null });
    const { n, colors } = this.puzzle;
    this.board.root.classList.add('solved');
    this.board.root.classList.toggle('celebrate', animate);
    this.board.under.querySelector('.colors').innerHTML = colors
      .map((color, i) => color && `<path style="--k:${Math.floor(i / n) + (i % n)}" fill="${color}" stroke="${color}" stroke-width="3" d="${squares([i], n)}"/>`)
      .filter(Boolean)
      .join('');
  }
}

export function mini({ n, colors }) {
  const pixels = colors.map((color, i) => color && `<path fill="${color}" d="${squares([i], n, 1)}"/>`).filter(Boolean);
  return `<svg class="mini blocks" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-hidden="true">${pixels.join('')}</svg>`;
}

/** Eine Reihe als Beispielbild: figure('4 2', '..##x...') */
export function figure(clue, row, tint = false) {
  const w = row.length;
  const gutter = clue.split(' ').length * 0.62 + 0.3;
  const texts = clue.split(' ').reverse().map((v, j) => `<text transform="scale(.01)" x="${-j * 62 - 38}" y="50">${v}</text>`).join('');
  let out = '';
  let x = '';
  [...row].forEach((ch, i) => {
    if (ch === '#') out += `<rect class="filled" x="${i}" y="0" width="1" height="1"/>`;
    if (ch === 'x') x += `M${i + 0.32} .32l.36.36m0-.36l-.36.36`;
  });
  let thin = '';
  for (let i = 1; i < w; i++) thin += `M${i} 0V1`;
  return `<svg class="figure-svg picture-figure" viewBox="${-gutter} -.06 ${w + gutter + 0.06} 1.12" aria-hidden="true"><rect class="paper" width="${w}" height="1"/>${tint ? `<g class="tints"><rect width="${w}" height="1"/></g>` : ''}${out}<path class="thin" d="${thin}"/><path class="marks-x" d="${x}"/><rect class="frame" width="${w}" height="1" rx=".05"/><g class="clues">${texts}</g></svg>`;
}

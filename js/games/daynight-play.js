// „Tag & Nacht“ auf dem Bildschirm.

import { GridBoard, U, outline, squares } from '../grid.js';
import { makeLibrary } from '../library.js';
import { directStep, chainStep } from '../logic.js';
import { settings } from '../store.js';
import { place } from '../text.js';
import {
  DAY, NIGHT, OPEN, SECRET, SIZES, areasOf, dayNightModel, decode, isSolved, review, startState, transform,
} from './daynight.js';
import pool from './daynight-pool.js';

const length = (level) => SIZES[level] ** 2;

export const library = makeLibrary({
  size: (level) => pool[level].length / length(level),
  reserve: () => 40,
  turns: 16,
  pick: (level, index, turn) =>
    transform(decode(pool[level].slice(index * length(level), (index + 1) * length(level)), SIZES[level]), turn),
});

const NAMES = { [DAY]: 'hell', [NIGHT]: 'dunkel' };

export class DayNightPlay {
  tools = [
    { id: 'both', html: '<i class="swatch both"></i><span>Wechseln</span>' },
    { id: 'day', html: '<i class="swatch day"></i><span>Hell</span>' },
    { id: 'night', html: '<i class="swatch night"></i><span>Dunkel</span>' },
  ];
  record = 1;
  feels = { [DAY]: 'fill', [NIGHT]: 'fill2', [OPEN]: 'erase' };
  cellOf = (at) => at;

  constructor(puzzle, host) {
    this.puzzle = puzzle;
    this.host = host;
    this.clear();
  }

  mount(root) {
    const { n } = this.puzzle;
    this.board = new GridBoard(root, { n, label: `Spielfeld, ${n} mal ${n} Felder`, on: this });
    this.board.under.innerHTML = `<path class="day-area"/><path class="night-area"/><g class="stars"></g><path class="wrong-area"/>${GridBoard.lines(n)}`;
    this.board.over.innerHTML = `<path class="thick"/>${GridBoard.frame(n)}<path class="outline"/>`;
    this.puzzle.clues.forEach((clue, i) => {
      if (clue) this.board.cells[i].innerHTML = `<b>${clue === SECRET ? '?' : clue}</b>`;
    });
  }

  pack() {
    return this.state.join('');
  }
  load(s) {
    this.state = [...s].map((ch, i) => (this.puzzle.given[i] ? this.puzzle.solution[i] : Number(ch)));
  }
  clear() {
    this.state = startState(this.puzzle);
  }
  finish() {
    this.state = this.puzzle.solution.slice();
  }
  get touched() {
    return this.state.some((s, i) => s !== OPEN && !this.puzzle.given[i]);
  }
  get solved() {
    return isSolved(this.puzzle, this.state);
  }
  get nearly() {
    return this.state.includes(OPEN) ? '' : 'Alle Felder sind gefärbt, aber mindestens eine Fläche stimmt noch nicht.';
  }

  // --- Eingabe ---

  set(cell, value) {
    if (!this.puzzle.given[cell]) this.state[cell] = value;
  }

  down(cell, { right }) {
    if (this.host.done) return;
    this.host.begin();
    const { tool } = this.host;
    const now = this.state[cell];
    if (right || tool === 'night') this.brush = { value: now === NIGHT ? OPEN : NIGHT };
    else if (tool === 'day') this.brush = { value: now === DAY ? OPEN : DAY };
    else {
      // Tippen wechselt die Farbe, Wischen zieht sie weiter. Was gemeint ist, zeigt sich später.
      this.brush = { value: now || DAY, start: cell, next: (now + 1) % 3 };
      if (now) return;
    }
    this.set(cell, this.brush.value);
    this.host.draw();
  }

  enter(cell) {
    if (this.host.done || !this.brush) return;
    this.set(cell, this.brush.value);
    this.host.draw();
  }

  up(cell, { moved }) {
    if (this.host.done || !this.brush) return;
    if (!moved && this.brush.next !== undefined) this.set(cell, this.brush.next);
    this.brush = null;
    this.host.commit();
    this.host.draw();
  }

  key(e, cell) {
    if (this.host.done || e.ctrlKey || e.metaKey || e.altKey) return;
    const now = this.state[cell];
    const value = {
      ' ': (now + 1) % 3,
      enter: (now + 1) % 3,
      1: now === DAY ? OPEN : DAY,
      h: now === DAY ? OPEN : DAY,
      2: now === NIGHT ? OPEN : NIGHT,
      d: now === NIGHT ? OPEN : NIGHT,
      backspace: OPEN,
      delete: OPEN,
    }[e.key.toLowerCase()];
    if (value === undefined) return;
    e.preventDefault();
    this.host.begin();
    this.set(cell, value);
    this.host.commit();
    this.host.draw();
  }

  // --- Tipp ---

  mistakes() {
    return this.state.flatMap((s, i) => (s && s !== this.puzzle.solution[i] ? [i] : []));
  }
  erase(cell) {
    this.set(cell, OPEN);
  }

  hint() {
    const { n } = this.puzzle;
    const [wrong] = this.mistakes();
    if (wrong !== undefined) {
      return {
        text: `Das Feld in ${place(n, wrong)} ist nicht ${NAMES[this.state[wrong]]}.`,
        wrong: true,
        action: 'Feld leeren',
        targets: [wrong],
        apply: () => this.erase(wrong),
      };
    }
    const model = dayNightModel(this.puzzle);
    const step = directStep(model, this.state) || chainStep(model, this.state, 40);
    if (!step) return null;
    const { clash, trail = [], values = [] } = step;
    const [other, right] = [NAMES[3 - step.value], NAMES[step.value]];
    const number = clash.clue === SECRET ? '?' : clash.clue;
    const reason = {
      two: 'hingen zwei Zahlen in einer Fläche zusammen',
      big: `wäre die Fläche der ${number} zu groß`,
      small: clash.cost === 1 ? `wäre die ${number} eingeschlossen, bevor ihre Fläche voll ist` : `käme die ${number} nur noch auf ${clash.reach?.length} Felder (umrandet)`,
      none: clash.cost === 1 ? 'wäre eine Fläche ohne Zahl eingeschlossen' : 'käme die umrandete Fläche an keine Zahl mehr heran',
    }[clash.kind];
    return {
      text: trail.length
        ? `Spiel es in Gedanken durch: Wäre dieses Feld ${other}, ergäben sich nacheinander die blassen Felder. Dann ${reason}. Also ${right}.`
        : `Wäre dieses Feld ${other}, ${reason}. Also ${right}.`,
      action: 'Eintragen',
      area: [...new Set([...clash.cells, ...(clash.reach || [])])],
      ghosts: trail.map((i, k) => [i, values[k]]),
      targets: [step.i],
      apply: () => this.set(step.i, step.value),
    };
  }

  // --- Anzeige ---

  draw({ hint }) {
    const { n, clues, given } = this.puzzle;
    const { errors, finished } = review(this.puzzle, this.state);
    const { under, over } = this.board;
    const of = (color) => squares(this.state.flatMap((s, i) => (s === color ? [i] : [])), n);
    under.querySelector('.day-area').setAttribute('d', of(DAY));
    under.querySelector('.night-area').setAttribute('d', of(NIGHT));
    const alarm = settings.showErrors && !this.host.done ? [...errors] : [];
    under.querySelector('.wrong-area').setAttribute('d', squares(alarm, n));
    over.querySelector('.outline').setAttribute('d', outline(hint?.area || [], n));
    // Kräftige Linien, wo zwei verschiedene Farben aneinanderstoßen
    let edges = '';
    for (let i = 0; i < n * n; i++) {
      const [x, y] = [(i % n) * U, Math.floor(i / n) * U];
      const differs = (a, b) => this.state[a] && this.state[b] && this.state[a] !== this.state[b];
      if (i % n < n - 1 && differs(i, i + 1)) edges += `M${x + U} ${y}v${U}`;
      if (i < n * (n - 1) && differs(i, i + n)) edges += `M${x} ${y + U}h${U}`;
    }
    over.querySelector('.thick').setAttribute('d', edges);
    const ghosts = new Map(hint?.ghosts || []);
    this.state.forEach((s, i) => {
      const color = s || ghosts.get(i);
      this.board.setCell(
        i,
        [
          'cell',
          color && (color === DAY ? 'day' : 'night'),
          !s && color && 'ghost',
          given[i] && 'given',
          finished.has(i) && !this.host.done && 'ready',
          hint?.targets.includes(i) && 'target',
          hint?.wrong && hint.targets.includes(i) && 'wrong',
        ].filter(Boolean).join(' '),
        `${place(n, i)}: ${s ? NAMES[s] : 'offen'}` +
          (clues[i] ? `, ${clues[i] === SECRET ? 'Fragezeichen' : `Zahl ${clues[i]}`}` : '') +
          (given[i] ? ', vorgegeben' : '') +
          (alarm.includes(i) ? ', Regelverstoß' : '')
      );
    });
    const { areas } = areasOf(n, this.state);
    const complete = new Map(areas.flatMap(({ cells }) => cells.filter((i) => finished.has(i)).map((i) => [i, cells])));
    return { complete, faults: errors.size };
  }

  /** Am Ende gehen in den dunklen Flächen die Sterne auf. */
  tune = [10, 0.1];

  celebrate(animate) {
    this.draw({ hint: null });
    this.board.root.classList.add('solved');
    this.board.root.classList.toggle('celebrate', animate);
    const { n, clues } = this.puzzle;
    const sky = [];
    this.state.forEach((s, i) => {
      if (s !== NIGHT || clues[i]) return;
      const jitter = (k) => 26 + ((i * 37 + k * 53) % 48);
      const [x, y] = [(i % n) * U, Math.floor(i / n) * U];
      sky.push(`<circle style="--k:${i % 11}" cx="${x + jitter(1)}" cy="${y + jitter(2)}" r="${4 + (i % 3) * 2}"/>`);
      if (i % 2) sky.push(`<circle style="--k:${i % 7}" cx="${x + jitter(3)}" cy="${y + jitter(5)}" r="3"/>`);
    });
    this.board.under.querySelector('.stars').innerHTML = sky.join('');
  }
}

export function mini({ n, solution }) {
  const of = (color) => squares(solution.flatMap((s, i) => (s === color ? [i] : [])), n, 1);
  return `<svg class="mini blocks" viewBox="0 0 ${n} ${n}" aria-hidden="true"><path class="day-area" d="${of(DAY)}"/><path class="night-area" d="${of(NIGHT)}"/></svg>`;
}

/** Kleines Beispielbild: rows wie ['hhd', 'dhd'], labels { '00': '3' } */
export function figure(rows, labels = {}) {
  const [h, w] = [rows.length, rows[0].length];
  let out = '';
  rows.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch !== '.') out += `<rect class="${ch === 'h' ? 'day-area' : 'night-area'}" x="${c}" y="${r}" width="1" height="1"/>`;
      const text = labels[`${r}${c}`];
      if (text) out += `<text class="${ch === 'd' ? 'on-night' : ch === 'h' ? 'on-day' : ''}" transform="scale(.01)" x="${c * 100 + 50}" y="${r * 100 + 50}">${text}</text>`;
    })
  );
  let thin = '';
  for (let r = 1; r < h; r++) thin += `M0 ${r}H${w}`;
  for (let c = 1; c < w; c++) thin += `M${c} 0V${h}`;
  return `<svg class="figure-svg" viewBox="-.06 -.06 ${w + 0.12} ${h + 0.12}" aria-hidden="true"><rect class="paper" width="${w}" height="${h}" rx=".2"/>${out}<path class="thin" d="${thin}"/><rect class="frame" width="${w}" height="${h}" rx=".05"/></svg>`;
}

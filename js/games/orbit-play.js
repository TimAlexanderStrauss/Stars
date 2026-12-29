// „Umlaufbahn“ auf dem Bildschirm.

import { GridBoard, U } from '../grid.js';
import { makeLibrary } from '../library.js';
import { directStep, chainStep } from '../logic.js';
import { settings } from '../store.js';
import { icon, listText, place } from '../text.js';
import {
  NONE, OPEN, PATH, SIZES, codeLength, conflicts, decode, edgeBetween, gridOf, isSolved, orbitModel, startState, transform,
} from './orbit.js';
import pool from './orbit-pool.js';

const length = (level) => codeLength(SIZES[level]);

export const library = makeLibrary({
  size: (level) => pool[level].length / length(level),
  reserve: () => 100,
  turns: 8,
  pick: (level, index, turn) =>
    transform(decode(pool[level].slice(index * length(level), (index + 1) * length(level)), SIZES[level]), turn),
});

const middle = (n, cell, unit = U) => [((cell % n) + 0.5) * unit, (Math.floor(cell / n) + 0.5) * unit];

/** Kanten als Linien von Feldmitte zu Feldmitte */
function lines(n, edges, unit = U) {
  return edges
    .map((e) => gridOf(n).ends[e].map((cell) => middle(n, cell, unit).join(' ')))
    .map(([a, b]) => `M${a}L${b}`)
    .join('');
}

/** Mauern liegen auf der Grenze zwischen zwei Feldern. */
function border(n, edges, inset = 0) {
  return edges
    .map((e) => {
      const [a, b] = gridOf(n).ends[e];
      const [x, y] = [(b % n) * U, Math.floor(b / n) * U];
      return b === a + 1 ? `M${x} ${y + inset}v${U - 2 * inset}` : `M${x + inset} ${y}h${U - 2 * inset}`;
    })
    .join('');
}

/** Die Bahn als geschlossener Zug, Feld für Feld */
function ring(n, loop) {
  const grid = gridOf(n);
  const start = grid.edges.findIndex((list) => list.some((e) => loop[e]));
  const cells = [start];
  let edge = -1;
  do {
    edge = grid.edges[cells.at(-1)].find((e) => loop[e] && e !== edge);
    const [a, b] = grid.ends[edge];
    cells.push(cells.at(-1) === a ? b : a);
  } while (cells.at(-1) !== start);
  return cells.slice(0, -1);
}

/** Geschlossener Weg mit runden Ecken */
function smooth(n, loop, unit = U) {
  const points = ring(n, loop).map((cell) => middle(n, cell, unit));
  const half = (p, q) => `${(p[0] + q[0]) / 2} ${(p[1] + q[1]) / 2}`;
  return points.map((p, k) => {
    const next = points[(k + 1) % points.length];
    return `${k ? '' : `M${half(points.at(-1), p)}`}Q${p.join(' ')} ${half(p, next)}`;
  }).join('') + 'Z';
}

const where = (n, cell) => `Das Feld in ${place(n, cell)}`;

export class OrbitPlay {
  tools = [
    { id: 'draw', html: '<i class="swatch track"></i><span>Bahn ziehen</span>' },
    { id: 'cross', html: `${icon('cross')}<span>X setzen</span>` },
  ];
  record = 1;
  feels = { [PATH]: 'track', [NONE]: 'cross', [OPEN]: 'erase' };

  constructor(puzzle, host) {
    this.puzzle = puzzle;
    this.host = host;
    this.grid = gridOf(puzzle.n);
    this.start = startState(puzzle);
    this.clear();
  }

  mount(root) {
    const { n, rocks, walls } = this.puzzle;
    this.board = new GridBoard(root, { n, label: `Spielfeld, ${n} mal ${n} Felder`, on: this });
    const stones = rocks
      .flatMap((x, i) => (x ? [i] : []))
      .map((i) => {
        const [x, y] = middle(n, i);
        const turn = (i * 67) % 360;
        return `<g class="rock" transform="translate(${x} ${y}) rotate(${turn})"><path d="M-30-12Q-26-34-2-35 22-36 32-14 42 8 24 26 4 40-18 30-40 18-30-12z"/><circle cx="-8" cy="-10" r="7"/><circle cx="12" cy="8" r="9"/><circle cx="-12" cy="14" r="4"/></g>`;
      })
      .join('');
    this.board.under.innerHTML = `<path class="tints"/>${GridBoard.lines(n)}<g class="dots">${rocks
      .map((x, i) => (x ? '' : `<circle cx="${middle(n, i)[0]}" cy="${middle(n, i)[1]}" r="7"/>`))
      .join('')}</g><path class="track"/><path class="track ghost"/><path class="track bad"/>${stones}<g class="head"><circle r="25"/><ellipse rx="40" ry="10" transform="rotate(-18)"/></g>`;
    this.board.over.innerHTML = `<path class="walls" d="${border(n, walls.flatMap((w, e) => (w ? [e] : [])))}"/><path class="marks-x"/><path class="marks-x faint"/><path class="aim"/>${GridBoard.frame(n)}<g class="figure"></g>`;
  }

  pack() {
    return this.state.join('');
  }
  load(s) {
    this.state = [...s].map((ch, e) => (this.start[e] === NONE ? NONE : Number(ch)));
  }
  clear() {
    this.state = this.start.slice();
  }
  finish() {
    this.state = this.puzzle.loop.map((x) => (x ? PATH : NONE));
  }
  get touched() {
    return this.state.some((s, e) => s !== this.start[e]);
  }
  get solved() {
    return isSolved(this.puzzle, this.state);
  }
  get nearly() {
    const free = this.puzzle.rocks.filter((x) => !x).length;
    return this.state.filter((s) => s === PATH).length >= free ? 'Die Bahn ist lang genug, aber sie ist noch keine einzelne geschlossene Schleife.' : '';
  }

  /** Kanten, an denen nichts mehr geht, weil ihr Feld schon zwei Bahnstücke hat */
  spent() {
    const out = new Set();
    for (const list of this.grid.edges) {
      if (list.filter((e) => this.state[e] === PATH).length !== 2) continue;
      for (const e of list) if (this.state[e] === OPEN) out.add(e);
    }
    return out;
  }

  // --- Eingabe ---

  set(e, value) {
    if (this.start[e] !== NONE) this.state[e] = value;
  }

  down(cell, { x, y, right }) {
    if (this.host.done) return;
    this.host.begin();
    this.stroke = { at: cell, from: [x, y], cross: right || this.host.tool === 'cross', trail: [], mode: null };
  }

  /** Verbindet das letzte Feld mit dem neuen; über Eck geht es den freien Weg. */
  enter(cell) {
    const s = this.stroke;
    if (this.host.done || !s) return;
    const { n } = this.puzzle;
    const [r, c] = [Math.floor(cell / n) - Math.floor(s.at / n), (cell % n) - (s.at % n)];
    if (Math.abs(r) + Math.abs(c) > 2) {
      s.at = cell;
      return;
    }
    if (edgeBetween(n, s.at, cell) < 0) {
      const corners = r && c ? [s.at + c, s.at + r * n] : [s.at + Math.sign(c) + Math.sign(r) * n];
      const free = corners.find((x) => [[s.at, x], [x, cell]].every(([a, b]) => this.start[edgeBetween(n, a, b)] !== NONE));
      this.step(free ?? corners[0]);
    }
    this.step(cell);
    this.host.draw();
  }

  step(cell) {
    const s = this.stroke;
    const e = edgeBetween(this.puzzle.n, s.at, cell);
    s.at = cell;
    if (e < 0) return;
    if (this.start[e] === NONE) {
      s.trail = [];
      return;
    }
    // Zurückwischen nimmt das zuletzt Gezogene wieder weg.
    if (s.trail.at(-1)?.e === e) {
      this.set(e, s.trail.pop().before);
      return;
    }
    const value = s.cross ? NONE : PATH;
    s.mode ??= this.state[e] === value ? 'erase' : 'draw';
    s.trail.push({ e, before: this.state[e] });
    if (s.mode === 'draw') this.set(e, value);
    else if (this.state[e] === value) this.set(e, OPEN);
  }

  /** Tippen nahe an einer Feldgrenze setzt dort ein X oder nimmt es weg. */
  up(cell, { moved }) {
    const s = this.stroke;
    this.stroke = null;
    if (this.host.done || !s) return;
    if (!moved) {
      const [x, y] = s.from;
      const { n } = this.puzzle;
      const sides = [
        [x, cell % n > 0 ? cell - 1 : -1],
        [1 - x, cell % n < n - 1 ? cell + 1 : -1],
        [y, cell - n],
        [1 - y, cell + n < n * n ? cell + n : -1],
      ];
      sides.sort((a, b) => a[0] - b[0]);
      const [distance, other] = sides[0];
      if (distance < 0.38 && other >= 0) this.toggle(edgeBetween(n, cell, other));
    }
    this.host.commit();
    this.host.draw();
  }

  toggle(e) {
    this.set(e, this.state[e] === OPEN ? NONE : OPEN);
  }

  key(e, cell, next) {
    if (this.host.done || e.ctrlKey || e.metaKey || e.altKey) return;
    const { n } = this.puzzle;
    const aim = { w: -n, s: n, a: -1, d: 1 }[e.key.toLowerCase()];
    if (next === undefined && !aim) return;
    const edge = edgeBetween(n, cell, next ?? cell + aim);
    if (edge < 0 || (next ?? cell + aim) < 0 || (next ?? cell + aim) >= n * n) return;
    e.preventDefault();
    this.host.begin();
    if (next !== undefined) this.set(edge, this.state[edge] === PATH ? OPEN : PATH);
    else this.toggle(edge);
    this.host.commit();
    this.host.draw();
  }

  // --- Tipp ---

  mistakes() {
    const { loop } = this.puzzle;
    return this.state.flatMap((s, e) => (this.start[e] === OPEN && ((s === PATH && !loop[e]) || (s === NONE && loop[e])) ? [e] : []));
  }
  erase(e) {
    this.set(e, OPEN);
  }

  hint() {
    const { n } = this.puzzle;
    const { edges, ends } = this.grid;
    const [wrong] = this.mistakes();
    if (wrong !== undefined) {
      return {
        text: this.state[wrong] === PATH ? 'Dieses Bahnstück ist falsch.' : 'Dieses X ist falsch, hier führt die Bahn durch.',
        wrong: true,
        action: this.state[wrong] === PATH ? 'Stück löschen' : 'X löschen',
        targets: [wrong],
        area: ends[wrong],
        apply: () => this.erase(wrong),
      };
    }
    // Felder mit zwei Bahnstücken sind offensichtlich fertig, darum geht es im Tipp nicht.
    const state = this.state.slice();
    for (const e of this.spent()) state[e] = NONE;
    const model = orbitModel(this.puzzle);
    const step = directStep(model, state) || chainStep(model, state, 40);
    if (!step) return null;
    const { clash, trail = [], values = [], value } = step;
    let targets = [step.i];
    let text;
    if (clash.kind === 'dead' && !trail.length) {
      // Gleich beide Ausgänge des Felds eintragen
      targets = edges[clash.cell].filter((e) => state[e] === OPEN);
      text = `${where(n, clash.cell)} hat nur noch zwei Ausgänge. Die Bahn muss durch beide.`;
    } else if (clash.kind === 'loop' && !trail.length) {
      text = 'Diese Verbindung würde die Bahn schließen, obwohl noch Felder fehlen. Also X.';
    } else {
      const reason = {
        dead: `wird ${place(n, clash.cell)} zur Sackgasse`,
        fork: `hätte ${place(n, clash.cell)} drei Ausgänge`,
        loop: 'schließt sich die Bahn, bevor alle Felder dabei sind',
      }[clash.kind];
      const follows = values.includes(PATH) ? 'ergeben sich nacheinander die blassen Stücke' : 'ergeben sich mehrere X';
      text = `Spiel es in Gedanken durch: ${value === PATH ? 'Ohne' : 'Mit'} Bahn an dieser Stelle ${follows}. Dann ${reason}. Also ${value === PATH ? 'führt die Bahn hier durch' : 'X'}.`;
    }
    return {
      text,
      action: 'Eintragen',
      targets,
      value,
      area: clash.kind === 'loop' && !trail.length ? ends[step.i] : [clash.cell],
      // Nur Bahnstücke erscheinen blass, X wären zu unruhig.
      ghosts: [...trail.filter((e, k) => values[k] === PATH), ...(trail.length && value === NONE ? [step.i] : [])],
      apply: () => {
        for (const e of targets) this.set(e, value);
      },
    };
  }

  // --- Anzeige ---

  draw({ hint }) {
    const { n, rocks } = this.puzzle;
    const { under, over } = this.board;
    const { done } = this.host;
    const of = (value) => this.state.flatMap((s, e) => (s === value && this.start[e] === OPEN ? [e] : []));
    const bad = settings.showErrors && !done ? conflicts(this.puzzle, this.state) : { cells: new Set(), edges: new Set() };
    const put = (root, name, d) => root.querySelector(name).setAttribute('d', d);
    put(under, '.track', lines(n, done ? [] : of(PATH).filter((e) => !bad.edges.has(e))));
    put(under, '.track.bad', lines(n, [...bad.edges]));
    put(under, '.track.ghost', lines(n, [...(hint?.ghosts || []), ...(hint && !hint.wrong && hint.value === PATH ? hint.targets : [])]));
    put(under, '.tints', (hint?.area || []).map((i) => `M${(i % n) * U} ${Math.floor(i / n) * U}h${U}v${U}h${-U}z`).join(''));
    const cross = (list) =>
      list
        .map((e) => {
          const [a, b] = this.grid.ends[e].map((cell) => middle(n, cell));
          const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          return `M${x - 11} ${y - 11}l22 22m0-22l-22 22`;
        })
        .join('');
    put(over, '.marks-x', done ? '' : cross(of(NONE)));
    const faint = [...(settings.autoCross && !done ? this.spent() : []), ...(hint?.value === NONE ? hint.targets : [])];
    put(over, '.marks-x.faint', cross(faint));
    const aim = over.querySelector('.aim');
    aim.setAttribute('d', hint ? hint.targets.map((e) => {
      const [a, b] = this.grid.ends[e].map((cell) => middle(n, cell));
      const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      return `M${x - 27} ${y}a27 27 0 1 0 54 0a27 27 0 1 0-54 0`;
    }).join('') : '');
    aim.classList.toggle('wrong', !!hint?.wrong);
    // Beim Ziehen fliegt der Planet unter dem Finger mit.
    const s = this.stroke;
    const head = under.querySelector('.head');
    const flying = !!s && !s.cross && s.mode === 'draw';
    head.classList.toggle('on', flying);
    if (flying) head.style.transform = `translate(${middle(n, s.at).map((v) => `${v}px`).join()})`;

    for (let i = 0; i < n * n; i++) {
      const names = [['oben', i - n], ['rechts', i % n < n - 1 ? i + 1 : -1], ['unten', i + n], ['links', i % n ? i - 1 : -1]];
      const side = (value) =>
        names.filter(([, x]) => x >= 0 && x < n * n && this.state[edgeBetween(n, i, x)] === value).map(([name]) => name);
      const label = rocks[i] ? 'Hindernis' : side(PATH).length ? `Bahn nach ${listText(side(PATH))}` : 'leer';
      const shut = rocks[i] ? '' : side(NONE).length ? `, gesperrt nach ${listText(side(NONE))}` : '';
      this.board.setCell(i, 'cell', `${place(n, i)}: ${label}${shut}${bad.cells.has(i) ? ', Regelverstoß' : ''}`);
    }
    return { complete: new Map(), faults: bad.cells.size + bad.edges.size };
  }

  /** Am Ende zieht ein Planet seine Bahn. */
  tune = [12, 0.13];

  celebrate(animate) {
    this.draw({ hint: null });
    const { n, loop } = this.puzzle;
    const { root, over } = this.board;
    root.classList.add('solved');
    root.classList.toggle('celebrate', animate);
    const path = smooth(n, loop);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [x, y] = path.slice(1).split(/[ Q]/);
    over.querySelector('.figure').innerHTML = `<path class="orbit" pathLength="1" d="${path}"/>
      <g class="planet" ${calm ? `transform="translate(${x} ${y})"` : ''}><circle r="27"/><ellipse rx="42" ry="11" transform="rotate(-18)"/>
      ${calm ? '' : `<animateMotion dur="${n * 1.6}s" repeatCount="indefinite" path="${path}"/>`}</g>`;
  }
}

export function mini({ n, loop }) {
  return `<svg class="mini orbit" viewBox="0 0 ${n} ${n}" aria-hidden="true"><path d="${smooth(n, loop, 1)}"/></svg>`;
}

/**
 * Kleines Beispielbild auf w×h Feldern. track, crosses, walls: Paare von Feldern wie '00-01',
 * rocks und tint: Felder wie '12'.
 */
export function figure(w, h, { track = [], ghost = [], crosses = [], walls = [], rocks = [], tint = [] }) {
  const at = (s) => [Number(s[1]), Number(s[0])];
  const both = (s) => s.split('-').map(at);
  const line = (list) => list.map((s) => both(s).map(([x, y]) => `${x + 0.5} ${y + 0.5}`).join('L')).map((d) => `M${d}`).join('');
  const mid = (s) => both(s).reduce(([a, b], [x, y]) => [a + x / 2, b + y / 2], [0.5, 0.5]);
  let thin = '';
  for (let r = 1; r < h; r++) thin += `M0 ${r}H${w}`;
  for (let c = 1; c < w; c++) thin += `M${c} 0V${h}`;
  const wall = walls.map((s) => {
    const [x, y] = mid(s);
    return both(s)[0][1] === both(s)[1][1] ? `M${x} ${y - 0.5}v1` : `M${x - 0.5} ${y}h1`;
  }).join('');
  const x = crosses.map(mid).map(([a, b]) => `M${a - 0.12} ${b - 0.12}l.24.24m0-.24l-.24.24`).join('');
  return `<svg class="figure-svg orbit-figure" viewBox="-.06 -.06 ${w + 0.12} ${h + 0.12}" aria-hidden="true">
    <rect class="paper" width="${w}" height="${h}" rx=".2"/><g class="tints">${tint.map(at).map(([a, b]) => `<rect x="${a}" y="${b}" width="1" height="1"/>`).join('')}</g>
    <path class="thin" d="${thin}"/><path class="track" d="${line(track)}"/><path class="track ghost" d="${line(ghost)}"/>
    ${rocks.map(at).map(([a, b]) => `<circle class="rock" cx="${a + 0.5}" cy="${b + 0.5}" r=".33"/>`).join('')}
    <path class="walls" d="${wall}"/><path class="marks-x" d="${x}"/><rect class="frame" width="${w}" height="${h}" rx=".2"/></svg>`;
}

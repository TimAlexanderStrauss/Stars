// „Frachtraum“ auf dem Bildschirm.

import { B64 } from '../code.js';
import { feel } from '../feel.js';
import { makeLibrary } from '../library.js';
import { bestMove, decode, isLegal, isSolved, mirror, shift, survey } from './cargo.js';
import pool from './cargo-pool.js';

const codes = Object.fromEntries(Object.entries(pool).map(([level, list]) => [level, list.split(' ')]));

export const library = makeLibrary({
  size: (level) => codes[level].length,
  reserve: () => 100,
  turns: 2,
  pick: (level, index, turn) => {
    const puzzle = decode(codes[level][index]);
    return turn ? mirror(puzzle) : puzzle;
  },
});

// Jede Form hat ihre Farbe, damit man gleiche Kisten sofort erkennt.
const COLORS = {
  '1x1': '#ffdc2e', '2x1': '#ff7a5c', '1x2': '#9c99ff', '2x2': '#4fcfd0',
  '3x1': '#ff9cc3', '1x3': '#ffb06b', '3x2': '#c79bff', '2x3': '#8fe08a',
};
const colorOf = ({ w, h }) => COLORS[`${w}x${h}`];

/** Eine Kiste als Zeichnung, 100 Einheiten je Feld */
function drawing(box) {
  const [w, h] = [box.w * 100, box.h * 100];
  const face = Math.min(box.w, box.h) === 1 ? 124 : 190;
  const ribs = [
    ...Array.from({ length: box.w - 1 }, (_, k) => `M${(k + 1) * 100} 19V${h - 19}`),
    ...Array.from({ length: box.h - 1 }, (_, k) => `M19 ${(k + 1) * 100}H${w - 19}`),
  ].join('');
  return `<rect class="hull" x="5" y="5" width="${w - 10}" height="${h - 10}" rx="17" fill="${colorOf(box)}"/>
    <path class="shade" d="M8.5 ${h - 24}H${w - 8.5}V${h - 22}Q${w - 8.5} ${h - 8.5} ${w - 22} ${h - 8.5}H22Q8.5 ${h - 8.5} 8.5 ${h - 22}z"/>
    <path class="ribs" d="${ribs}"/><path class="shine" d="M20 ${Math.min(h * 0.5, 60)}V28Q20 20 28 20H${Math.min(w * 0.5, 70)}"/>
    <circle class="lamp" cx="${w - 25}" cy="25" r="8.5"/>
    <svg class="face" x="${(w - face) / 2}" y="${(h - face) / 2 - 8}" width="${face}" height="${face}"><use href="#i-face"/></svg>`;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const inMoves = (n) => (n === 1 ? 'einem Zug' : `${n} Zügen`);

export class CargoPlay {
  tools = [];
  record = 1;
  history = 500;
  resetLabel = 'Neustart';
  resetIcon = 'restart';
  resetNote = 'Alles steht wieder am Anfang. Mit „Zurück“ holst du den Stand wieder.';
  emptyNote = 'Du hast noch nichts verschoben.';

  constructor(puzzle, host) {
    this.puzzle = puzzle;
    this.host = host;
    this.drag = null;
    this.run = null;
    this.tune = [puzzle.boxes.length, 0.12];
    this.clear();
  }

  mount(root) {
    const { w, goal, rows, boxes } = this.puzzle;
    this.root = root;
    for (const [name, value] of Object.entries({ w, goal, rows })) root.style.setProperty(`--${name}`, value);
    let lines = '';
    for (let x = 1; x < w; x++) lines += `M${x * 100} 0V${rows * 100}`;
    for (let y = 1; y < rows; y++) if (y !== goal) lines += `M0 ${(rows - y) * 100}H${w * 100}`;
    root.innerHTML = `
      <svg class="fins" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M100 0V100H0V72Q8 30 100 0z"/></svg>
      <svg class="fins right" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M100 0V100H0V72Q8 30 100 0z"/></svg>
      <svg class="flame" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path d="M4 0H96Q90 34 72 30 64 60 50 58 36 60 28 30 10 34 4 0z"/><path d="M22 0H78Q72 22 60 20 56 40 50 40 44 40 40 20 28 22 22 0z"/></svg>
      <div class="hold"><div class="bay"></div>
        <svg class="layer" viewBox="0 0 ${w * 100} ${rows * 100}" aria-hidden="true"><path class="thin" d="${lines}"/></svg>
        <div class="mark"></div><div class="landing" hidden></div>
        <div class="crates" role="group" aria-label="Laderaum, ${w} Felder breit. Alle Kisten müssen in die unteren ${goal} Reihen.">
        ${boxes
          .map(
            (b, i) => `<div class="crate" role="button" tabindex="0" data-i="${i}" style="width:${(100 * b.w) / w}%;height:${(100 * b.h) / rows}%">
              <svg viewBox="0 0 ${b.w * 100} ${b.h * 100}" aria-hidden="true">${drawing(b)}</svg><i class="arrow" hidden></i></div>`
          )
          .join('')}</div>
      </div>`;
    this.crates = [...root.querySelectorAll('.crate')];
    this.landing = root.querySelector('.landing');
    this.shown = null;
    this.listen(root.querySelector('.crates'));
  }

  // --- Zustand ---

  /** Zahl der Züge, dann je Kiste ihr Platz */
  pack() {
    return this.count.toString(36).padStart(2, '0') + this.places.map((p) => B64[p]).join('');
  }
  load(s) {
    const places = [...s.slice(2)].map((ch) => B64.indexOf(ch));
    this.run = null;
    if (!isLegal(this.puzzle, places)) {
      this.clear();
      return;
    }
    this.count = parseInt(s.slice(0, 2), 36);
    this.places = places;
  }
  clear() {
    this.count = 0;
    this.places = this.puzzle.start.slice();
    this.run = null;
  }
  finish() {
    if (!this.solved) this.places = this.puzzle.end.slice();
  }
  get touched() {
    return this.count > 0;
  }
  get solved() {
    return isSolved(this.puzzle, this.places);
  }
  get moves() {
    return this.count;
  }

  column(i) {
    return this.places[i] % this.puzzle.w;
  }
  row(i) {
    return Math.floor(this.places[i] / this.puzzle.w);
  }

  // --- Eingabe ---

  listen(area) {
    const crateOf = (e) => e.target.closest('.crate');
    area.addEventListener('pointerdown', (e) => {
      const crate = crateOf(e);
      if (!crate || this.drag || this.host.done || e.button > 0) return;
      e.preventDefault();
      crate.focus({ preventScroll: true, focusVisible: false });
      area.setPointerCapture(e.pointerId);
      this.grab(Number(crate.dataset.i), e);
    });
    area.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.drag?.id) return;
      this.drag.x = e.clientX;
      this.follow();
    });
    const end = (e) => e.pointerId === this.drag?.id && this.release();
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', end);
    area.addEventListener('contextmenu', (e) => e.preventDefault());
    area.addEventListener('keydown', (e) => {
      const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const crate = crateOf(e);
      if (!dir || !crate || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.nudge(Number(crate.dataset.i), dir);
    });
  }

  grab(i, e) {
    this.host.begin();
    this.run = null;
    const unit = this.crates[i].parentElement.clientWidth / this.puzzle.w;
    // from: Spalte beim Zupacken, wall: weiter zurück geht es nach einem Fall nicht mehr
    this.drag = { i, id: e.pointerId, unit, x: e.clientX, x0: e.clientX, from: this.column(i), wall: null, falling: false, steps: 0 };
    this.crates[i].classList.add('held');
    this.stay = this.places;
  }

  /** Die Kiste folgt dem Finger. Ab der Mitte zwischen zwei Spalten gehört sie zur nächsten. */
  follow() {
    const s = this.drag;
    if (!s || s.falling) return;
    const { i } = s;
    const want = s.from + (s.x - s.x0) / s.unit;
    const open = (dir) => !(s.wall && dir !== s.wall.dir && this.column(i) === s.wall.column) && shift(this.puzzle, this.places, i, dir);
    let away = want - this.column(i);
    while (Math.abs(away) > 0.5) {
      const dir = Math.sign(away);
      const step = open(dir);
      if (!step) break;
      const lean = away - dir;
      this.places = step.places;
      feel('slide', s.steps++);
      if (step.over || this.solved) {
        this.release(lean);
        return;
      }
      if (step.fell.length) {
        s.wall = { dir, column: this.column(i) };
        s.falling = true;
        this.show('fall', Math.max(-0.5, Math.min(0.5, lean))).then(() => {
          s.falling = false;
          if (this.drag === s) this.follow();
        });
        return;
      }
      away = want - this.column(i);
    }
    const dir = Math.sign(away);
    // An einem Hindernis gibt sie nur ein wenig nach.
    s.lean = dir && !open(dir) ? dir * Math.min(0.05, Math.abs(away) * 0.12) : away;
    this.show('hold', s.lean);
  }

  release(lean = this.drag.lean || 0) {
    const { i, falling } = this.drag;
    this.drag = null;
    this.crates[i].classList.remove('held');
    this.settleMove();
    if (!falling) this.show('fall', Math.max(-0.5, Math.min(0.5, lean)), i);
    this.host.commit();
    this.host.draw();
  }

  /** Zählt den Zug, wenn sich seit dem Zupacken etwas geändert hat. */
  settleMove() {
    if (this.places.some((p, i) => p !== this.stay[i])) this.count = Math.min(this.count + 1, 1295);
  }

  /** Pfeiltaste: ein Feld weiter. Mehrmals dieselbe Richtung ist ein einziger Zug. */
  nudge(i, dir) {
    if (this.host.done || this.drag) return;
    const step = shift(this.puzzle, this.places, i, dir);
    if (!step) return;
    const { run, host } = this;
    host.begin();
    if (run?.i === i && run.dir === dir && host.undoStack.length) host.before = host.undoStack.pop();
    else this.count = Math.min(this.count + 1, 1295);
    this.places = step.places;
    feel('slide');
    this.show('fall');
    host.commit();
    host.draw();
    this.run = step.over ? null : { i, dir };
  }

  // --- Tipp ---

  /** Alle erreichbaren Stellungen; wird erst beim ersten Tipp berechnet. */
  get map() {
    return (this.known ??= survey(this.puzzle));
  }

  hint() {
    const { places, puzzle } = this;
    const move = bestMove(puzzle, this.map, places);
    if (!move) return this.wayBack();
    const after = this.map.left(move.places);
    return {
      text: `Schiebe die markierte Kiste nach ${move.dir < 0 ? 'links' : 'rechts'}. ${
        after ? `Danach fehlen noch ${after === 1 ? 'ein Zug' : `${after} Züge`}.` : 'Das ist der letzte Zug.'
      }`,
      action: 'Schieben',
      move,
      apply: () => {
        this.places = move.places;
        this.count = Math.min(this.count + 1, 1295);
        this.run = null;
        this.show('fall');
      },
    };
  }

  /** Aus einer Sackgasse geht es nur zurück, und zwar bis dahin, wo noch alles möglich war. */
  wayBack() {
    const { undoStack } = this.host;
    let back = 1;
    while (back <= undoStack.length && this.map.left([...undoStack.at(-back).slice(2)].map((ch) => B64.indexOf(ch))) < 0) back++;
    const text = 'Sackgasse: Von hier aus bekommst du nicht mehr alle Kisten unter die Linie.';
    if (back > undoStack.length) return { text, wrong: true, action: 'Neustart', apply: () => this.clear() };
    return {
      text: `${text} Vor ${inMoves(back)} ging es noch.`,
      wrong: true,
      action: back === 1 ? 'Einen Zug zurück' : `${back} Züge zurück`,
      back,
    };
  }

  /** Für „Prüfen“: ein Tipp, wenn es nicht mehr aufgeht, sonst null */
  check() {
    return this.map.left(this.places) < 0 ? this.wayBack() : null;
  }
  fineNote = 'Alles gut: Von hier aus geht es noch auf.';

  // --- Anzeige ---

  get gauge() {
    return `<span>Züge <b>${this.count}</b></span><span>Optimal <b>${this.puzzle.best}</b></span>`;
  }

  get winNote() {
    const n = this.count || this.host.moves;
    if (!n) return '';
    const { best } = this.puzzle;
    return n > best ? `In ${inMoves(n)}, es geht auch in ${best}.` : `In ${inMoves(n)}, weniger geht nicht!`;
  }

  /**
   * Bringt die Kisten an ihren Platz.
   *   hold   die gehaltene Kiste hängt am Finger, lean Felder neben ihrer Spalte
   *   fall   erst zur Seite, dann nach unten; lean gilt für die geschobene Kiste
   *   glide  auf direktem Weg, etwa bei „Zurück“
   */
  show(how, lean = 0, held = this.drag?.i) {
    const { w, rows, boxes, goal } = this.puzzle;
    const unit = this.crates[0].parentElement.clientWidth / w;
    const old = this.shown;
    const waits = [];
    this.shown = this.places.map((_, i) => ({ x: this.column(i), y: this.row(i), lean: how === 'hold' && i === held ? lean : 0 }));
    let landed = 0;
    this.crates.forEach((crate, i) => {
      const now = this.shown[i];
      crate.style.left = `${(100 * now.x) / w}%`;
      crate.style.bottom = `${(100 * now.y) / rows}%`;
      crate.style.transform = now.lean ? `translateX(${now.lean * unit}px)` : '';
      crate.classList.toggle('stowed', now.y + boxes[i].h <= goal);
      crate.setAttribute(
        'aria-label',
        `Kiste, ${boxes[i].w} breit und ${boxes[i].h} hoch, Spalte ${now.x + 1}, Reihe ${now.y + 1} von unten${now.y + boxes[i].h <= goal ? ', verladen' : ''}`
      );
      if (!old || how === 'hold') return;
      const dx = how === 'fall' && i === held ? lean : old[i].x + old[i].lean - now.x;
      const dy = old[i].y - now.y;
      if ((!dx && !dy) || calm.matches || !crate.animate) return;
      for (const running of crate.getAnimations()) running.cancel();
      const at = (x, y, more = '') => `translate(${x * unit}px, ${-y * unit}px)${more}`;
      let frames;
      let duration;
      if (how === 'fall' && dy > 0) {
        const aside = dx ? 50 + 50 * Math.abs(dx) : 60;
        const drop = 110 * Math.sqrt(dy);
        duration = aside + drop + 110;
        frames = [
          { transform: at(dx, dy), easing: 'ease-out' },
          { transform: at(0, dy), offset: aside / duration, easing: 'cubic-bezier(.5,0,.9,.55)' },
          { transform: at(0, 0), offset: (aside + drop) / duration, easing: 'ease-out' },
          { transform: at(0, 0, ' scale(1.03, .93)'), offset: (aside + drop + 45) / duration },
          { transform: at(0, 0) },
        ];
        landed = Math.max(landed, aside + drop);
      } else {
        duration = how === 'fall' ? 70 + 45 * Math.abs(dx) : 200;
        frames = [{ transform: at(dx, dy) }, { transform: 'none' }];
      }
      waits.push(crate.animate(frames, { duration, easing: how === 'glide' ? 'cubic-bezier(.3,.8,.3,1)' : 'linear' }).finished.catch(() => {}));
    });
    if (landed) setTimeout(() => feel('land'), landed);
    return Promise.all(waits);
  }

  draw({ hint }) {
    if (!this.shown || this.places.some((p, i) => p !== this.shown[i].y * this.puzzle.w + this.shown[i].x)) this.show('glide');
    const { w, rows, boxes } = this.puzzle;
    const move = hint?.move;
    this.crates.forEach((crate, i) => {
      crate.classList.toggle('target', move?.i === i);
      const arrow = crate.querySelector('.arrow');
      arrow.hidden = move?.i !== i;
      arrow.classList.toggle('left', move?.dir < 0);
    });
    this.landing.hidden = !move;
    if (move) {
      const p = move.places[move.i];
      Object.assign(this.landing.style, {
        left: `${(100 * (p % w)) / w}%`,
        bottom: `${(100 * Math.floor(p / w)) / rows}%`,
        width: `${(100 * boxes[move.i].w) / w}%`,
        height: `${(100 * boxes[move.i].h) / rows}%`,
      });
    }
    return { complete: new Map(), faults: 0 };
  }

  /** Die Kisten wachen auf, und die Rakete zündet. */
  celebrate(animate) {
    this.draw({ hint: null });
    this.root.classList.add('solved');
    this.root.classList.toggle('celebrate', animate);
    const order = this.crates.map((_, i) => i).sort((a, b) => this.places[a] - this.places[b]);
    order.forEach((i, k) => this.crates[i].style.setProperty('--k', k));
    for (const crate of this.crates) crate.tabIndex = -1;
  }
}

export function mini({ w, goal, boxes, end }) {
  return `<svg class="mini cargo" viewBox="0 0 ${w} ${goal}" aria-hidden="true">${boxes
    .map((b, i) => `<rect x="${(end[i] % w) + 0.05}" y="${goal - Math.floor(end[i] / w) - b.h + 0.05}" width="${b.w - 0.1}" height="${b.h - 0.1}" rx=".18" fill="${colorOf(b)}"/>`)
    .join('')}</svg>`;
}

/** Kleines Beispielbild. boxes: [x, y, Breite, Höhe, 'ghost'?], arrows: Pfade in Feldern, y zählt von unten */
export function figure(w, rows, goal, boxes, arrows = []) {
  const crates = boxes.map(([x, y, bw, bh, kind]) => {
    const at = `x="${x + 0.05}" y="${rows - y - bh + 0.05}" width="${bw - 0.1}" height="${bh - 0.1}" rx=".16"`;
    return kind ? `<rect class="gone" ${at}/>` : `<rect class="hull" ${at} fill="${colorOf({ w: bw, h: bh })}"/>`;
  });
  const lines = arrows.map(([x1, y1, x2, y2]) => {
    const turn = (Math.atan2(y1 - y2, x2 - x1) * 180) / Math.PI;
    return `<path class="way" d="M${x1} ${rows - y1}L${x2} ${rows - y2}"/><path class="way" transform="translate(${x2} ${rows - y2}) rotate(${turn})" d="M-.2-.2L0 0-.2.2"/>`;
  });
  return `<svg class="figure-svg cargo-figure" viewBox="-.06 -.06 ${w + 0.12} ${rows + 0.12}" aria-hidden="true">
    <rect class="paper" width="${w}" height="${rows}" rx=".2"/><path class="bay-area" d="M0 ${rows - goal}H${w}V${rows - 0.2}Q${w} ${rows} ${w - 0.2} ${rows}H.2Q0 ${rows} 0 ${rows - 0.2}z"/>
    <path class="line" d="M0 ${rows - goal}H${w}"/>${crates.join('')}${lines.join('')}<rect class="frame" width="${w}" height="${rows}" rx=".2"/></svg>`;
}

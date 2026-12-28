// Zeichnet das Spielfeld und übersetzt Tippen, Wischen und Tasten in Aktionen.

import { N, CELLS, STAR, CROSS, rowOf, colOf } from './engine.js';

const U = 100; // Feldgröße in SVG-Einheiten
const PAD = 5; // halbe Rahmenstärke

export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function thinLines() {
  let d = '';
  for (let k = 1; k < N; k++) d += `M0 ${k * U}H${N * U}M${k * U} 0V${N * U}`;
  return d;
}

function regionLines(regions) {
  let d = '';
  for (let i = 0; i < CELLS; i++) {
    const x = colOf(i) * U;
    const y = rowOf(i) * U;
    if (colOf(i) < N - 1 && regions[i] !== regions[i + 1]) d += `M${x + U} ${y}v${U}`;
    if (rowOf(i) < N - 1 && regions[i] !== regions[i + N]) d += `M${x} ${y + U}h${U}`;
  }
  return d;
}

/** Benachbarte Markierungen gleicher Farbe verschmelzen zu einer Fläche. */
function markShapes(marks, color) {
  const inset = 12;
  const size = U - 2 * inset;
  const same = (i) => marks[i] === color;
  let out = '';
  for (let i = 0; i < CELLS; i++) {
    if (!same(i)) continue;
    const x = colOf(i) * U + inset;
    const y = rowOf(i) * U + inset;
    out += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="16"/>`;
    const right = colOf(i) < N - 1 && same(i + 1);
    const down = rowOf(i) < N - 1 && same(i + N);
    if (right) out += `<rect x="${x + size / 2}" y="${y}" width="${U}" height="${size}"/>`;
    if (down) out += `<rect x="${x}" y="${y + size / 2}" width="${size}" height="${U}"/>`;
    if (right && down && same(i + N + 1)) {
      out += `<rect x="${x + size / 2}" y="${y + size / 2}" width="${U}" height="${U}"/>`;
    }
  }
  return out;
}

/** Kürzestes Netz zwischen allen Sternen, ergibt das Sternbild am Ende. */
export function constellation(stars) {
  const at = (i) => [colOf(i) + 0.5, rowOf(i) + 0.5];
  const dist = (a, b) => (at(a)[0] - at(b)[0]) ** 2 + (at(a)[1] - at(b)[1]) ** 2;
  const inside = [stars[0]];
  const outside = stars.slice(1);
  const edges = [];
  while (outside.length) {
    let best = null;
    for (const a of inside) {
      for (const b of outside) if (!best || dist(a, b) < best.d) best = { a, b, d: dist(a, b) };
    }
    edges.push([at(best.a), at(best.b)]);
    inside.push(best.b);
    outside.splice(outside.indexOf(best.b), 1);
  }
  return edges;
}

export function miniConstellation(stars) {
  const lines = constellation(stars)
    .map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`)
    .join('');
  const dots = stars.map((i) => `<circle cx="${colOf(i) + 0.5}" cy="${rowOf(i) + 0.5}" r=".42"/>`).join('');
  return `<svg class="mini" viewBox="0 0 ${N} ${N}" aria-hidden="true"><path d="${lines}"/>${dots}</svg>`;
}

export class Board {
  /**
   * on.down(cell), on.enter(cell), on.up(cell, moved), on.key(event, cell)
   */
  constructor(root, regions, on) {
    this.root = root;
    this.on = on;
    this.focus = 0;
    const box = `${-PAD} ${-PAD} ${N * U + 2 * PAD} ${N * U + 2 * PAD}`;
    root.innerHTML = `
      <svg class="layer under" viewBox="${box}" aria-hidden="true">
        <rect class="paper" width="${N * U}" height="${N * U}" rx="22"/>
        <g class="tints"></g>
        <g class="marks mark1"></g>
        <g class="marks mark2"></g>
        <path class="thin" d="${thinLines()}"/>
      </svg>
      <div class="cells" role="grid" aria-label="Spielfeld, 9 mal 9 Felder"></div>
      <svg class="layer over" viewBox="${box}" aria-hidden="true">
        <path class="thick" d="${regionLines(regions)}"/>
        <rect class="frame" width="${N * U}" height="${N * U}" rx="22"/>
        <g class="figure"></g>
      </svg>`;
    this.regions = regions;
    this.grid = root.querySelector('.cells');
    this.tints = root.querySelector('.tints');
    this.markLayers = [root.querySelector('.mark1'), root.querySelector('.mark2')];
    this.figure = root.querySelector('.figure');
    this.cells = [];
    for (let r = 0; r < N; r++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      for (let c = 0; c < N; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.setAttribute('role', 'gridcell');
        cell.tabIndex = r + c === 0 ? 0 : -1;
        cell.innerHTML =
          '<svg class="star" viewBox="0 0 24 24"><use href="#i-star"/></svg>' +
          '<svg class="cross" viewBox="0 0 24 24"><use href="#i-cross"/></svg>';
        row.append(cell);
        this.cells.push(cell);
      }
      this.grid.append(row);
    }
    this.listen();
  }

  cellAt(x, y) {
    const box = this.grid.getBoundingClientRect();
    const c = Math.floor(((x - box.left) / box.width) * N);
    const r = Math.floor(((y - box.top) / box.height) * N);
    return r >= 0 && r < N && c >= 0 && c < N ? r * N + c : -1;
  }

  listen() {
    let active = null;
    this.grid.addEventListener('pointerdown', (e) => {
      if (active) return;
      const cell = this.cellAt(e.clientX, e.clientY);
      if (cell < 0) return;
      e.preventDefault();
      this.grid.setPointerCapture(e.pointerId);
      active = { id: e.pointerId, last: cell, x: e.clientX, y: e.clientY, moved: false };
      this.setFocus(cell, false);
      this.on.down(cell, e.button === 2);
    });
    this.grid.addEventListener('pointermove', (e) => {
      if (!active || e.pointerId !== active.id) return;
      // Bei schnellem Wischen keine Felder überspringen.
      const steps = Math.ceil(Math.hypot(e.clientX - active.x, e.clientY - active.y) / 12) || 1;
      for (let s = 1; s <= steps; s++) {
        const cell = this.cellAt(
          active.x + ((e.clientX - active.x) * s) / steps,
          active.y + ((e.clientY - active.y) * s) / steps
        );
        if (cell >= 0 && cell !== active.last) {
          active.last = cell;
          active.moved = true;
          this.on.enter(cell);
        }
      }
      active.x = e.clientX;
      active.y = e.clientY;
    });
    const end = (e) => {
      if (!active || e.pointerId !== active.id) return;
      const { moved, last } = active;
      active = null;
      this.on.up(last, moved || e.type === 'pointercancel');
    };
    this.grid.addEventListener('pointerup', end);
    this.grid.addEventListener('pointercancel', end);
    this.grid.addEventListener('contextmenu', (e) => e.preventDefault());
    this.grid.addEventListener('keydown', (e) => {
      const move = { ArrowUp: -N, ArrowDown: N, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (move) {
        e.preventDefault();
        const next = this.focus + move;
        const sameRow = rowOf(next) === rowOf(this.focus);
        if (next >= 0 && next < CELLS && (Math.abs(move) === N || sameRow)) this.setFocus(next, true);
        return;
      }
      this.on.key(e, this.focus);
    });
  }

  setFocus(cell, visible) {
    this.cells[this.focus].tabIndex = -1;
    this.focus = cell;
    this.cells[cell].tabIndex = 0;
    this.cells[cell].focus({ preventScroll: true, focusVisible: visible });
  }

  /** shown: Brett inklusive automatischer X; auto: Menge dieser Felder. */
  update({ shown, auto, marks, errors, hint }) {
    for (let i = 0; i < CELLS; i++) {
      const state = shown[i] === STAR ? 'star' : shown[i] === CROSS ? 'cross' : 'empty';
      const cell = this.cells[i];
      if (cell.dataset.state !== state) cell.dataset.state = state;
      cell.classList.toggle('auto', auto.has(i));
      cell.classList.toggle('error', errors.has(i));
      cell.classList.toggle('target', !!hint && hint.targets.includes(i));
      cell.classList.toggle('wrong', !!hint?.wrong && hint.targets.includes(i));
      cell.classList.toggle('ghost', !!hint && hint.ghosts.includes(i));
      cell.classList.toggle('ghost-cross', !!hint && hint.crosses.includes(i));
      const what = { star: 'Stern', cross: 'X', empty: 'leer' }[state];
      const label =
        `Zeile ${rowOf(i) + 1}, Spalte ${colOf(i) + 1}, Region ${this.regions[i] + 1}: ${what}` +
        (marks[i] ? `, markiert ${marks[i] === 1 ? 'violett' : 'türkis'}` : '') +
        (errors.has(i) ? ', Regelverstoß' : '');
      if (cell.getAttribute('aria-label') !== label) cell.setAttribute('aria-label', label);
    }
    this.markLayers[0].innerHTML = markShapes(marks, 1);
    this.markLayers[1].innerHTML = markShapes(marks, 2);
    this.tints.innerHTML = hint
      ? hint.area
          .map((i) => `<rect x="${colOf(i) * U}" y="${rowOf(i) * U}" width="${U}" height="${U}"/>`)
          .join('')
      : '';
  }

  showFigure(stars, animate) {
    this.root.classList.add('solved');
    this.root.classList.toggle('celebrate', animate);
    this.figure.innerHTML = constellation(stars)
      .map(([a, b], k) => {
        const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const cut = 0.34 / len; // Linie endet vor dem Stern
        const p = (t) => `${(a[0] + (b[0] - a[0]) * t) * U} ${(a[1] + (b[1] - a[1]) * t) * U}`;
        return `<path pathLength="1" style="--k:${k}" d="M${p(cut)}L${p(1 - cut)}"/>`;
      })
      .join('');
    stars.forEach((i, k) => this.cells[i].style.setProperty('--k', k));
  }
}

/** Kleines Beispielbild für die Anleitung, z. B. figure(['*x.', 'xx.']). */
export function figure(rows, areas, highlight = []) {
  const h = rows.length;
  const w = rows[0].length;
  let lines = '';
  let glyphs = '';
  let tint = '';
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (c < w - 1 && areas[r][c] !== areas[r][c + 1]) lines += `M${c + 1} ${r}v1`;
      if (r < h - 1 && areas[r][c] !== areas[r + 1][c]) lines += `M${c} ${r + 1}h1`;
      if (highlight.includes(`${r}${c}`)) tint += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
      const ch = rows[r][c];
      if (ch === '*') glyphs += `<use class="star" href="#i-star" x="${c + 0.14}" y="${r + 0.14}" width=".72" height=".72"/>`;
      if (ch === 'x') glyphs += `<use class="cross" href="#i-cross" x="${c + 0.2}" y="${r + 0.2}" width=".6" height=".6"/>`;
    }
  }
  let thin = '';
  for (let r = 1; r < h; r++) thin += `M0 ${r}H${w}`;
  for (let c = 1; c < w; c++) thin += `M${c} 0V${h}`;
  return `<svg class="figure-svg" viewBox="-.06 -.06 ${w + 0.12} ${h + 0.12}" aria-hidden="true">
    <rect class="paper" width="${w}" height="${h}" rx=".2"/><g class="tints">${tint}</g>
    <path class="thin" d="${thin}"/>${glyphs}<path class="thick" d="${lines}"/>
    <rect class="frame" width="${w}" height="${h}" rx=".2"/></svg>`;
}

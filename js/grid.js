// Spielbrett für die quadratischen Rätsel neben dem Sternspiel: zwei
// Zeichenebenen, dazwischen ein Gitter aus Feldern, das Tippen, Wischen und
// Tasten weitergibt.

import { strokes } from './touch.js';

export const U = 100; // Feldgröße in SVG-Einheiten
const PAD = 5;

export class GridBoard {
  /**
   * gutter: Rand für Zahlen links und oben, in Feldern
   * on.down, on.enter, on.up wie in touch.js, dazu on.key(event, cell)
   */
  constructor(root, { n, gutter = 0, label, on }) {
    this.root = root;
    this.n = n;
    this.on = on;
    this.focus = 0;
    const from = -gutter * U - PAD;
    const size = (n + gutter) * U + 2 * PAD;
    const box = `${from} ${from} ${size} ${size}`;
    const share = (v) => `${(100 * v) / size}%`;
    root.style.setProperty('--gutter', share(gutter * U));
    root.innerHTML = `
      <svg class="layer under" viewBox="${box}" aria-hidden="true"><rect class="paper" width="${n * U}" height="${n * U}" rx="22"/><g></g></svg>
      <div class="cells" role="grid" aria-label="${label}" style="inset:${share(gutter * U + PAD)} ${share(PAD)} ${share(PAD)} ${share(gutter * U + PAD)}; --n:${n}"></div>
      <svg class="layer over" viewBox="${box}" aria-hidden="true"><g></g></svg>`;
    this.under = root.querySelector('.under g');
    this.over = root.querySelector('.over g');
    this.grid = root.querySelector('.cells');
    this.cells = [];
    for (let r = 0; r < n; r++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      for (let c = 0; c < n; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.setAttribute('role', 'gridcell');
        cell.tabIndex = r + c === 0 ? 0 : -1;
        row.append(cell);
        this.cells.push(cell);
      }
      this.grid.append(row);
    }
    this.listen();
  }

  /** Dünne Linien zwischen den Feldern; jede fünfte kann kräftiger sein. */
  static lines(n, every = 0) {
    let thin = '';
    let bold = '';
    for (let k = 1; k < n; k++) {
      const d = `M0 ${k * U}H${n * U}M${k * U} 0V${n * U}`;
      if (every && k % every === 0) bold += d;
      else thin += d;
    }
    return `<path class="thin" d="${thin}"/><path class="fifth" d="${bold}"/>`;
  }

  static frame(n) {
    return `<rect class="frame" width="${n * U}" height="${n * U}" rx="22"/>`;
  }

  listen() {
    strokes(this.grid, this.n, this.cells, {
      down: (cell, at) => {
        this.setFocus(cell, false);
        this.on.down(cell, at);
      },
      enter: (cell) => this.on.enter(cell),
      up: (cell, at) => this.on.up(cell, at),
    });
    this.grid.addEventListener('keydown', (e) => {
      const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (!move) {
        this.on.key(e, this.focus);
        return;
      }
      e.preventDefault();
      const r = Math.floor(this.focus / this.n) + move[0];
      const c = (this.focus % this.n) + move[1];
      if (r < 0 || r >= this.n || c < 0 || c >= this.n) return;
      const next = r * this.n + c;
      if (e.shiftKey) this.on.key(e, this.focus, next);
      this.setFocus(next, true);
    });
  }

  setFocus(cell, visible) {
    this.cells[this.focus].tabIndex = -1;
    this.focus = cell;
    this.cells[cell].tabIndex = 0;
    this.cells[cell].focus({ preventScroll: true, focusVisible: visible });
  }

  /** Klassen und Beschriftung eines Felds setzen, nur wenn sich etwas ändert. */
  setCell(i, className, label) {
    const cell = this.cells[i];
    if (cell.className !== className) cell.className = className;
    if (cell.getAttribute('aria-label') !== label) cell.setAttribute('aria-label', label);
  }
}

/** Quadrate einer Farbe als ein Pfad, damit zwischen Nachbarn keine Fugen bleiben. */
export const squares = (cells, n, unit = U) =>
  cells.map((i) => `M${(i % n) * unit} ${Math.floor(i / n) * unit}h${unit}v${unit}h${-unit}z`).join('');

/** Umriss einer Menge von Feldern */
export function outline(cells, n) {
  const inside = new Set(cells);
  let d = '';
  for (const i of inside) {
    const [x, y] = [(i % n) * U, Math.floor(i / n) * U];
    if (i < n || !inside.has(i - n)) d += `M${x} ${y}h${U}`;
    if (i >= n * (n - 1) || !inside.has(i + n)) d += `M${x} ${y + U}h${U}`;
    if (i % n === 0 || !inside.has(i - 1)) d += `M${x} ${y}v${U}`;
    if (i % n === n - 1 || !inside.has(i + 1)) d += `M${x + U} ${y}v${U}`;
  }
  return d;
}

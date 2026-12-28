// Spielbrett für die quadratischen Rätsel neben dem Sternspiel: zwei
// Zeichenebenen, dazwischen ein Gitter aus Feldern, das Tippen, Wischen und
// Tasten weitergibt.

export const U = 100; // Feldgröße in SVG-Einheiten
const PAD = 5;

export class GridBoard {
  /**
   * gutter: Rand für Zahlen links und oben, in Feldern
   * on.down(cell, { x, y, right }), on.enter(cell), on.up(cell, { x, y, moved }), on.key(event, cell)
   * x, y: Stelle im Feld, 0 bis 1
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

  spot(e) {
    const box = this.grid.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * this.n;
    const y = ((e.clientY - box.top) / box.height) * this.n;
    const [c, r] = [Math.floor(x), Math.floor(y)];
    const inside = r >= 0 && r < this.n && c >= 0 && c < this.n;
    return { cell: inside ? r * this.n + c : -1, x: x - c, y: y - r };
  }

  listen() {
    let active = null;
    this.grid.addEventListener('pointerdown', (e) => {
      if (active) return;
      const { cell, x, y } = this.spot(e);
      if (cell < 0) return;
      e.preventDefault();
      this.grid.setPointerCapture(e.pointerId);
      active = { id: e.pointerId, last: cell, x: e.clientX, y: e.clientY, moved: false };
      this.setFocus(cell, false);
      this.on.down(cell, { x, y, right: e.button === 2 });
    });
    this.grid.addEventListener('pointermove', (e) => {
      if (!active || e.pointerId !== active.id) return;
      // Bei schnellem Wischen keine Felder überspringen.
      const steps = Math.ceil(Math.hypot(e.clientX - active.x, e.clientY - active.y) / 6) || 1;
      for (let s = 1; s <= steps; s++) {
        const { cell } = this.spot({
          clientX: active.x + ((e.clientX - active.x) * s) / steps,
          clientY: active.y + ((e.clientY - active.y) * s) / steps,
        });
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
      const { x, y } = this.spot(e);
      this.on.up(last, { x, y, moved: moved || e.type === 'pointercancel' });
    };
    this.grid.addEventListener('pointerup', end);
    this.grid.addEventListener('pointercancel', end);
    this.grid.addEventListener('contextmenu', (e) => e.preventDefault());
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

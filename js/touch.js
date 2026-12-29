// Übersetzt Tippen, Wischen und das Drücken selbst in Felder. Beide Bretter nutzen das.

const DRIFT = 0.35; // so weit (in Feldern) darf der Finger beim Tippen verrutschen

/**
 * on.down(cell, { x, y, right }), on.enter(cell), on.up(cell, { x, y, moved })
 * x, y: Stelle im Feld, 0 bis 1
 */
export function strokes(grid, n, cells, on) {
  let active = null;

  const spot = (box, clientX, clientY) => {
    const x = ((clientX - box.left) / box.width) * n;
    const y = ((clientY - box.top) / box.height) * n;
    const [c, r] = [Math.floor(x), Math.floor(y)];
    const inside = r >= 0 && r < n && c >= 0 && c < n;
    return { cell: inside ? r * n + c : -1, x: x - c, y: y - r };
  };

  grid.addEventListener('pointerdown', (e) => {
    if (active) return;
    const box = grid.getBoundingClientRect();
    const { cell, x, y } = spot(box, e.clientX, e.clientY);
    if (cell < 0) return;
    e.preventDefault();
    grid.setPointerCapture(e.pointerId);
    active = { id: e.pointerId, box, last: cell, x: e.clientX, y: e.clientY, moved: false };
    cells[cell].dataset.pressed = '';
    on.down(cell, { x, y, right: e.button === 2 });
  });

  grid.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== active.id) return;
    const { box } = active;
    const way = Math.hypot(e.clientX - active.x, e.clientY - active.y);
    // Ein Tippen nahe am Rand rutscht leicht ins Nachbarfeld. Das ist noch kein Wischen.
    if (!active.moved && way < (box.width / n) * DRIFT) return;
    // Bei schnellem Wischen keine Felder überspringen.
    const steps = Math.ceil(way / 6) || 1;
    for (let s = 1; s <= steps; s++) {
      const { cell } = spot(
        box,
        active.x + ((e.clientX - active.x) * s) / steps,
        active.y + ((e.clientY - active.y) * s) / steps
      );
      if (cell < 0 || cell === active.last) continue;
      delete cells[active.last].dataset.pressed;
      active.last = cell;
      active.moved = true;
      on.enter(cell);
    }
    if (!active.moved) return;
    active.x = e.clientX;
    active.y = e.clientY;
  });

  const end = (e) => {
    if (!active || e.pointerId !== active.id) return;
    const { moved, last, box } = active;
    active = null;
    delete cells[last].dataset.pressed;
    const { x, y } = spot(box, e.clientX, e.clientY);
    on.up(last, { x, y, moved: moved || e.type === 'pointercancel' });
  };
  grid.addEventListener('pointerup', end);
  grid.addEventListener('pointercancel', end);
  grid.addEventListener('contextmenu', (e) => e.preventDefault());
}

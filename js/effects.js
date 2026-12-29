// Kurze Bewegungen auf dem Brett. Sie liegen über den Feldern, halten nie einen
// Zug auf und verschwinden von selbst.

const calm = matchMedia('(prefers-reduced-motion: reduce)');

function play(cell, className, frames, options) {
  if (calm.matches || !cell) return;
  const mark = document.createElement('i');
  mark.className = `fx ${className}`;
  cell.append(mark);
  const done = () => mark.remove();
  mark.animate(frames, { fill: 'both', ...options }).finished.then(done, done);
}

/** Ein Ring läuft vom Feld weg. */
export const ring = (cell) =>
  play(cell, 'ring', [
    { transform: 'scale(.45)', opacity: 1 },
    { transform: 'scale(1.55)', opacity: 0 },
  ], { duration: 380, easing: 'cubic-bezier(.15,.7,.3,1)' });

/** Die Füllung wächst aus der Mitte des Felds. */
export const grow = (cell) =>
  play(cell, 'grow', [{ borderWidth: `${cell.clientWidth * 0.36}px` }, { borderWidth: '0px' }], {
    duration: 150,
    easing: 'ease-out',
  });

/** Eine Welle läuft durch fertige Reihen und Flächen, los geht es beim letzten Zug. */
export function wave(cells, list, n, origin) {
  const far = (i) => Math.hypot((i % n) - (origin % n), Math.floor(i / n) - Math.floor(origin / n));
  for (const i of new Set(list)) {
    play(cells[i], 'glow', [{ opacity: 0 }, { opacity: 0.85, offset: 0.3 }, { opacity: 0 }], {
      duration: 420,
      delay: far(i) * 34,
      easing: 'ease-out',
    });
  }
}

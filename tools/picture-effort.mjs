// Wie schwer ist ein „Fernrohr“-Bild? Die Größe allein sagt wenig: Auch ein großes
// Bild kann sich von selbst ergeben.
//
// Gezählt wird, wie viel man absuchen muss. Helfen von N offenen Reihen gerade K weiter,
// findet man die erste davon im Schnitt nach (N + 1) / (K + 1) Blicken. Reihen mit vielen
// Zahlen kosten mehr. Danach wird die ergiebigste Reihe ausgefüllt (bei Gleichstand alle davon,
// damit ein gespiegeltes Bild gleich schwer bleibt), und es geht von vorn los.

import { OPEN, lineCells, squeeze } from '../js/games/picture.js';

export function effort({ n, clues }) {
  const state = new Array(n * n).fill(OPEN);
  let sum = 0;
  for (;;) {
    let open = 0;
    let cost = 0;
    let useful = 0;
    let most = 0;
    let ties = 0;
    let best = [];
    for (let k = 0; k < 2 * n; k++) {
      const cells = lineCells(n, k);
      const line = cells.map((i) => state[i]);
      if (!line.includes(OPEN)) continue;
      open++;
      cost += 1 + clues[k].length / 2;
      const known = squeeze(clues[k], line);
      const fresh = cells.flatMap((i, p) => (line[p] === OPEN && known[p] !== OPEN ? [[i, known[p]]] : []));
      if (fresh.length) useful++;
      if (fresh.length > most) {
        most = fresh.length;
        ties = 0;
        best = [];
      }
      if (most && fresh.length === most) {
        ties++;
        best.push(...fresh);
      }
    }
    if (!open) return sum;
    if (!useful) return Infinity; // nicht ohne Raten lösbar
    sum += (ties * ((open + 1) / (useful + 1)) * cost) / open;
    for (const [i, value] of best) state[i] = value;
  }
}

/** Aufwand je Stufe von–bis. Die Stufen überschneiden sich nicht. */
export const EFFORT = { leicht: [20, 45], mittel: [45, 80], schwer: [80, 130], experte: [130, 420] };

export const fits = (level, puzzle) => {
  const work = effort(puzzle);
  return work >= EFFORT[level][0] && work < EFFORT[level][1];
};

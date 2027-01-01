// Wählt die Bilder für „Fernrohr“ nach ihrem Aufwand: node tools/pick-pictures.mjs <vorschläge.json>
// Die Vorschläge macht tools/pictures.py.
//
// Nummern und Tage sollen bleiben, wie sie sind. Darum steht jedes passende Bild weiter an
// seinem Platz. Passt es nicht, kommt dort möglichst dasselbe Motiv mit anderer Grenze
// zwischen hell und dunkel hin, sonst ein anderes.

import { readFileSync, writeFileSync } from 'node:fs';
import { B64 } from '../js/code.js';
import { SIZES, decode } from '../js/games/picture.js';
import pool from '../js/games/picture-pool.js';
import { fits } from './picture-effort.mjs';

const PAIRS = [['leicht', 'mittel'], ['schwer', 'experte']]; // jedes Motiv höchstens einmal klein und einmal groß
// Sehr ähnliche Motive nicht zu oft: Herzen und jede Art von Gesichtern
const limitOf = (sub) => (sub === 'heart' || (/face/.test(sub) && !/^(cat|monkey)-face$/.test(sub)) ? 5 : Infinity);

/** Name und Farben ohne die Angabe, was gefüllt ist: daran erkennt man das Motiv wieder. */
function motif(entry) {
  const cut = entry.lastIndexOf('|') + 1;
  const start = cut + 1 + 4 * B64.indexOf(entry[cut]);
  return entry.slice(0, start) + [...entry.slice(start)].map((ch) => B64[B64.indexOf(ch) & 31]).join('');
}

const works = new Map();
const fitting = (level, entry) => {
  if (!works.has(entry)) works.set(entry, fits(level, decode(entry, SIZES[level])));
  return works.get(entry);
};

const files = new Map(); // Bilddatei → { sub, leicht: [Rätsel], … }
const origin = new Map(); // Stufe und Motiv → Bilddatei
for (const { level, file, sub, label, code } of JSON.parse(readFileSync(process.argv[2]))) {
  const entry = `${label}|${code}`;
  if (!files.has(file)) files.set(file, { sub });
  const source = files.get(file);
  (source[level] ??= []).push(entry);
  origin.set(level + motif(entry), file);
}
/** Ansehnlichstes passendes Rätsel aus einer Bilddatei; die Vorschläge sind schon so sortiert. */
const best = (level, file) => files.get(file)[level]?.find((entry) => fitting(level, entry));

const out = {};
for (const pair of PAIRS) {
  const used = new Set();
  const empty = [];
  let same = 0;
  for (const level of pair) {
    out[level] = pool[level].map((entry, i) => {
      const file = origin.get(level + motif(entry));
      const next = fitting(level, entry) ? entry : best(level, file);
      if (!next) {
        empty.push({ level, i });
        return null;
      }
      if (next !== entry) same++;
      used.add(file);
      return next;
    });
  }
  const count = {};
  for (const file of used) count[files.get(file)?.sub] = (count[files.get(file)?.sub] || 0) + 1;
  const free = [...files.keys()].filter((file) => {
    const { sub } = files.get(file);
    if (used.has(file) || (count[sub] || 0) >= limitOf(sub) || !pair.some((level) => best(level, file))) return false;
    count[sub] = (count[sub] || 0) + 1;
    return true;
  });
  // Plätze und Motive so zuordnen, dass möglichst viele aufgehen
  const taken = new Map();
  const assign = (slot, seen) => {
    for (const file of free) {
      if (seen.has(file) || !best(slot.level, file)) continue;
      seen.add(file);
      if (!taken.has(file) || assign(taken.get(file), seen)) {
        taken.set(file, slot);
        return true;
      }
    }
    return false;
  };
  const open = empty.filter((slot) => !assign(slot, new Set()));
  for (const [file, { level, i }] of taken) out[level][i] = best(level, file);
  console.log(pair.join(' und '), { gleichesMotiv: same, anderesMotiv: taken.size, offen: open.length, motiveFrei: free.length });
  if (open.length) process.exitCode = 1;
}

if (!process.exitCode) {
  const body = Object.entries(out).map(([level, list]) => `  ${level}: [\n${list.map((e) => `    ${JSON.stringify(e)},`).join('\n')}\n  ],`);
  writeFileSync(
    new URL('../js/games/picture-pool.js', import.meta.url),
    `// Erzeugt mit tools/pictures.py und tools/pick-pictures.mjs. Motive aus Noto Emoji (Google, Apache-Lizenz 2.0), stark verkleinert.\nexport default {\n${body.join('\n')}\n};\n`
  );
}

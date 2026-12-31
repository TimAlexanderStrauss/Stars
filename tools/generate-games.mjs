// Füllt die Vorräte der weiteren Spiele: node tools/generate-games.mjs orbit|daynight|cargo [Anzahl je Stufe]
// Die Bilder für „Fernrohr“ entstehen mit tools/pictures.py.

import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import * as orbit from '../js/games/orbit.js';
import * as daynight from '../js/games/daynight.js';
import * as cargo from '../js/games/cargo.js';
import { makeOrbit } from './orbit-maker.mjs';
import { makeDayNight } from './daynight-maker.mjs';
import { makeCargo } from './cargo-maker.mjs';
import { makeRandom } from './generator.mjs';

const LEVELS = ['leicht', 'mittel', 'schwer', 'experte'];
const GAMES = {
  orbit: { make: makeOrbit, encode: orbit.encode },
  daynight: { make: makeDayNight, encode: daynight.encode },
  cargo: { make: makeCargo, encode: cargo.encode, gap: ' ' }, // verschieden lang, darum mit Lücke dazwischen
};

if (!isMainThread) {
  const { name, seed } = workerData;
  const rnd = makeRandom(seed);
  let level = 'experte';
  parentPort.on('message', (next) => {
    if (!next) process.exit();
    level = next;
    let made = null;
    while (!made) made = GAMES[name].make(level, rnd);
    parentPort.postMessage({ level, code: GAMES[name].encode(made.puzzle) });
  });
} else {
  const name = process.argv[2];
  const perLevel = Number(process.argv[3]) || 160;
  const pools = Object.fromEntries(LEVELS.map((l) => [l, new Set()]));
  const open = () => LEVELS.filter((l) => pools[l].size < perLevel).at(-1);
  const save = () => {
    const body = LEVELS.map((l) => `  ${l}:\n    '${[...pools[l]].join(GAMES[name].gap || '')}',`).join('\n');
    writeFileSync(
      new URL(`../js/games/${name}-pool.js`, import.meta.url),
      `// Erzeugt mit tools/generate-games.mjs, siehe decode() in ${name}.js.\nexport default {\n${body}\n};\n`
    );
  };
  let running = 0;
  for (let i = 0; i < availableParallelism(); i++) {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { name, seed: Date.now() + i * 7919 } });
    running++;
    worker.on('message', ({ level, code }) => {
      if (pools[level].size < perLevel) pools[level].add(code);
      const next = open();
      worker.postMessage(next);
      if (!next && !--running) save();
    });
    worker.postMessage(open());
  }
  const ticker = setInterval(() => {
    console.log(LEVELS.map((l) => pools[l].size).join(' / '));
    if (!open()) clearInterval(ticker);
  }, 5000);
}

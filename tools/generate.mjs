// Füllt js/puzzles.js: node tools/generate.mjs [Anzahl je Stufe]
// Jedes Rätsel hat genau eine Lösung und ist rein logisch lösbar.

import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { N, LEVELS, encode, grade, levelOf, transform } from '../js/engine.js';
import { makePuzzle, makeRandom } from './generator.mjs';

const MAX_REGION = 22;

function canonical(regions) {
  const codes = [];
  for (let t = 0; t < 8; t++) codes.push(encode(transform(regions, t)));
  return codes.sort()[0];
}

if (!isMainThread) {
  const rnd = makeRandom(workerData.seed);
  for (;;) {
    const regions = makePuzzle(rnd);
    if (!regions) continue;
    const sizes = new Array(N).fill(0);
    for (const r of regions) sizes[r]++;
    if (Math.max(...sizes) > MAX_REGION) continue;
    const level = levelOf(grade(regions));
    if (level >= 0) parentPort.postMessage({ level, code: encode(regions), key: canonical(regions) });
  }
}

const perLevel = Number(process.argv[2]) || 1200;
const pools = LEVELS.map(() => []);
const seen = new Set();
const workers = Array.from({ length: availableParallelism() }, (_, i) => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { seed: Date.now() + i * 7919 } });
  w.on('message', ({ level, code, key }) => {
    if (pools[level].length >= perLevel || seen.has(key)) return;
    seen.add(key);
    pools[level].push(code);
    if (pools.every((p) => p.length >= perLevel)) finish();
  });
  return w;
});
const ticker = setInterval(() => console.log(pools.map((p) => p.length).join(' / ')), 10000);

function finish() {
  clearInterval(ticker);
  for (const w of workers) w.terminate();
  const body = LEVELS.map((name, i) => `  ${name}:\n    '${pools[i].join('')}',`).join('\n');
  writeFileSync(
    new URL('../js/puzzles.js', import.meta.url),
    `// Erzeugt mit tools/generate.mjs. 24 Zeichen je Rätsel, siehe decode() in engine.js.\n` +
      `export const CODE_LENGTH = 24;\nexport const POOLS = {\n${body}\n};\n`
  );
  console.log('fertig:', pools.map((p) => p.length).join(' / '));
}

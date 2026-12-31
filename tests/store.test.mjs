import test from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = new Proxy(
  {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => void memory.set(k, String(v)),
    removeItem: (k) => void memory.delete(k),
  },
  { ownKeys: () => [...memory.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }
);
const store = await import('../js/store.js');
const { hrefOf, makeId, parseId } = await import('../js/ids.js');

const board = '.'.repeat(80) + '*' + '0'.repeat(81);
const stars = Array.from({ length: 18 }, (_, i) => i);
const put = (key, value) => memory.set(`stars.${key}`, JSON.stringify(value));

test('zwei Geräte werden verlustfrei zusammengeführt', () => {
  put('progress.leicht', { current: 4, solved: [1, 2, 3], best: 90, at: 50 });
  put('game.leicht-4', { board, undo: [board], seconds: 10, hints: 0, at: 50 });
  put('game.leicht-1', { stars, seconds: 90, hints: 0, at: 10 });
  put('settings', { theme: 'dark' });
  const ipad = store.exportAll();
  assert.doesNotMatch(ipad, /settings/);

  memory.clear();
  put('progress.leicht', { current: 7, solved: [1, 6], best: 70, at: 80 });
  put('game.leicht-1', { board, undo: [], seconds: 5, hints: 0, at: 99 });
  put('game.leicht-7', { board, undo: [], seconds: 33, hints: 0, at: 80 });
  assert.equal(store.importAll(ipad), true);

  const p = store.loadProgress('leicht');
  assert.deepEqual([...p.solved].sort(), [1, 2, 3, 6]);
  assert.equal(p.best, 70);
  assert.equal(p.current, 7);
  assert.ok(store.loadGame('leicht-1').stars, 'gelöst schlägt angefangen');
  assert.equal(store.loadGame('leicht-4').seconds, 10);
  assert.equal(store.loadGame('leicht-7').seconds, 33);
});

test('kaputte oder fremde Dateien ändern nichts', () => {
  memory.clear();
  assert.equal(store.importAll('kein json'), false);
  assert.equal(store.importAll('{"app":"anders","data":{}}'), false);
  store.importAll(JSON.stringify({
    app: 'stars',
    data: {
      settings: { theme: 'x' },
      'game.leicht-1': { board: '<img onerror=alert(1)>', seconds: 1 },
      'game.<b>': { board },
      'progress.leicht': { solved: ['<b>', 2], best: '<b>' },
    },
  }));
  assert.deepEqual([...memory.keys()], ['stars.progress.leicht']);
  assert.deepEqual(store.loadProgress('leicht'), { current: 0, solved: [2], best: 0, at: 0 });
});

test('der jüngste Zug entscheidet, die erste Lösung zählt', () => {
  const a = { board, undo: [], seconds: 40, hints: 0, at: 100 };
  const b = { board, undo: [], seconds: 90, hints: 0, at: 90 };
  assert.equal(store.mergeGame(a, b).seconds, 40);
  assert.equal(store.mergeGame(a, { ...b, at: 100 }).seconds, 90);
  const first = { stars, seconds: 300, hints: 1, first: [300, 1], at: 10 };
  const again = { stars, seconds: 20, hints: 0, first: [20, 0], at: 99 };
  assert.deepEqual(store.mergeGame(again, first).first, [300, 1]);
  assert.deepEqual(store.mergeGame(first, again).first, [300, 1]);
});

test('zwei Geräte sehen nach dem Abgleich denselben Text', () => {
  memory.clear();
  put('game.tag-2026-12-28', { stars, seconds: 9, hints: 2, first: [9, 2], at: 5 });
  put('progress.mittel', { current: 2, solved: [3, 1], best: 9, at: 5 });
  const a = store.exportAll(false);
  memory.clear();
  put('progress.mittel', { current: 1, solved: [2], best: 0, at: 1 });
  store.importAll(a);
  const b = store.exportAll(false);
  store.importAll(b);
  assert.equal(store.exportAll(false), b);
  assert.deepEqual(store.results(), { 'tag-2026-12-28': [9, 2] });
});

test('Zeiten von Freunden: Unsinn wird aussortiert', () => {
  const text = JSON.stringify({ 'leicht-3': [50, 1], 'tag-2026-12-28': [9, 0], '../x': [1, 1], 'mittel-2': 'x', 'schwer-1': ['a', -3] });
  assert.deepEqual(store.cleanResults(text), { 'leicht-3': [50, 1], 'tag-2026-12-28': [9, 0], 'schwer-1': [0, 0] });
  assert.deepEqual(store.cleanResults('kaputt'), {});
  assert.deepEqual(store.cleanResults(undefined), {});
});

test('Kennungen führen eindeutig zu Spiel, Stufe und Adresse', () => {
  for (const [id, href] of [
    ['leicht-12', '#/leicht/12'],
    ['tag-2026-12-28', '#/tag/2026-12-28'],
    ['bahn.leicht-12', '#/bahn/leicht/12'],
    ['bild.tag-2026-12-28', '#/bild/tag/2026-12-28'],
    ['fracht.experte-7', '#/fracht/experte/7'],
  ]) {
    const { game, kind, value } = parseId(id);
    assert.equal(makeId(game, kind, value), id);
    assert.equal(hrefOf(id), href);
  }
  for (const bad of ['stern.leicht-1', 'bahn-leicht-1', 'foo.leicht-1', 'bahn.leicht-', 'bahn.tag-1']) assert.equal(parseId(bad), null);
});

test('neue Spiele: Zwischenstände und Lösungen überstehen Sichern und Laden', () => {
  memory.clear();
  const half = { board: '1'.padEnd(60, '0'), undo: ['0'.repeat(60)], seconds: 12, hints: 1, at: 7 };
  put('game.bahn.leicht-1', half);
  put('game.tagnacht.experte-3', { stars: 1, seconds: 80, hints: 0, first: [80, 0], at: 8 });
  put('game.bild.tag-2026-12-28', { stars: 1, seconds: 70, hints: 0, first: [70, 0], at: 8 });
  put('progress.tagnacht.experte', { current: 3, solved: [3], best: 80, at: 8 });
  const file = store.exportAll();
  memory.clear();
  put('game.leicht-1', { board, undo: [], seconds: 5, hints: 0, at: 99 });
  assert.equal(store.importAll(file), true);
  assert.equal(store.loadGame('bahn.leicht-1').board, half.board);
  assert.equal(store.loadGame('leicht-1').seconds, 5, 'gleiche Nummer, anderes Spiel');
  assert.deepEqual([...store.loadProgress('tagnacht.experte').solved], [3]);
  assert.deepEqual([...store.loadProgress('experte').solved], []);
  assert.deepEqual(store.results(), { 'tagnacht.experte-3': [80, 0], 'bild.tag-2026-12-28': [70, 0] });
});

test('Frachtraum: Zwischenstand und kleinste Zugzahl bleiben erhalten', () => {
  memory.clear();
  const half = { board: '03AKBx-_', undo: ['02AKBx-A'], seconds: 12, hints: 0, at: 7 };
  put('game.fracht.leicht-1', half);
  put('game.fracht.leicht-2', { stars: 1, seconds: 80, hints: 0, first: [80, 0], moves: 6, at: 8 });
  put('game.fracht.leicht-3', { board: '03<b>', seconds: 1 });
  put('game.bahn.leicht-1', { board: '1'.repeat(60), undo: ['0'.repeat(60)], seconds: 1, hints: 0, at: 1 });
  const file = store.exportAll(false);
  assert.equal(JSON.parse(file).data['game.bahn.leicht-1'].undo, undefined);
  memory.clear();
  put('game.fracht.leicht-2', { stars: 1, seconds: 20, hints: 0, first: [20, 0], moves: 4, at: 20 });
  assert.equal(store.importAll(file), true);
  assert.equal(store.loadGame('fracht.leicht-1').board, half.board);
  assert.deepEqual(store.loadGame('fracht.leicht-1').undo, half.undo);
  assert.equal(store.loadGame('fracht.leicht-2').moves, 4);
  assert.deepEqual(store.loadGame('fracht.leicht-2').first, [80, 0]);
  assert.equal(store.loadGame('fracht.leicht-3'), null);
});

test('Frachtraum: Züge des ersten Versuchs zählen im Vergleich', async () => {
  memory.clear();
  put('game.fracht.leicht-1', { stars: 1, seconds: 80, hints: 0, first: [80, 0, 7], moves: 4, at: 8 });
  put('game.fracht.leicht-2', { stars: 1, seconds: 50, hints: 1, first: [50, 1], moves: 5, at: 8 });
  put('game.fracht.leicht-3', { stars: 1, seconds: 20, hints: 0, first: [90, 0], moves: 3, at: 8 });
  put('game.bahn.leicht-1', { stars: 1, seconds: 60, hints: 0, first: [60, 0], at: 8 });
  const file = store.exportAll();
  memory.clear();
  store.importAll(file);
  const all = store.results();
  assert.deepEqual(all, { 'bahn.leicht-1': [60, 0], 'fracht.leicht-1': [80, 0, 7], 'fracht.leicht-2': [50, 1, 5], 'fracht.leicht-3': [90, 0] });
  assert.deepEqual(store.cleanResults(JSON.stringify(all)), all);
  assert.deepEqual(store.cleanResults('{"fracht.leicht-1":[5,0,"<b>"]}'), { 'fracht.leicht-1': [5, 0] });

  globalThis.location ??= { origin: '', pathname: '/', hash: '' };
  const { score } = await import('../js/friends.js');
  const order = [[300, 0, 6], [20, 0, 7], [90, 0, 7], [5, 0], [5, 1, 6], [1, 2, 6]];
  assert.deepEqual([...order].reverse().sort((a, b) => score(a) - score(b)), order);
  assert.ok(score([59, 0]) < score([60, 0]) && score([9999, 0]) < score([1, 1]));
});

test('neue Spiele: fremde Inhalte werden verworfen', () => {
  memory.clear();
  const data = {
    'game.bahn.leicht-1': { board: '3'.repeat(60) },
    'game.bild.leicht-1': { board: '1'.repeat(63) },
    'game.tagnacht.leicht-1': { stars },
    'game.leicht-1': { stars: 1 },
    'game.foo.leicht-1': { stars: 1 },
    'progress.foo.leicht': { solved: [1] },
  };
  store.importAll(JSON.stringify({ app: 'stars', data }));
  assert.deepEqual([...memory.keys()], []);
});

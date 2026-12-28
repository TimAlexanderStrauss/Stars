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
  assert.deepEqual(store.dailyResults(), { '2026-12-28': [9, 2] });
});

test('Profil: neuerer Name gewinnt, der Code bleibt, Unsinn wird ignoriert', () => {
  memory.clear();
  store.saveProfile({ code: 'A', name: 'Alt', round: '' }, 10);
  store.mergeProfile({ name: 'Neu', round: 'ABCDE01234', at: 20 });
  assert.deepEqual(store.loadProfile(), { code: 'A', name: 'Neu', round: 'ABCDE01234', at: 20 });
  store.mergeProfile({ name: 'X', round: '../saves', at: 30 });
  store.mergeProfile({ name: 5, round: '', at: 30 });
  store.mergeProfile(undefined);
  assert.equal(store.loadProfile().name, 'Neu');
});

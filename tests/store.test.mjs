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

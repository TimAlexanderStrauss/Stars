// Spielstände, Einstellungen und Anmeldung, gespeichert in diesem Browser.

import { GAME_KEYS, LEVELS, parseId, progressName } from './ids.js';

const PREFIX = 'stars.';

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** Gibt false zurück, wenn der Browser nichts speichern lässt. */
function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const settings = {
  theme: 'auto',
  autoCross: false,
  showErrors: true,
  showTimer: true,
  sound: true,
  installTip: true,
  ...read('settings', {}),
};

export const saveSettings = () => write('settings', settings);

/**
 * Ein Spielstand kann beides enthalten:
 *   stars         das Rätsel wurde (irgendwann) gelöst; im Sternspiel stehen hier die Sterne, sonst 1
 *   first         Zeit und Tipps der ersten Lösung, im Frachtraum auch die Züge; zählt im Vergleich mit Freunden
 *   moves         kleinste Zahl an Zügen bis zur Lösung, nur im Frachtraum
 *   board, undo   ein Zwischenstand, auch beim erneuten Spielen
 *   at            letzter Zug; entscheidet, welches Gerät den neueren Stand hat
 */
export const loadGame = (id) => read(`game.${id}`, null);
export const saveGame = (id, game) => write(`game.${id}`, game);
export const isOpen = (game) => !!game?.board && !game.stars;

/** Je Spiel und Stufe (progressName): zuletzt geöffnete Nummer, gelöste Nummern und Bestzeit. */
export function loadProgress(name) {
  return { current: 0, solved: [], best: 0, at: 0, ...read(`progress.${name}`, {}) };
}
export const saveProgress = (name, p) => write(`progress.${name}`, { ...p, at: Date.now() });

/** Zuletzt gespieltes, noch offenes Rätsel, egal auf welchem Gerät. */
export function lastOpen() {
  let best = null;
  for (const [id, game] of allGames()) {
    if (parseId(id) && isOpen(game) && (!best || (game.at || 0) > (best.game.at || 0))) best = { id, game };
  }
  return best;
}

function allGames() {
  const start = `${PREFIX}game.`;
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(start))
    .map((key) => [key.slice(start.length), read(key.slice(PREFIX.length), null)]);
}

const byName = ([a], [b]) => (a < b ? -1 : 1);

function firstTry({ first, seconds, hints, moves }) {
  const [time, tips, known] = first || [seconds, hints];
  // Die ersten Lösungen im Frachtraum kannten die Züge noch nicht. Nur einmal gespielt, sind es die gespeicherten.
  const count = known || (time === seconds && moves);
  return count ? [time, tips, count] : [time, tips];
}

/** Alle gelösten Rätsel: { 'tag-2026-12-28': [Sekunden, Tipps], 'fracht.leicht-12': [Sekunden, Tipps, Züge], … } */
export function results() {
  return Object.fromEntries(
    allGames()
      .filter(([id, game]) => game?.stars && parseId(id))
      .map(([id, game]) => [id, firstTry(game)])
      .sort(byName)
      .slice(-7000)
  );
}

/** Zeiten eines Freundes kommen von außen: nur übernehmen, was passt. */
export function cleanResults(text) {
  try {
    return Object.fromEntries(
      Object.entries(JSON.parse(text))
        .filter(([id, value]) => parseId(id) && Array.isArray(value))
        .map(([id, value]) => [id, [count(value[0]), count(value[1]), ...(count(value[2]) ? [value[2]] : [])]])
    );
  } catch {
    return {};
  }
}

// Konto: { uid, email, refresh }. Ohne refresh ist die Anmeldung abgelaufen,
// der Spielstand auf dem Gerät gehört aber weiter zu diesem Konto.
export const loadSession = () => read('session', null);
export const saveSession = (session) => write('session', session);

/** Eigener Name und Freundescode */
export const loadMe = () => ({ name: '', code: '', ...read('me', {}) });
export const saveMe = (me) => write('me', me);

/** [{ id, uid, name, state: 'friend' | 'sent' | 'received', results }] */
export const loadFriends = () => read('friends', null) || [];
export const saveFriends = (list) => write('friends', list);

// Was wir zu Google mitgeschickt haben; gilt für genau eine Rückkehr.
export const saveReturn = (value) => write('return', value);
export function takeReturn() {
  const value = read('return', null);
  localStorage.removeItem(`${PREFIX}return`);
  return value;
}

/** Freundescode aus einem Einladungslink, bis er benutzt wurde. */
export const loadInvite = () => read('invite', '');
export const saveInvite = (code) => write('invite', code);

const isData = (key) => key.startsWith(PREFIX) && key !== `${PREFIX}settings`;

export function clearAll() {
  for (const key of Object.keys(localStorage)) if (isData(key)) localStorage.removeItem(key);
}

// ---------------------------------------------------------------------------
// Sichern und auf ein anderes Gerät übertragen
// ---------------------------------------------------------------------------

const gameId = (name) => (name.startsWith('game.') && parseId(name.slice(5)) ? name.slice(5) : null);
const PROGRESS = new Set(GAME_KEYS.flatMap((game) => LEVELS.map((level) => `progress.${progressName(game, level)}`)));

// So sieht ein gespeichertes Brett in den einzelnen Spielen aus.
const BOARDS = {
  stern: /^[.*x]{81}[012]{81}$/,
  tagnacht: /^(?:[012]{36}|[012]{49}|[012]{64}|[012]{81})$/,
  bahn: /^(?:[012]{60}|[012]{84}|[012]{112}|[012]{144})$/,
  bild: /^(?:[012]{64}|[012]{100}|[012]{144}|[012]{225})$/,
  fracht: /^[0-9a-z]{2}[\w-]{4,9}$/,
};

const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);

// Eine geladene Datei kann beschädigt sein: nur übernehmen, was passt.
function cleanGame(id, g) {
  const { game } = parseId(id);
  const board = BOARDS[game];
  const out = { seconds: count(g?.seconds), hints: count(g?.hints), at: count(g?.at) };
  const okStars =
    game === 'stern'
      ? Array.isArray(g?.stars) && g.stars.length === 18 && g.stars.every((i) => Number.isInteger(i) && i >= 0 && i < 81)
      : g?.stars === 1;
  if (okStars) {
    out.stars = g.stars;
    if (count(g.moves)) out.moves = g.moves;
    if (Array.isArray(g.first) && (g.first.length === 2 || g.first.length === 3)) out.first = g.first.map(count);
  }
  if (board.test(g?.board)) {
    out.board = g.board;
    out.undo = Array.isArray(g.undo) ? g.undo.filter((u) => board.test(u)) : [];
  }
  return out.stars || out.board ? out : null;
}

function cleanProgress(p) {
  const solved = Array.isArray(p?.solved) ? p.solved.filter((n) => Number.isSafeInteger(n) && n > 0) : [];
  solved.sort((a, b) => a - b);
  return { current: count(p?.current), solved, best: count(p?.best), at: count(p?.at) };
}

/** Gelöst schlägt angefangen, sonst gilt der Stand mit dem jüngsten Zug. */
export function mergeGame(a, b) {
  if (!a || !b) return a || b;
  if (!!a.stars !== !!b.stars) return a.stars ? a : b;
  const [newer, older] = (b.at || 0) > (a.at || 0) ? [b, a] : [a, b];
  const out = { ...newer };
  if (a.stars) {
    out.first = older.first || newer.first || [older.seconds, older.hints];
    if (a.moves || b.moves) out.moves = Math.min(a.moves || Infinity, b.moves || Infinity);
  } else if (a.at === b.at) {
    out.seconds = Math.max(a.seconds, b.seconds);
  }
  return out;
}

export function mergeProgress(a, b) {
  const newer = (b.at || 0) > (a.at || 0) ? b : a;
  const times = [a.best, b.best].filter(Boolean);
  return {
    current: newer.current,
    solved: [...new Set([...a.solved, ...b.solved])].sort((x, y) => x - y),
    best: times.length ? Math.min(...times) : 0,
    at: newer.at,
  };
}

/** Immer gleich sortiert, damit sich zwei Fassungen als Text vergleichen lassen. */
export function exportAll(withUndo = true) {
  const data = {};
  for (const key of Object.keys(localStorage).sort()) {
    const name = key.slice(PREFIX.length);
    if (gameId(name)) {
      const game = cleanGame(gameId(name), read(name, null));
      if (!game) continue;
      // Im Frachtraum führt oft nur „Zurück“ weiter. Der Verlauf ist kurz, darum kommt er immer mit.
      if (!withUndo && parseId(gameId(name)).game !== 'fracht') delete game.undo;
      data[name] = game;
    } else if (PROGRESS.has(name)) {
      data[name] = cleanProgress(read(name, null));
    }
  }
  return JSON.stringify({ app: 'stars', version: 1, data });
}

/** Führt eine Sicherung mit dem Stand dieses Geräts zusammen. */
export function importAll(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return false;
  }
  if (file?.app !== 'stars' || typeof file.data !== 'object' || !file.data) return false;
  let ok = true;
  for (const [name, value] of Object.entries(file.data)) {
    if (gameId(name)) {
      const game = cleanGame(gameId(name), value);
      if (game) ok = write(name, mergeGame(read(name, null), game)) && ok;
    } else if (PROGRESS.has(name)) {
      ok = write(name, mergeProgress(loadProgress(name.slice('progress.'.length)), cleanProgress(value))) && ok;
    }
  }
  return ok;
}

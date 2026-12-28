// Spielstände und Einstellungen, alles nur lokal in diesem Browser.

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
  installTip: true,
  ...read('settings', {}),
};

export const saveSettings = () => write('settings', settings);

/**
 * Ein Spielstand kann beides enthalten:
 *   stars         das Rätsel wurde (irgendwann) gelöst
 *   first         Zeit und Tipps der ersten Lösung, zählt für die Runde
 *   board, undo   ein Zwischenstand, auch beim erneuten Spielen
 *   at            letzter Zug; entscheidet, welches Gerät den neueren Stand hat
 */
export const loadGame = (id) => read(`game.${id}`, null);
export const saveGame = (id, game) => write(`game.${id}`, game);
export const isOpen = (game) => !!game?.board && !game.stars;

/** Je Stufe: zuletzt geöffnete Nummer, gelöste Nummern und Bestzeit. */
export function loadProgress(level) {
  return { current: 0, solved: [], best: 0, at: 0, ...read(`progress.${level}`, {}) };
}
export const saveProgress = (level, p) => write(`progress.${level}`, { ...p, at: Date.now() });

/** Zuletzt gespieltes, noch offenes Rätsel, egal auf welchem Gerät. */
export function lastOpen() {
  let best = null;
  for (const [id, game] of allGames()) {
    if (isOpen(game) && (!best || (game.at || 0) > (best.game.at || 0))) best = { id, game };
  }
  return best;
}

function allGames() {
  const start = `${PREFIX}game.`;
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(start))
    .map((key) => [key.slice(start.length), read(key.slice(PREFIX.length), null)]);
}

const DAYS_KEPT = 400;

/** { '2026-12-28': [Sekunden, Tipps] } für alle gelösten Tagesrätsel. */
export function dailyResults() {
  return Object.fromEntries(
    allGames()
      .filter(([id, game]) => id.startsWith('tag-') && game?.stars)
      .map(([id, game]) => [id.slice(4), game.first || [game.seconds, game.hints]])
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-DAYS_KEPT)
  );
}

// Profil: Der Code bleibt auf dem Gerät, Name und Runde gleichen sich mit ab.
export const loadProfile = () => ({ code: '', name: '', round: '', at: 0, ...read('profile', {}) });
export const saveProfile = ({ code, name, round }, at = Date.now()) => write('profile', { code, name, round, at });
export function mergeProfile(other) {
  const mine = loadProfile();
  if (typeof other?.name !== 'string' || typeof other.round !== 'string' || !(other.at > mine.at)) return;
  if (other.round && !/^[0-9A-HJKMNP-TV-Z]{10}$/.test(other.round)) return;
  saveProfile({ code: mine.code, name: other.name.slice(0, 20), round: other.round }, count(other.at));
}

export const readRound = () => read('round', null);
export const saveRound = (players) => write('round', players);

const isData = (key) => key.startsWith(PREFIX) && key !== `${PREFIX}settings`;

export function clearAll() {
  for (const key of Object.keys(localStorage)) if (isData(key)) localStorage.removeItem(key);
}

// ---------------------------------------------------------------------------
// Sichern und auf ein anderes Gerät übertragen
// ---------------------------------------------------------------------------

const LEVEL = '(?:leicht|mittel|schwer|experte)';
const GAME_KEY = new RegExp(`^game\\.(?:${LEVEL}-\\d{1,5}|tag-\\d{4}-\\d\\d-\\d\\d)$`);
const PROGRESS_KEY = new RegExp(`^progress\\.${LEVEL}$`);
const BOARD = /^[.*x]{81}[012]{81}$/;

const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);

// Eine geladene Datei kann beschädigt sein: nur übernehmen, was passt.
function cleanGame(g) {
  const out = { seconds: count(g?.seconds), hints: count(g?.hints), at: count(g?.at) };
  const okStars =
    Array.isArray(g?.stars) && g.stars.length === 18 && g.stars.every((i) => Number.isInteger(i) && i >= 0 && i < 81);
  if (okStars) {
    out.stars = g.stars;
    if (Array.isArray(g.first) && g.first.length === 2) out.first = g.first.map(count);
  }
  if (BOARD.test(g?.board)) {
    out.board = g.board;
    out.undo = Array.isArray(g.undo) ? g.undo.filter((u) => BOARD.test(u)) : [];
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
    if (GAME_KEY.test(name)) {
      const game = cleanGame(read(name, null));
      if (!game) continue;
      if (!withUndo) delete game.undo;
      data[name] = game;
    } else if (PROGRESS_KEY.test(name)) {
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
    if (GAME_KEY.test(name)) {
      const game = cleanGame(value);
      if (game) ok = write(name, mergeGame(read(name, null), game)) && ok;
    } else if (PROGRESS_KEY.test(name)) {
      ok = write(name, mergeProgress(loadProgress(name.split('.')[1]), cleanProgress(value))) && ok;
    }
  }
  return ok;
}

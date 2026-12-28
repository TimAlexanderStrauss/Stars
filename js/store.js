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
 *   board, undo   ein Zwischenstand, auch beim erneuten Spielen
 */
export const loadGame = (id) => read(`game.${id}`, null);
export const saveGame = (id, game) => write(`game.${id}`, { ...game, at: Date.now() });
export const isOpen = (game) => !!game?.board && !game.stars;

/** Je Stufe: zuletzt geöffnete Nummer, gelöste Nummern und Bestzeit. */
export function loadProgress(level) {
  return { current: 0, solved: [], best: 0, at: 0, ...read(`progress.${level}`, {}) };
}
export const saveProgress = (level, p) => write(`progress.${level}`, { ...p, at: Date.now() });

export const loadLast = () => read('last', null);
export const saveLast = (id) => write('last', id);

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
  if (okStars) out.stars = g.stars;
  if (BOARD.test(g?.board)) {
    out.board = g.board;
    out.undo = Array.isArray(g.undo) ? g.undo.filter((u) => BOARD.test(u)) : [];
  }
  return out.stars || out.board ? out : null;
}

function cleanProgress(p) {
  const solved = Array.isArray(p?.solved) ? p.solved.filter((n) => Number.isSafeInteger(n) && n > 0) : [];
  return { current: count(p?.current), solved, best: count(p?.best), at: count(p?.at) };
}

/** Gelöst schlägt angefangen, sonst gilt der neuere Stand. */
export function mergeGame(a, b) {
  if (!a || !b) return a || b;
  if (!!a.stars !== !!b.stars) return a.stars ? a : b;
  return (b.at || 0) > (a.at || 0) ? b : a;
}

export function mergeProgress(a, b) {
  const newer = (b.at || 0) > (a.at || 0) ? b : a;
  const times = [a.best, b.best].filter(Boolean);
  return {
    current: newer.current,
    solved: [...new Set([...a.solved, ...b.solved])],
    best: times.length ? Math.min(...times) : 0,
    at: newer.at,
  };
}

export function exportAll() {
  const data = {};
  for (const key of Object.keys(localStorage)) {
    const name = key.slice(PREFIX.length);
    if (isData(key) && (GAME_KEY.test(name) || PROGRESS_KEY.test(name))) data[name] = read(name, null);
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

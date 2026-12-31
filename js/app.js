import { art } from './art.js';
import { GAMES, SKY, gameOf } from './games.js';
import { Game } from './game.js';
import { comparison, rivalList, weekTable } from './friends.js';
import { GAME_KEYS, LEVELS, hrefOf, makeId, parseId, progressName } from './ids.js';
import { FIRST_DAY, LEVEL_NAMES, dailyLevel, fromKey, toKey, weekOf } from './library.js';
import {
  clearAll, exportAll, importAll, isOpen, lastOpen, loadFriends, loadGame, loadProgress, loadSession, saveInvite,
  saveProgress, saveSettings, settings,
} from './store.js';
import * as online from './online.js';
import { googleAnswer } from './auth.js';
import { renderProfile, setupProfile } from './profile.js';
import { dateText, formatTime, icon } from './text.js';
import { paint } from './world.js';

const view = document.getElementById('view');

// ---------------------------------------------------------------------------
// Übersicht
// ---------------------------------------------------------------------------

let shownWeek = new Date();

/** Das Spiel, dessen Seite offen ist; null auf der Startseite */
let hub = null;

const todayId = (def) => makeId(def.key, 'tag', toKey(new Date()));

/** Ein Band der Startseite: ein Tipp, und das heutige Rätsel ist offen. */
function band(def) {
  const id = todayId(def);
  const saved = loadGame(id);
  const label = saved?.stars ? 'Gelöst' : isOpen(saved) ? 'Weiterspielen' : 'Spielen';
  return `
    <section class="band" data-game="${def.key}">
      <div class="band-inner">
        <div class="words">
          <h2>${def.name}</h2>
          <p>${def.goal}</p>
          <div class="go">
            <a class="primary ${saved?.stars ? 'solved-today' : ''}" href="${hrefOf(id)}" aria-label="${def.name} von heute: ${label}">${saved?.stars ? icon('check') : ''}${label}</a>
            <a class="more" href="#/${def.key}" aria-label="Alle Rätsel von ${def.name}">Alle Rätsel</a>
          </div>
        </div>
        ${art(def.key)}
      </div>
    </section>`;
}

/** Je Spiel ein kleiner Stern: so viele Rätsel von heute sind schon gelöst. */
function todayStars() {
  const solved = SKY.filter((def) => loadGame(todayId(def))?.stars).length;
  return `<span class="tally" role="img" aria-label="${solved} von ${SKY.length} Rätseln von heute gelöst">${SKY.map(
    (_, k) => `<i class="${k < solved ? 'on' : ''}">${icon('star')}</i>`
  ).join('')}</span>`;
}

/** Nach dem Lösen geht es mit dem nächsten offenen Rätsel von heute weiter. */
function afterDaily(date, key) {
  if (toKey(date) !== toKey(new Date())) return { href: `#/${key}`, label: 'Zu den Rätseln' };
  const open = SKY.find((def) => !loadGame(todayId(def))?.stars);
  return {
    href: open ? hrefOf(todayId(open)) : '#/',
    label: open ? `Weiter: ${open.name}` : 'Zur Übersicht',
    note: `<p class="set">${todayStars()}<span>${open ? 'Rätsel von heute' : 'Alle Rätsel von heute gelöst'}</span></p>`,
  };
}

function dayTile(def, date) {
  const key = toKey(date);
  const today = toKey(new Date());
  const future = key > today;
  const id = makeId(def.key, 'tag', key);
  const game = future ? null : loadGame(id);
  const level = LEVEL_NAMES[dailyLevel(date)];
  const status = game?.stars ? 'gelöst' : game ? 'angefangen' : 'offen';
  const inner = `
    <span class="day-name">${dateText(date, { weekday: 'short' }).replace('.', '')}</span>
    <span class="day-pic">${
      game?.stars ? def.mini(def.library.daily(date), game) : `<b>${date.getDate()}</b>`
    }</span>
    <span class="day-level">${level}</span>`;
  const label = `${dateText(date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${level}`;
  if (future) return `<span class="day future" aria-label="${label}, noch nicht verfügbar">${inner}</span>`;
  const cls = ['day', key === today && 'today', game?.stars && 'done', isOpen(game) && 'begun'];
  return `<a class="${cls.filter(Boolean).join(' ')}" href="${hrefOf(id)}" aria-label="${label}, ${status}">${inner}</a>`;
}

function levelTile(def, level) {
  const p = loadProgress(progressName(def.key, level));
  const next = p.current && !p.solved.includes(p.current) ? p.current : nextNumber(def, level);
  const id = makeId(def.key, level, next);
  const facts = p.solved.length ? `${p.solved.length} gelöst, Bestzeit ${formatTime(p.best)}` : def.levels[level];
  const rank = LEVELS.indexOf(level);
  return `
    <a class="level" href="${hrefOf(id)}">
      <span class="level-stars" aria-hidden="true">${LEVELS.map((l, i) => `<i class="${i <= rank ? 'on' : ''}">${icon('star')}</i>`).join('')}</span>
      <strong>${LEVEL_NAMES[level]}</strong>
      <span class="level-facts">${facts}</span>
      <span class="level-go">${isOpen(loadGame(id)) ? 'Weiter mit' : 'Spiel'} Nr. ${next}</span>
    </a>`;
}

/** Kleinste Nummer, die noch nicht gelöst ist. */
function nextNumber(def, level, after = 0) {
  const solved = new Set(loadProgress(progressName(def.key, level)).solved);
  const total = def.library.total(level);
  for (let k = 0; k < total; k++) {
    const n = ((after + k) % total) + 1;
    if (!solved.has(n)) return n;
  }
  return 1;
}

function gameTitle(id) {
  const { game, kind, value } = parseId(id);
  const what =
    kind === 'tag'
      ? dateText(fromKey(value), { weekday: 'long', day: 'numeric', month: 'long' })
      : `${LEVEL_NAMES[kind]} Nr. ${value}`;
  return `${gameOf(game).name}, ${what}`;
}

/** Direkter Weg zurück ins zuletzt gespielte, noch offene Rätsel. Die von heute stehen schon auf den Bändern. */
function resumeRow() {
  const last = lastOpen();
  if (!last || SKY.some((def) => todayId(def) === last.id)) return '';
  const { id, game: saved } = last;
  const time = settings.showTimer ? `, ${formatTime(saved.seconds)}` : '';
  return `
    <a class="resume" href="${hrefOf(id)}">
      <span><b>Weiterspielen</b><span>${gameTitle(id)}${time}</span></span>${icon('next')}
    </a>`;
}

// iOS löscht Daten von Webseiten nach einiger Zeit, von Home-Bildschirm-Apps nicht.
// Das betrifft auch Chrome und andere Browser, dort läuft dieselbe Technik.
const isApple =
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

const installTip = () =>
  isApple && !isInstalled() && settings.installTip && !online.signedIn()
    ? `<aside class="note">
        <p><b>Damit dein Fortschritt bleibt:</b> Tippe im Browser auf Teilen und dann auf „Zum Home-Bildschirm“. Fang am besten gleich dort an, denn die App führt einen eigenen Spielstand.</p>
        <button data-hide-tip>Verstanden</button>
      </aside>`
    : '';

const compareBox = document.getElementById('compare');

function openCompare(uid) {
  const html = comparison(uid, GAMES);
  if (!html) return;
  compareBox.innerHTML = html;
  if (profileBox.open) profileBox.close();
  compareBox.showModal();
  compareBox.scrollTop = 0;
}

compareBox.addEventListener('click', (e) => e.target.closest('a') && compareBox.close());

let homeHtml = '';

function accountButton() {
  if (!online.available) return '';
  const waiting = online.signedIn() ? loadFriends().filter((f) => f.state === 'received').length : 0;
  const expired = loadSession() && !online.signedIn();
  const label = `Konto und Freunde${waiting ? `, ${waiting} neue ${waiting === 1 ? 'Anfrage' : 'Anfragen'}` : ''}`;
  return `<button class="round" data-open="profile" aria-label="${label}">${icon('user')}${waiting || expired ? '<i class="dot"></i>' : ''}</button>`;
}

const settingsButton = `<button class="round" data-open="settings" aria-label="Einstellungen">${icon('gear')}</button>`;

function homePage() {
  const now = new Date();
  return `
    <div class="top">
      <header class="bar">
        <h1 class="logo"><span class="logo-star">${icon('star')}${icon('face')}</span>Sternwarte</h1>
        ${accountButton()}
        ${settingsButton}
      </header>
      <p class="today"><span><b>${dateText(now, { weekday: 'long', day: 'numeric', month: 'long' })}</b><br>Stufe: ${LEVEL_NAMES[dailyLevel(now)]}</span>${todayStars()}</p>
      ${installTip()}
      ${resumeRow()}
    </div>
    ${SKY.map(band).join('')}
    <footer>Privates Fanprojekt, angeregt durch die Rätsel von Inkwell Games und das Schieberätsel Kestli von Johannes Kestler (Süddeutsche Zeitung). Keine Verbindung zu ihnen: Rätsel, Namen und Zeichnungen sind eigene. Bildmotive im Fernrohr nach Noto Emoji von Google (Apache-Lizenz 2.0).</footer>`;
}

function hubPage(def) {
  const week = weekOf(shownWeek);
  const isThisWeek = week.some((d) => toKey(d) === toKey(new Date()));
  const hasPrevious = week[0] > FIRST_DAY;
  const span = `${dateText(week[0], { day: 'numeric', month: 'long' })} bis ${dateText(week[6], { day: 'numeric', month: 'long' })}`;
  return `
    <header class="bar">
      <a class="round" href="#/" aria-label="Zur Startseite">${icon('back')}</a>
      <span class="space"></span>
      ${accountButton()}
      <button class="round" data-open="help" aria-label="Anleitung">${icon('help')}</button>
      ${settingsButton}
    </header>
    <div class="poster">
      <div class="words"><h1>${def.name}</h1><p>${def.goal}</p></div>
      ${art(def.key)}
    </div>
    <section aria-labelledby="week-title">
      <div class="section-head">
        <h2 id="week-title">${isThisWeek ? 'Diese Woche' : span}</h2>
        <button class="round" data-week="-7" aria-label="Woche davor" ${hasPrevious ? '' : 'disabled'}>${icon('back')}</button>
        <button class="round" data-week="7" aria-label="Woche danach" ${isThisWeek ? 'disabled' : ''}>${icon('next')}</button>
      </div>
      <div class="week">${week.map((date) => dayTile(def, date)).join('')}</div>
      ${weekTable(def.key, week)}
    </section>
    <section aria-labelledby="free-title">
      <h2 id="free-title">Freies Spiel</h2>
      <div class="levels">${LEVELS.map((level) => levelTile(def, level)).join('')}</div>
    </section>`;
}

/** Zeigt die Startseite oder die Seite des Spiels in hub. */
function showHome(force = true) {
  const def = hub && gameOf(hub);
  const html = def ? hubPage(def) : homePage();
  if (!force && html === homeHtml) return;
  homeHtml = html;
  document.title = def ? `${def.name} – Sternwarte` : 'Sternwarte';
  view.className = def ? 'hub' : 'home';
  view.innerHTML = html;
  paint(def ? def.key : 'home');
}

view.addEventListener('click', (e) => {
  if (e.target.closest('[data-hide-tip]')) {
    settings.installTip = false;
    saveSettings();
    showHome();
    return;
  }
  const friend = e.target.closest('[data-compare]');
  if (friend) {
    openCompare(friend.dataset.compare);
    return;
  }
  const week = e.target.closest('[data-week]');
  if (week) {
    shownWeek = new Date(
      shownWeek.getFullYear(), shownWeek.getMonth(), shownWeek.getDate() + Number(week.dataset.week)
    );
    showHome();
    view.querySelector(`[data-week="${week.dataset.week}"]:not(:disabled)`)?.focus();
  }
});

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

let game = null;

/** Gibt null zurück, wenn es das Rätsel nicht (oder noch nicht) gibt. */
function openGame(key, kind, value) {
  const def = gameOf(key);
  if (kind === 'tag') {
    const date = fromKey(value);
    if (!date || toKey(date) > toKey(new Date()) || date < FIRST_DAY) return null;
    return new Game({
      id: makeId(key, kind, value), def, level: dailyLevel(date), date, puzzle: def.library.daily(date),
      back: toKey(date) === toKey(new Date()) ? '#/' : `#/${key}`,
      next: () => afterDaily(date, key),
    });
  }
  const number = Number(value);
  if (!LEVELS.includes(kind) || !Number.isInteger(number) || number < 1 || number > def.library.total(kind)) return null;
  const name = progressName(key, kind);
  const progress = loadProgress(name);
  if (progress.current !== number) saveProgress(name, { ...progress, current: number });
  return new Game({
    id: makeId(key, kind, number), def, level: kind, number, puzzle: def.library.numbered(kind, number),
    back: `#/${key}`,
    next: () => ({ href: hrefOf(makeId(key, kind, nextNumber(def, kind, number))), label: 'Nächstes Rätsel' }),
  });
}

function route() {
  game?.destroy();
  game = null;
  hub = null;
  const answer = online.available && googleAnswer();
  if (answer) {
    history.replaceState(null, '', `${location.pathname}#/`); // der Ausweis bleibt nicht im Verlauf stehen
    showHome();
    finishGoogle(answer);
    return;
  }
  const [, ...parts] = location.hash.split('/');
  if (parts[0] === 'freund' && online.available) {
    const code = online.cleanCode(parts[1] || '');
    if (code.length === 8) saveInvite(code);
    history.replaceState(null, '', `${location.pathname}#/`);
    showHome();
    renderProfile(profileBox, { force: true });
    if (!profileBox.open) profileBox.showModal();
    return;
  }
  // #/leicht/12 gehört zum Sternspiel, sonst steht das Spiel davor: #/bahn/leicht/12
  const key = GAME_KEYS.includes(parts[0]) ? parts.shift() : null;
  const [kind, value] = parts;
  if (kind && value) game = openGame(key || 'stern', kind, value);
  if (!game) {
    hub = key;
    showHome();
    refreshOnline();
  }
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Abgleich mit anderen Geräten
// ---------------------------------------------------------------------------

let lastPull = 0;

function refreshOnline(maxAge = 20000) {
  if (!online.signedIn() || Date.now() - lastPull < maxAge) return;
  lastPull = Date.now();
  online.sync().then(updateFriends);
}

function updateFriends() {
  online.refreshFriends().catch(() => {}); // dann bleiben die zuletzt geladenen Zeiten stehen
}

online.onChange((changed) => {
  if (profileBox.open) renderProfile(profileBox);
  if (!game) {
    showHome(false);
    return;
  }
  const ranking = game.done && view.querySelector('[data-rivals]');
  if (ranking) ranking.innerHTML = rivalList(game.id);
  if (!changed) return;
  // Wurde das offene Rätsel woanders weitergespielt, dort anknüpfen.
  const stored = loadGame(game.id);
  if (stored && (stored.at || 0) > game.at && game.before === undefined) {
    clearInterval(game.timer);
    game = new Game(game.options);
    if (!game.done) game.say('Weiter geht’s mit dem Stand von deinem anderen Gerät.');
  }
});

document.addEventListener('keydown', (e) => {
  if (!game || !(e.ctrlKey || e.metaKey) || document.querySelector('dialog[open]')) return;
  const key = e.key.toLowerCase();
  if (key === 'z') {
    e.preventDefault();
    if (e.shiftKey) game.redo();
    else game.undo();
  } else if (key === 'y') {
    e.preventDefault();
    game.redo();
  }
});

// Beim Wechsel in eine andere App oder Schließen sofort sichern. iOS beendet
// Seiten im Hintergrund ohne weitere Ankündigung.
const saveNow = () => {
  if (game && !game.done && game.touched()) game.save();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    saveNow();
    online.flush();
  } else {
    refreshOnline(0);
    if (!game) showHome(false);
  }
});
window.addEventListener('pagehide', saveNow);
window.addEventListener('online', () => refreshOnline(0));

// ---------------------------------------------------------------------------
// Anleitung und Einstellungen
// ---------------------------------------------------------------------------

const help = document.getElementById('help');
const settingsBox = document.getElementById('settings');
const profileBox = document.getElementById('profile');

function renderHelp() {
  const def = game?.def || gameOf(hub || 'stern');
  help.innerHTML = `
    <h2 id="help-title">${def.name}: So geht’s</h2>
    ${def.help}
    ${def.helpEnd || `<p>Jedes Rätsel hat genau eine Lösung und geht ohne Raten auf. Kommst du nicht weiter, zeigt dir <b>Tipp</b> den einfachsten nächsten Schritt mit Begründung. <b>Prüfen</b> sagt dir, ob bis hierhin alles stimmt, und zählt wie ein Tipp.</p>`}
    <form method="dialog"><button class="primary">Alles klar</button></form>`;
}

const TOGGLES = [
  ['autoCross', 'X automatisch setzen', 'Dort, wo nach den Regeln nichts mehr hinkann'],
  ['showErrors', 'Regelverstöße sofort zeigen', 'Sonst merkst du Fehler erst am Schluss'],
  ['showTimer', 'Zeit anzeigen', ''],
  ['sound', 'Töne', 'Leise Klänge beim Setzen und Lösen'],
];

function renderSettings() {
  settingsBox.innerHTML = `
    <h2 id="settings-title">Einstellungen</h2>
    ${TOGGLES.map(
      ([key, label, note]) => `
      <label class="toggle"><span>${label}${note ? `<small>${note}</small>` : ''}</span>
        <input type="checkbox" role="switch" data-setting="${key}" ${settings[key] ? 'checked' : ''}></label>`
    ).join('')}
    <label class="toggle"><span>Farben</span>
      <select data-setting="theme">${[['auto', 'Wie das Gerät'], ['light', 'Hell'], ['dark', 'Dunkel']]
        .map(([v, t]) => `<option value="${v}" ${settings.theme === v ? 'selected' : ''}>${t}</option>`)
        .join('')}</select></label>
    <h3>Spielstand</h3>
    <p class="fine">${online.signedIn() ? 'Dein Fortschritt liegt auf diesem Gerät und in deinem Konto.' : 'Dein Fortschritt liegt auf diesem Gerät.'} Zum Übertragen von Hand hier sichern und auf dem anderen Gerät laden. Beide Stände werden dabei zusammengeführt. Hast du dasselbe Rätsel auf beiden angefangen, gilt der neuere Stand.</p>
    <div class="backup">
      <button data-export>Sichern</button>
      <button data-import>Laden</button>
      <input type="file" accept=".txt,text/plain" hidden>
    </div>
    <p class="fine" data-result role="status"></p>
    <button class="danger" data-clear>Alle Spielstände auf diesem Gerät löschen</button>
    <form method="dialog"><button class="primary">Fertig</button></form>`;
}

function applyTheme() {
  document.documentElement.dataset.theme = settings.theme;
  paint();
}

const report = (text) => (settingsBox.querySelector('[data-result]').textContent = text);

async function exportProgress() {
  saveNow();
  const file = new File([exportAll()], `sternwarte-spielstand-${toKey(new Date())}.txt`, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  report('Datei heruntergeladen.');
}

async function importProgress(file) {
  saveNow();
  if (!importAll(await file.text())) {
    report('Das hat nicht geklappt. Ist das eine Sicherung aus diesem Spiel?');
    return;
  }
  // Das offene Spiel nicht über den geladenen Stand schreiben
  clearInterval(game?.timer);
  game = null;
  route();
  report('Geladen und zusammengeführt.');
}

settingsBox.addEventListener('change', (e) => {
  if (e.target.type === 'file') {
    if (e.target.files[0]) importProgress(e.target.files[0]);
    e.target.value = '';
    return;
  }
  const key = e.target.dataset.setting;
  if (!key) return;
  settings[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  saveSettings();
  applyTheme();
  if (game) {
    game.showTime();
    game.draw();
  }
});

settingsBox.addEventListener('click', (e) => {
  if (e.target.closest('[data-export]')) exportProgress();
  if (e.target.closest('[data-import]')) settingsBox.querySelector('input[type=file]').click();
  const b = e.target.closest('[data-clear]');
  if (!b) return;
  if (!b.dataset.sure) {
    b.dataset.sure = '1';
    b.textContent = loadSession() ? 'Wirklich löschen und abmelden?' : 'Wirklich alles löschen?';
    return;
  }
  clearInterval(game?.timer);
  game = null;
  clearAll(); // meldet auch ab, sonst käme beim nächsten Abgleich alles zurück
  settingsBox.close();
  if (location.hash === '#/' || !location.hash) showHome();
  else location.hash = '#/';
});

document.addEventListener('click', (e) => {
  const open = e.target.closest('[data-open]');
  if (open) {
    if (open.dataset.open === 'settings') renderSettings();
    if (open.dataset.open === 'help') renderHelp();
    if (open.dataset.open === 'profile') {
      renderProfile(profileBox, { force: true });
      refreshOnline(5000);
    }
    const box = document.getElementById(open.dataset.open);
    box.showModal();
    box.scrollTop = 0;
  }
  // Klick neben den Dialog schließt ihn
  if (e.target.matches('dialog[open]')) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
  }
});

applyTheme();
const finishGoogle = setupProfile(profileBox, {
  beforeSync: saveNow,
  compare: openCompare,
  afterChange() {
    if (!game) showHome(false);
  },
});
window.addEventListener('hashchange', route);
route();
refreshOnline();

navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

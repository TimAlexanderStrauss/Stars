import {
  CELLS, EMPTY, STAR, CROSS, STARS, N, buildGroups, conflicts, directCrosses, isSolved, solve,
} from './engine.js';
import { Board, figure, icon, miniConstellation } from './board.js';
import { makeHint } from './hints.js';
import {
  FIRST_DAY, LEVEL_NAMES, daily, dailyLevel, fromKey, numbered, toKey, totalNumbers, weekOf,
} from './library.js';
import {
  clearAll, exportAll, importAll, isOpen, lastOpen, loadFriends, loadGame, loadProgress, loadSession, results,
  saveGame, saveInvite, saveProgress, saveSettings, settings,
} from './store.js';
import * as online from './online.js';
import { googleAnswer } from './auth.js';
import { escape, renderProfile, setupProfile } from './profile.js';

const view = document.getElementById('view');
const LEVEL_TEXT = {
  leicht: 'Ohne Vorausdenken lösbar',
  mittel: 'Reihen zusammenzählen, Sackgassen sehen',
  schwer: 'Ab und zu ein paar Züge vorausdenken',
  experte: 'Lange Gedankenketten',
};
const HISTORY = 80;

const formatTime = (s) => {
  const p = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
};
const dateText = (d, opt) => d.toLocaleDateString('de-DE', opt);

// ---------------------------------------------------------------------------
// Übersicht
// ---------------------------------------------------------------------------

let shownWeek = new Date();

function dayTile(date) {
  const key = toKey(date);
  const today = toKey(new Date());
  const future = key > today;
  const game = future ? null : loadGame(`tag-${key}`);
  const level = LEVEL_NAMES[dailyLevel(date)];
  const status = game?.stars ? 'gelöst' : game ? 'angefangen' : 'offen';
  const inner = `
    <span class="day-name">${dateText(date, { weekday: 'short' }).replace('.', '')}</span>
    <span class="day-pic">${
      game?.stars ? miniConstellation(game.stars) : `<b>${date.getDate()}</b>`
    }</span>
    <span class="day-level">${level}</span>`;
  const label = `${dateText(date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${level}`;
  if (future) return `<span class="day future" aria-label="${label}, noch nicht verfügbar">${inner}</span>`;
  const cls = ['day', key === today && 'today', game?.stars && 'done', isOpen(game) && 'begun'];
  return `<a class="${cls.filter(Boolean).join(' ')}" href="#/tag/${key}" aria-label="${label}, ${status}">${inner}</a>`;
}

function levelRow(level) {
  const p = loadProgress(level);
  const next = p.current && !p.solved.includes(p.current) ? p.current : nextNumber(level);
  const begun = isOpen(loadGame(`${level}-${next}`));
  const facts = p.solved.length
    ? `${p.solved.length} gelöst, Bestzeit ${formatTime(p.best)}`
    : LEVEL_TEXT[level];
  return `
    <a class="level" href="#/${level}/${next}">
      <span class="level-stars" aria-hidden="true">${Object.keys(LEVEL_NAMES)
        .map((l, i, all) => `<i class="${i <= all.indexOf(level) ? 'on' : ''}">${icon('star')}</i>`)
        .join('')}</span>
      <span class="level-text"><strong>${LEVEL_NAMES[level]}</strong><span>${facts}</span></span>
      <span class="level-go">${begun ? 'Weiter' : 'Spielen'}<small>Nr. ${next}</small></span>
    </a>`;
}

/** Kleinste Nummer, die noch nicht gelöst ist. */
function nextNumber(level, after = 0) {
  const solved = new Set(loadProgress(level).solved);
  const total = totalNumbers(level);
  for (let k = 0; k < total; k++) {
    const n = ((after + k) % total) + 1;
    if (!solved.has(n)) return n;
  }
  return 1;
}

const gameTitle = (id) => {
  const [kind, ...rest] = id.split('-');
  if (kind !== 'tag') return `${LEVEL_NAMES[kind]} Nr. ${rest[0]}`;
  return dateText(fromKey(rest.join('-')), { weekday: 'long', day: 'numeric', month: 'long' });
};

/** Direkter Weg zurück ins zuletzt gespielte, noch offene Rätsel. */
function resumeRow() {
  const last = lastOpen();
  if (!last) return '';
  const { id, game: saved } = last;
  const time = settings.showTimer ? `, ${formatTime(saved.seconds)}` : '';
  return `
    <a class="resume" href="#/${id.replace('-', '/')}">
      <span><strong>Weiterspielen</strong><span>${gameTitle(id)}${time}</span></span>${icon('next')}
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

// ---------------------------------------------------------------------------
// Vergleich mit Freunden
// ---------------------------------------------------------------------------

const friends = () => (online.signedIn() ? loadFriends().filter((f) => f.state === 'friend') : []);
const score = ([seconds, hints]) => seconds + hints * 1e6; // ohne Tipps schlägt mit Tipps
const tips = (n) => `${n} ${n === 1 ? 'Tipp' : 'Tipps'}`;

/** Eine Zelle mit Zeit und Tipps; best hebt die bessere hervor. */
function timeCell(result, best) {
  if (!result) return '<td><span aria-label="nicht gelöst">–</span></td>';
  const time = formatTime(result[0]);
  return `<td>${best ? `<b>${time}</b><span class="sr">, am besten</span>` : time}${result[1] ? `<small>${tips(result[1])}</small>` : ''}</td>`;
}

/** Zeiten der Woche, Spalte für Spalte unter den Tagen. */
function weekTable(week) {
  const others = friends();
  if (!others.length) return '';
  const keys = week.map((d) => `tag-${toKey(d)}`);
  const players = [{ name: 'Du', results: results() }, ...others];
  const best = keys.map((k) => Math.min(...players.map((p) => (p.results?.[k] ? score(p.results[k]) : Infinity))));
  const rows = players.map((p) => {
    const cells = keys.map((k, i) => timeCell(p.results?.[k], p.results?.[k] && score(p.results[k]) === best[i]));
    const name = p.uid ? `<button data-compare="${p.uid}">${escape(p.name)}</button>` : p.name;
    return `<tr><th scope="rowgroup" colspan="7">${name}</th></tr><tr>${cells.join('')}</tr>`;
  });
  return `<table class="week-table"><caption class="sr">Zeiten von dir und deinen Freunden, Montag bis Sonntag</caption><tbody>${rows.join('')}</tbody></table>`;
}

/** Wie haben Freunde dieses eine Rätsel gelöst? */
function rivals(id) {
  return friends()
    .filter((f) => f.results?.[id])
    .map((f) => ({ name: escape(f.name), result: f.results[id] }))
    .sort((a, b) => score(a.result) - score(b.result));
}
const inWords = ([seconds, hints]) => `${formatTime(seconds)}${hints ? ` mit ${tips(hints)}` : ''}`;

function rivalList(id) {
  const mine = results()[id];
  const list = rivals(id);
  if (!mine || !list.length) return '';
  const all = [{ name: 'Du', result: mine }, ...list].sort((a, b) => score(a.result) - score(b.result));
  return `<ol class="ranking">${all.map((p) => `<li><b>${p.name}</b> ${inWords(p.result)}</li>`).join('')}</ol>`;
}

const compareBox = document.getElementById('compare');

function renderCompare(uid) {
  const friend = friends().find((f) => f.uid === uid);
  if (!friend) return false;
  const mine = results();
  const theirs = friend.results || {};
  const name = escape(friend.name);
  const both = Object.keys(mine).filter((id) => theirs[id]);
  const wins = both.filter((id) => score(mine[id]) < score(theirs[id])).length;
  const losses = both.filter((id) => score(mine[id]) > score(theirs[id])).length;
  const number = (id) => Number(id.split('-')[1]);
  const kinds = [['tag', 'Tagesrätsel'], ...Object.entries(LEVEL_NAMES)];
  const ids = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])];
  const parts = kinds.map(([kind, title]) => {
    const own = ids.filter((id) => id.startsWith(`${kind}-`));
    if (!own.length) return '';
    own.sort((a, b) => (kind === 'tag' ? (a < b ? 1 : -1) : number(b) - number(a)));
    const rows = own.map((id) => {
      const label = kind === 'tag' ? dateText(fromKey(id.slice(4)), { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' }) : `Nr. ${number(id)}`;
      const [a, b] = [mine[id], theirs[id]];
      return `<tr><th scope="row"><a href="#/${id.replace('-', '/')}">${label}</a></th>${timeCell(a, a && b && score(a) < score(b))}${timeCell(b, a && b && score(b) < score(a))}</tr>`;
    });
    return `<details ${kind === 'tag' ? 'open' : ''}><summary>${title}<small>du ${own.filter((id) => mine[id]).length}, ${name} ${own.filter((id) => theirs[id]).length}</small></summary>
      <table class="compare-table"><thead><tr><td></td><th scope="col">Du</th><th scope="col">${name}</th></tr></thead><tbody>${rows.join('')}</tbody></table></details>`;
  });
  compareBox.innerHTML = `
    <h2 id="compare-title">Du und ${name}</h2>
    <p>${
      both.length
        ? `${both.length === 1 ? 'Ein Rätsel habt' : `${both.length} Rätsel habt`} ihr beide gelöst. Du warst ${wins}‑mal besser, ${name} ${losses}‑mal.`
        : 'Ihr habt noch kein gemeinsames Rätsel gelöst.'
    } Es zählt der erste Versuch, ohne Tipps schlägt mit Tipps.</p>
    ${parts.join('') || '<p class="fine">Hier stehen eure Zeiten, sobald einer von euch ein Rätsel löst.</p>'}
    <form method="dialog"><button class="primary">Fertig</button></form>`;
  return true;
}

function openCompare(uid) {
  if (!renderCompare(uid)) return;
  if (profileBox.open) profileBox.close();
  compareBox.showModal();
  compareBox.scrollTop = 0;
}

compareBox.addEventListener('click', (e) => e.target.closest('a') && compareBox.close());

let homeHtml = '';

function showHome(force = true) {
  document.title = 'Stars';
  const week = weekOf(shownWeek);
  const isThisWeek = week.some((d) => toKey(d) === toKey(new Date()));
  const hasPrevious = week[0] > FIRST_DAY;
  const span = `${dateText(week[0], { day: 'numeric', month: 'long' })} bis ${dateText(week[6], { day: 'numeric', month: 'long' })}`;
  const waiting = online.signedIn() ? loadFriends().filter((f) => f.state === 'received').length : 0;
  const expired = online.available && loadSession() && !online.signedIn();
  const accountLabel = `Konto und Freunde${waiting ? `, ${waiting} neue ${waiting === 1 ? 'Anfrage' : 'Anfragen'}` : ''}`;
  const html = `
    <header class="bar">
      <h1 class="logo">${icon('star')}Stars</h1>
      ${online.available ? `<button class="round" data-open="profile" aria-label="${accountLabel}">${icon('user')}${waiting || expired ? '<i class="dot"></i>' : ''}</button>` : ''}
      <button class="round" data-open="help" aria-label="Anleitung">${icon('help')}</button>
      <button class="round" data-open="settings" aria-label="Einstellungen">${icon('gear')}</button>
    </header>
    ${installTip()}
    ${resumeRow()}
    <section aria-labelledby="week-title">
      <div class="section-head">
        <h2 id="week-title">${isThisWeek ? 'Diese Woche' : span}</h2>
        <button class="round small" data-week="-7" aria-label="Woche davor" ${hasPrevious ? '' : 'disabled'}>${icon('back')}</button>
        <button class="round small" data-week="7" aria-label="Woche danach" ${isThisWeek ? 'disabled' : ''}>${icon('next')}</button>
      </div>
      <div class="week">${week.map(dayTile).join('')}</div>
      ${weekTable(week)}
    </section>
    <section aria-labelledby="free-title">
      <h2 id="free-title">Freies Spiel</h2>
      <div class="levels">${Object.keys(LEVEL_NAMES).map(levelRow).join('')}</div>
    </section>
    <footer>Privates Fanprojekt nach dem Spielprinzip „Star Battle“, angeregt durch Stars von Inkwell Games. Keine Verbindung zu Inkwell Games, alle Rätsel sind selbst erzeugt.</footer>`;
  if (!force && html === homeHtml) return;
  homeHtml = html;
  view.className = 'home';
  view.innerHTML = html;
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
// Spiel
// ---------------------------------------------------------------------------

const VAL_CHARS = { [EMPTY]: '.', [STAR]: '*', [CROSS]: 'x' };
const CHAR_VALS = { '.': EMPTY, '*': STAR, x: CROSS };
const pack = (val, marks) => val.map((v) => VAL_CHARS[v]).join('') + marks.join('');
const unpack = (s) => [
  [...s.slice(0, CELLS)].map((ch) => CHAR_VALS[ch]),
  [...s.slice(CELLS)].map(Number),
];

class Game {
  constructor({ id, level, number, date, regions }) {
    Object.assign(this, { id, level, number, date, regions });
    this.groups = buildGroups(regions);
    this.solution = solve(regions, 1)[0];
    this.tool = 'set';
    this.hint = null;
    this.redoStack = [];
    this.val = new Array(CELLS).fill(EMPTY);
    this.marks = new Array(CELLS).fill(0);
    this.undoStack = [];
    this.seconds = 0;
    this.hints = 0;
    this.done = false;
    const saved = loadGame(id);
    this.wasSolved = !!saved?.stars;
    this.first = saved?.first || (saved?.stars && !saved.board ? [saved.seconds, saved.hints] : undefined);
    this.at = saved?.at || 0;
    if (saved?.board) {
      [this.val, this.marks] = unpack(saved.board);
      this.undoStack = saved.undo || [];
    } else if (saved) {
      this.done = true;
      for (const i of this.solution) this.val[i] = STAR;
    }
    if (saved) {
      this.seconds = saved.seconds;
      this.hints = saved.hints || 0;
    }
    this.render();
    this.timer = setInterval(() => this.tick(), 1000);
  }

  destroy() {
    clearInterval(this.timer);
    if (!this.done && this.touched()) this.save();
  }

  touched() {
    return this.undoStack.length > 0 || this.val.some((v) => v !== EMPTY) || this.marks.some((m) => m);
  }

  save() {
    const record = { seconds: this.seconds, hints: this.hints, at: this.at };
    // Einmal gelöst bleibt gelöst, auch während man es erneut spielt.
    if (this.done || this.wasSolved) record.stars = this.solution;
    if (this.first) record.first = this.first;
    if (!this.done) {
      record.board = pack(this.val, this.marks);
      record.undo = this.undoStack.slice(-HISTORY);
    }
    const ok = saveGame(this.id, record);
    if (!ok && !this.warned) {
      this.warned = true;
      this.say('Dein Browser speichert hier nichts. Beim Schließen geht der Stand verloren.');
    }
  }

  tick() {
    if (this.done || document.hidden || document.querySelector('dialog[open]')) return;
    this.seconds++;
    this.showTime();
    if (this.seconds % 5 === 0 && this.touched()) this.save();
  }

  showTime() {
    this.clock.textContent = formatTime(this.seconds);
    this.clock.hidden = !settings.showTimer;
  }

  render() {
    const title = this.date ? dateText(this.date, { weekday: 'long', day: 'numeric', month: 'long' }) : `${LEVEL_NAMES[this.level]} Nr. ${this.number}`;
    document.title = `${title} – Stars`;
    view.className = 'play';
    view.innerHTML = `
      <header class="bar">
        <a class="round" href="#/" aria-label="Zur Übersicht">${icon('back')}</a>
        <h1 class="title">${this.date ? dateText(this.date, { weekday: 'short', day: 'numeric', month: 'long' }) : title}${this.date ? `<small>${LEVEL_NAMES[this.level]}</small>` : ''}</h1>
        <span class="clock" role="timer" aria-label="Spielzeit"></span>
        <button class="round" data-open="help" aria-label="Anleitung">${icon('help')}</button>
        <button class="round" data-open="settings" aria-label="Einstellungen">${icon('gear')}</button>
      </header>
      <div class="board"></div>
      <div class="panel">
        <div class="tools">
          <div class="modes" role="radiogroup" aria-label="Werkzeug">
            <button role="radio" data-tool="set">${icon('cross')}${icon('star')}<span>Setzen</span></button>
            <button role="radio" data-tool="mark1"><i class="swatch one"></i><span>Violett</span></button>
            <button role="radio" data-tool="mark2"><i class="swatch two"></i><span>Türkis</span></button>
          </div>
          <div class="actions">
            <button data-do="undo">${icon('undo')}<span>Zurück</span></button>
            <button data-do="redo">${icon('redo')}<span>Vor</span></button>
            <button data-do="tip">${icon('hint')}<span>Tipp</span></button>
            <button data-do="reset">${icon('reset')}<span>Leeren</span></button>
          </div>
        </div>
        <div class="message" aria-live="polite"></div>
      </div>`;
    this.clock = view.querySelector('.clock');
    this.message = view.querySelector('.message');
    this.board = new Board(view.querySelector('.board'), this.regions, {
      down: (cell, right) => this.down(cell, right),
      enter: (cell) => this.enter(cell),
      up: (cell, moved) => this.up(cell, moved),
      key: (e, cell) => this.key(e, cell),
    });
    view.querySelector('.tools').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.tool) this.setTool(b.dataset.tool);
      else if (b) this[b.dataset.do]();
    });
    view.querySelector('.modes').addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const tools = ['set', 'mark1', 'mark2'];
      this.setTool(tools[(tools.indexOf(this.tool) + step + 3) % 3]);
      view.querySelector(`[data-tool="${this.tool}"]`).focus();
    });
    this.setTool('set');
    this.showTime();
    this.draw();
    if (this.done) this.showWin(false);
    else if (!this.touched()) this.sayRivals();
  }

  /** Vor dem ersten Zug: Was gibt es zu schlagen? */
  sayRivals() {
    const list = rivals(this.id);
    if (list.length) this.say(list.map((p) => `<b>${p.name}</b>: ${inWords(p.result)}`).join('<br>'));
  }

  setTool(tool) {
    this.tool = tool;
    for (const b of view.querySelectorAll('[data-tool]')) {
      const on = b.dataset.tool === tool;
      b.setAttribute('aria-checked', on);
      b.tabIndex = on ? 0 : -1;
    }
  }

  // --- Eingabe ---

  autoCrosses() {
    return new Set(settings.autoCross ? directCrosses(this.val, this.groups) : []);
  }

  /** Ein Strich (Tippen oder Wischen) ist genau ein Rückgängig-Schritt. */
  begin() {
    this.before = pack(this.val, this.marks);
  }

  commit() {
    if (this.before === undefined) return;
    if (pack(this.val, this.marks) !== this.before) {
      this.undoStack.push(this.before);
      if (this.undoStack.length > HISTORY) this.undoStack.shift();
      this.redoStack = [];
      this.changed();
    }
    this.before = undefined;
  }

  down(cell, right) {
    if (this.done) return;
    this.begin();
    if (this.tool !== 'set') {
      const color = this.tool === 'mark1' ? 1 : 2;
      this.brush = { marks: this.marks[cell] === color ? 0 : color, only: this.marks[cell] === color ? color : null };
      this.paint(cell);
    } else if (right) {
      this.val[cell] = this.val[cell] === STAR ? EMPTY : STAR;
      this.brush = null;
    } else if (this.val[cell] === EMPTY && !this.autoCrosses().has(cell)) {
      this.val[cell] = CROSS;
      this.brush = { val: CROSS, fresh: true };
    } else {
      // Ob Tippen oder Wischen gemeint ist, zeigt sich erst beim Loslassen.
      this.brush = { val: this.val[cell] === CROSS ? EMPTY : null, start: cell };
    }
    this.draw();
  }

  paint(cell) {
    const b = this.brush;
    if (!b) return;
    if (b.marks !== undefined) {
      if (b.only === null || this.marks[cell] === b.only) this.marks[cell] = b.marks;
    } else if (b.val === CROSS && this.val[cell] === EMPTY) {
      this.val[cell] = CROSS;
    } else if (b.val === EMPTY && this.val[cell] === CROSS) {
      this.val[cell] = EMPTY;
    }
  }

  enter(cell) {
    if (this.done || !this.brush) return;
    if (this.brush.start !== undefined) {
      this.paint(this.brush.start);
      this.brush.start = undefined;
    }
    this.paint(cell);
    this.draw();
  }

  up(cell, moved) {
    if (this.done) return;
    if (!moved && this.brush?.start !== undefined) this.cycle(cell);
    this.brush = null;
    this.commit();
    this.draw();
  }

  cycle(cell) {
    const crossed = this.val[cell] === CROSS || this.autoCrosses().has(cell);
    this.val[cell] = this.val[cell] === STAR ? EMPTY : crossed ? STAR : CROSS;
  }

  key(e, cell) {
    if (this.done || e.ctrlKey || e.metaKey || e.altKey) return;
    const set = (v) => () => (this.val[cell] = this.val[cell] === v ? EMPTY : v);
    const mark = (c) => () => (this.marks[cell] = this.marks[cell] === c ? 0 : c);
    const action = {
      ' ': () => this.cycle(cell),
      enter: () => this.cycle(cell),
      x: set(CROSS),
      s: set(STAR),
      1: mark(1),
      2: mark(2),
      backspace: () => (this.val[cell] = EMPTY),
      delete: () => (this.val[cell] = EMPTY),
    }[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    this.begin();
    action();
    this.commit();
    this.draw();
  }

  // --- Knöpfe ---

  travel(from, to) {
    if (this.done || !from.length) return;
    to.push(pack(this.val, this.marks));
    [this.val, this.marks] = unpack(from.pop());
    this.changed();
    this.draw();
  }
  undo() {
    this.travel(this.undoStack, this.redoStack);
  }
  redo() {
    this.travel(this.redoStack, this.undoStack);
  }

  reset() {
    if (this.done) {
      this.done = false;
      this.wasSolved = true;
      this.seconds = 0;
      this.hints = 0;
      this.undoStack = [];
      this.redoStack = [];
      this.val.fill(EMPTY);
      this.marks.fill(0);
      this.render();
      return;
    }
    this.begin();
    this.val.fill(EMPTY);
    this.marks.fill(0);
    this.commit();
    this.draw();
    if (this.undoStack.length) this.say('Feld geleert. Mit „Zurück“ holst du den Stand wieder.');
  }

  tip() {
    if (this.done) return;
    if (!this.hint) this.hints++;
    this.hint = makeHint(this.val, this.solution, this.groups, settings.autoCross);
    if (!this.hint) return;
    this.draw();
    this.message.innerHTML = `
      <p>${this.hint.text}</p>
      <div class="message-actions">
        <button class="primary" data-apply>${this.hint.action}</button>
        <button data-close>Schließen</button>
      </div>`;
    this.message.className = 'message open hinting';
    this.message.querySelector('[data-close]').onclick = () => {
      this.clearHint();
      this.draw();
    };
    this.message.querySelector('[data-apply]').onclick = () => {
      const { changes } = this.hint;
      this.begin();
      for (const [i, v] of changes) this.val[i] = v;
      this.commit();
      this.draw();
    };
  }

  // --- Anzeige ---

  say(text) {
    this.message.className = text ? 'message open' : 'message';
    this.message.innerHTML = text ? `<p>${text}</p>` : '';
  }

  clearHint() {
    this.hint = null;
    this.say('');
  }

  changed() {
    this.clearHint();
    this.at = Date.now();
    online.syncSoon();
    if (isSolved(this.val, this.groups)) {
      this.finish();
      return;
    }
    if (this.val.filter((v) => v === STAR).length === N * STARS) {
      this.say('Alle 18 Sterne liegen, aber irgendwo stimmt etwas noch nicht.');
    }
    this.save();
  }

  finish() {
    this.done = true;
    this.first ??= [this.seconds, this.hints];
    this.save();
    if (!this.date) {
      const p = loadProgress(this.level);
      if (!p.solved.includes(this.number)) p.solved.push(this.number);
      p.best = p.best ? Math.min(p.best, this.seconds) : this.seconds;
      saveProgress(this.level, p);
    }
    online.syncSoon(0);
    updateFriends();
    this.showWin(true);
  }

  showWin(animate) {
    this.board.showFigure(this.solution, animate);
    view.classList.add('finished');
    const hints = this.hints ? ` mit ${tips(this.hints)}` : '';
    const next = this.date ? '#/' : `#/${this.level}/${nextNumber(this.level, this.number)}`;
    this.message.className = 'message open win';
    this.message.innerHTML = `
      <p><strong>Gelöst in ${formatTime(this.seconds)}</strong>${hints}</p>
      <div data-rivals>${rivalList(this.id)}</div>
      <div class="message-actions">
        <a class="primary" href="${next}">${this.date ? 'Zur Übersicht' : 'Nächstes Rätsel'}</a>
        <button data-again>Nochmal spielen</button>
      </div>`;
    this.message.querySelector('[data-again]').onclick = () => this.reset();
  }

  draw() {
    const auto = this.done ? new Set() : this.autoCrosses();
    const shown = this.val.map((v, i) => (auto.has(i) ? CROSS : v));
    const errors = settings.showErrors && !this.done ? conflicts(this.val, this.groups) : new Set();
    this.board.update({ shown, auto, marks: this.done ? new Array(CELLS).fill(0) : this.marks, errors, hint: this.hint });
    view.querySelector('[data-do="undo"]').disabled = !this.undoStack.length;
    view.querySelector('[data-do="redo"]').disabled = !this.redoStack.length;
  }
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

let game = null;

function route() {
  game?.destroy();
  game = null;
  const answer = online.available && googleAnswer();
  if (answer) {
    history.replaceState(null, '', `${location.pathname}#/`); // der Ausweis bleibt nicht im Verlauf stehen
    showHome();
    finishGoogle(answer);
    return;
  }
  const [, kind, value] = location.hash.split('/');
  if (kind === 'freund' && online.available) {
    const code = online.cleanCode(value || '');
    if (code.length === 8) saveInvite(code);
    history.replaceState(null, '', `${location.pathname}#/`);
    showHome();
    renderProfile(profileBox, { force: true });
    if (!profileBox.open) profileBox.showModal();
    return;
  }
  if (kind === 'tag') {
    const date = fromKey(value || '');
    if (date && toKey(date) <= toKey(new Date()) && date >= FIRST_DAY) {
      game = new Game({ id: `tag-${value}`, level: dailyLevel(date), date, regions: daily(date) });
    }
  } else if (kind in LEVEL_NAMES) {
    const number = Number(value);
    if (Number.isInteger(number) && number >= 1 && number <= totalNumbers(kind)) {
      const progress = loadProgress(kind);
      if (progress.current !== number) saveProgress(kind, { ...progress, current: number });
      game = new Game({ id: `${kind}-${number}`, level: kind, number, regions: numbered(kind, number) });
    }
  }
  if (!game) {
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
    const { id, level, number, date, regions } = game;
    game = new Game({ id, level, number, date, regions });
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

help.innerHTML = `
  <h2 id="help-title">So geht’s</h2>
  <p>Setze Sterne, bis in <b>jeder Zeile, jeder Spalte und jeder Region genau zwei</b> liegen. Sterne dürfen sich <b>nie berühren</b>, auch nicht über Eck. Jedes Rätsel hat genau eine Lösung und geht ohne Raten auf.</p>
  <h3>Bedienung</h3>
  <ul>
    <li>Einmal tippen setzt ein X, zweimal einen Stern, dreimal leert das Feld.</li>
    <li>Wischen streicht mehrere Felder aus. Von einem X aus wischen löscht sie wieder.</li>
    <li>Mit den Farben markierst du Felder, in denen du einen Stern vermutest.</li>
    <li class="keys">Tastatur: Pfeile, Leertaste, <kbd>S</kbd> Stern, <kbd>X</kbd> Kreuz, <kbd>1</kbd> und <kbd>2</kbd> Farben, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück. Rechtsklick setzt direkt einen Stern.</li>
  </ul>
  <h3>Drei Kniffe für den Anfang</h3>
  <div class="tricks">
    <figure>${figure(['xxxxx', 'x*x*x', 'xxxxx'], ['aaaaa', 'abbba', 'aaaaa'])}<figcaption>Drei Felder in einer Reihe: Die Sterne müssen an die Enden.</figcaption></figure>
    <figure>${figure(['.xx.', '....', '.xx.'], ['aaaa', 'abba', 'aaaa'], ['11', '12'])}<figcaption>Einer der zwei getönten Plätze wird ein Stern. Darüber und darunter ist nichts mehr frei.</figcaption></figure>
    <figure>${figure(['....xx', '....xx', '......'], ['aabbcc', 'aabbcc', 'dddccc'], ['00', '01', '10', '11', '02', '03', '12', '13'])}<figcaption>Zwei Regionen füllen zwei Zeilen: Sie liefern dort schon alle vier Sterne.</figcaption></figure>
  </div>
  <p>Kommst du nicht weiter, zeigt dir <b>Tipp</b> den einfachsten nächsten Schritt mit Begründung.</p>
  <form method="dialog"><button class="primary">Alles klar</button></form>`;

const TOGGLES = [
  ['autoCross', 'X automatisch setzen', 'Rund um Sterne und in vollen Reihen und Regionen'],
  ['showErrors', 'Regelverstöße sofort zeigen', 'Sonst merkst du Fehler erst am Schluss'],
  ['showTimer', 'Zeit anzeigen', ''],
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
}

const report = (text) => (settingsBox.querySelector('[data-result]').textContent = text);

async function exportProgress() {
  saveNow();
  const file = new File([exportAll()], `stars-spielstand-${toKey(new Date())}.txt`, { type: 'text/plain' });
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

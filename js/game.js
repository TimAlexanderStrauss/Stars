// Rahmen für jedes Rätsel: Uhr, Speichern, Zurück und Vor, Tipp, Abschluss.
// Was auf dem Brett passiert, regelt das jeweilige Spiel (js/games/*-play.js):
//
//   tools            [{ id, html }] Werkzeuge, das erste ist vorausgewählt; ohne Werkzeuge
//                    steht dort gauge, ein kurzer Stand als HTML
//   mount(element)   baut das Brett auf
//   pack(), load(s)  Zustand als Text, für Spielstand und Zurück
//   clear()          leeres Brett
//   touched          liegt schon etwas auf dem Brett?
//   solved           ist es gelöst?
//   nearly           Hinweis, wenn alles voll, aber etwas falsch ist
//   finish()         Lösung einsetzen, wenn ein gelöstes Rätsel geöffnet wird
//   mistakes()       Stellen, die der Lösung widersprechen; erase(stelle) leert sie
//   hint()           { text, action, apply(), … } oder null
//   draw({ hint })   Brett zeichnen; gibt { complete, faults } zurück:
//                    fertige Reihen und Flächen (Schlüssel → Felder), Zahl der Regelverstöße
//   feels            Klang zu jedem Zeichen aus pack(); cellOf(stelle) nennt das Feld dazu
//   celebrate(anim)  Bild nach dem Lösen
//   tune             [Töne, Abstand] der Melodie dazu
//   record           was als „gelöst“ gespeichert wird
//   winNote          Zeile unter der Zeit, darf leer sein
//
// Nur wo es anders läuft als sonst:
//   check()          ersetzt mistakes() und erase(): ein Tipp, wenn etwas nicht stimmt, sonst null
//   history          so viele Schritte merkt sich „Zurück“
//   moves            Zahl der Züge; die kleinste bis zur Lösung wird gespeichert
//   resetLabel, resetIcon, resetNote, emptyNote, fineNote   eigene Texte für „Leeren“ und „Prüfen“
// Ein Tipp mit back: n nimmt n Züge zurück, statt etwas einzutragen.

import { LEVEL_NAMES } from './library.js';
import { progressName } from './ids.js';
import { inWords, rivalList, rivals } from './friends.js';
import { grow, ring, wave } from './effects.js';
import { feel, melody } from './feel.js';
import * as online from './online.js';
import { loadGame, loadProgress, saveGame, saveProgress, settings } from './store.js';
import { dateText, formatTime, icon, tips } from './text.js';
import { paint } from './world.js';

const HISTORY = 80; // so viele Schritte merkt sich „Zurück“, wenn das Spiel nichts anderes sagt
const view = document.getElementById('view');

export class Game {
  /** def: Eintrag aus games.js; back: Adresse der Übersicht; next(): { href, label, note } nach dem Lösen */
  constructor(options) {
    this.options = options;
    const { id, def, level, number, date, puzzle, back, next } = options;
    Object.assign(this, { id, def, level, number, date, back, next });
    this.hintShown = null;
    this.redoStack = [];
    this.undoStack = [];
    this.seconds = 0;
    this.hints = 0;
    this.done = false;
    this.play = new def.Play(puzzle, this);
    const saved = loadGame(id);
    this.wasSolved = !!saved?.stars;
    this.first = saved?.first || (saved?.stars && !saved.board ? [saved.seconds, saved.hints] : undefined);
    this.at = saved?.at || 0;
    this.moves = saved?.moves;
    const fits = saved?.board?.length === this.play.pack().length;
    if (fits) {
      this.play.load(saved.board);
      this.undoStack = (saved.undo || []).filter((u) => u.length === saved.board.length);
    } else if (saved?.stars) {
      this.done = true;
      this.play.finish();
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
    this.keep();
  }

  /** Zwischendurch sichern, aber nie mitten in einem Strich: Der wird beim Loslassen gespeichert. */
  keep() {
    if (!this.done && this.before === undefined && this.touched()) this.save();
  }

  touched() {
    return this.undoStack.length > 0 || this.play.touched;
  }

  save() {
    const record = { seconds: this.seconds, hints: this.hints, at: this.at };
    // Einmal gelöst bleibt gelöst, auch während man es erneut spielt.
    if (this.done || this.wasSolved) record.stars = this.play.record;
    if (this.first) record.first = this.first;
    if (this.moves) record.moves = this.moves;
    if (!this.done) {
      record.board = this.play.pack();
      record.undo = this.undoStack.slice(-(this.play.history || HISTORY));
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
    if (this.seconds % 5 === 0) this.keep();
  }

  showTime() {
    this.clock.textContent = formatTime(this.seconds);
    this.clock.hidden = !settings.showTimer;
  }

  render() {
    const { date, def, play } = this;
    const level = LEVEL_NAMES[this.level];
    const title = date ? dateText(date, { weekday: 'long', day: 'numeric', month: 'long' }) : `${level} Nr. ${this.number}`;
    document.title = `${def.name}, ${title} – Sternwarte`;
    view.className = `play play-${def.key}`;
    paint(def.key);
    view.innerHTML = `
      <header class="bar">
        <a class="round" href="${this.back}" aria-label="Zur Übersicht">${icon('back')}</a>
        <h1 class="title">${date ? dateText(date, { weekday: 'short', day: 'numeric', month: 'short' }) : title}<small>${def.name}${date ? `, ${level}` : ''}</small></h1>
        <span class="clock" role="timer" aria-label="Spielzeit"></span>
        <button class="round" data-open="help" aria-label="Anleitung">${icon('help')}</button>
        <button class="round" data-open="settings" aria-label="Einstellungen">${icon('gear')}</button>
      </header>
      <div class="board"></div>
      <div class="panel">
        <div class="tools">
          ${
            play.tools.length
              ? `<div class="modes" role="radiogroup" aria-label="Werkzeug" style="--count:${play.tools.length}">
            ${play.tools.map((t) => `<button role="radio" data-tool="${t.id}">${t.html}</button>`).join('')}
          </div>`
              : '<div class="gauge"></div>'
          }
          <div class="actions">
            <button data-do="undo">${icon('undo')}<span>Zurück</span></button>
            <button data-do="redo">${icon('redo')}<span>Vor</span></button>
            <button data-do="tip">${icon('hint')}<span>Tipp</span></button>
            <button data-do="check">${icon('check')}<span>Prüfen</span></button>
            <button data-do="reset">${icon(play.resetIcon || 'reset')}<span>${play.resetLabel || 'Leeren'}</span></button>
          </div>
        </div>
        <div class="message" aria-live="polite"></div>
      </div>`;
    this.clock = view.querySelector('.clock');
    this.message = view.querySelector('.message');
    play.mount(view.querySelector('.board'));
    view.querySelector('.tools').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.tool) this.setTool(b.dataset.tool);
      else if (b) this[b.dataset.do]();
    });
    view.querySelector('.modes')?.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const ids = play.tools.map((t) => t.id);
      this.setTool(ids[(ids.indexOf(this.tool) + step + ids.length) % ids.length]);
      view.querySelector(`[data-tool="${this.tool}"]`).focus();
    });
    if (play.tools.length) this.setTool(play.tools[0].id);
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

  // --- Züge ---

  /** Ein Strich (Tippen oder Wischen) ist genau ein Rückgängig-Schritt. */
  begin() {
    this.before = this.play.pack();
    this.live = true;
    this.steps = 0;
  }

  commit() {
    if (this.before === undefined) return;
    if (this.play.pack() !== this.before) {
      this.undoStack.push(this.before);
      if (this.undoStack.length > (this.play.history || HISTORY)) this.undoStack.shift();
      this.redoStack = [];
      this.changed();
    }
    this.before = undefined;
  }

  travel(from, to) {
    if (this.done || !from.length || this.before !== undefined) return; // nicht mitten im Strich
    feel('undo');
    to.push(this.play.pack());
    this.play.load(from.pop());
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
      this.play.clear();
      this.render();
      return;
    }
    this.begin();
    this.play.clear();
    this.commit();
    this.draw();
    if (this.undoStack.length) this.say(this.play.resetNote || 'Feld geleert. Mit „Zurück“ holst du den Stand wieder.');
  }

  tip() {
    if (this.done) return;
    if (this.hintShown) {
      this.clearHint();
      this.draw();
      return;
    }
    this.hints++;
    this.showHint(this.play.hint());
  }

  /** Stimmt bis hierhin alles? Das verrät etwas, darum zählt es wie ein Tipp. */
  check() {
    if (this.done) return;
    this.clearHint();
    if (!this.play.touched) {
      this.say(this.play.emptyNote || 'Noch liegt nichts auf dem Brett.');
      this.draw();
      return;
    }
    const now = this.play.pack();
    if (this.checked !== now) this.hints++; // dieselbe Stellung zählt nur einmal
    this.checked = now;
    const problem = this.play.check?.();
    const wrong = this.play.check ? [] : this.play.mistakes();
    if (!problem && !wrong.length) {
      feel('good');
      this.say(this.play.fineNote || 'Bis hierhin stimmt alles.');
      this.draw();
      return;
    }
    feel('bad');
    this.showHint(problem || {
      text: wrong.length === 1 ? 'An einer Stelle stimmt etwas nicht.' : `An ${wrong.length} Stellen stimmt etwas nicht.`,
      wrong: true,
      action: 'Fehler löschen',
      targets: wrong,
      area: [],
      ghosts: [],
      crosses: [],
      apply: () => wrong.forEach((at) => this.play.erase(at)),
    });
  }

  showHint(hint) {
    this.hintShown = hint;
    if (!hint) return;
    this.draw();
    this.message.innerHTML = `
      <p>${this.hintShown.text}</p>
      <div class="message-actions">
        <button class="primary" data-apply>${this.hintShown.action}</button>
        <button data-close>Schließen</button>
      </div>`;
    this.message.className = 'message open hinting';
    this.message.querySelector('[data-close]').onclick = () => {
      this.clearHint();
      this.draw();
    };
    this.message.querySelector('[data-apply]').onclick = () => {
      const { apply, back } = this.hintShown;
      if (back) {
        for (let k = 0; k < back; k++) this.undo();
        return;
      }
      this.begin();
      apply();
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
    this.hintShown = null;
    this.say('');
  }

  changed() {
    this.clearHint();
    this.at = Date.now();
    online.syncSoon();
    if (this.play.solved) {
      this.finish();
      return;
    }
    if (this.play.nearly) this.say(this.play.nearly);
    this.save();
  }

  finish() {
    this.done = true;
    this.first ??= [this.seconds, this.hints, ...(this.play.moves ? [this.play.moves] : [])];
    if (this.play.moves) this.moves = Math.min(this.moves || Infinity, this.play.moves);
    this.play.finish();
    this.save();
    if (!this.date) {
      const name = progressName(this.def.key, this.level);
      const p = loadProgress(name);
      if (!p.solved.includes(this.number)) p.solved.push(this.number);
      p.best = p.best ? Math.min(p.best, this.seconds) : this.seconds;
      saveProgress(name, p);
    }
    online.syncSoon(0);
    online.refreshFriends().catch(() => {}); // dann bleiben die zuletzt geladenen Zeiten stehen
    this.showWin(true);
  }

  showWin(animate) {
    this.play.celebrate(animate);
    if (animate) melody(...this.play.tune, 0.25);
    view.classList.add('finished');
    view.classList.toggle('fresh', animate);
    const hints = this.hints ? ` mit ${tips(this.hints)}` : '';
    const next = this.next();
    this.message.className = 'message open win';
    this.message.innerHTML = `
      <h2>Gelöst!</h2>
      <p><b>${formatTime(this.seconds)}</b>${hints}${this.play.winNote ? `. ${this.play.winNote}` : ''}</p>
      <div data-rivals>${rivalList(this.id)}</div>
      ${next.note || ''}
      <div class="message-actions">
        <a class="primary" href="${next.href}">${next.label}</a>
        <button data-again>Nochmal</button>
      </div>`;
    this.message.querySelector('[data-again]').onclick = () => this.reset();
  }

  /** Beantwortet einen Zug mit Klang und Bewegung, je nachdem was sich geändert hat. */
  respond({ complete, faults }) {
    const { play } = this;
    const now = play.pack();
    const old = this.seen;
    const known = this.complete;
    const worse = faults > this.faults && settings.showErrors;
    Object.assign(this, { seen: now, complete, faults });
    const live = this.live;
    if (this.before === undefined) this.live = false;
    if (!live || this.done || now === old || !play.feels) return;
    const spots = [...now].flatMap((ch, at) => (ch !== old[at] ? [at] : []));
    const kinds = spots.map((at) => play.feels[now[at]]);
    const kind = kinds.find((k) => k !== 'erase') || 'erase';
    feel(worse ? 'bad' : kind, this.steps++);
    const { cells, n } = play.board;
    if (play.cellOf && spots.length < 12) {
      spots.forEach((at, k) => {
        if (kinds[k] === 'star') ring(cells[play.cellOf(at)]);
        if (kinds[k].startsWith('fill')) grow(cells[play.cellOf(at)]);
      });
    }
    const fresh = [...complete].filter(([key]) => !known.has(key)).flatMap(([, list]) => list);
    if (!fresh.length || worse) return;
    feel('line');
    wave(cells, fresh, n, play.cellOf(spots[0]));
  }

  draw() {
    const state = this.play.draw({ hint: this.hintShown });
    this.respond(state);
    if (this.play.gauge) view.querySelector('.gauge').innerHTML = this.play.gauge;
    view.querySelector('[data-do="undo"]').disabled = !this.undoStack.length;
    view.querySelector('[data-do="redo"]').disabled = !this.redoStack.length;
  }
}

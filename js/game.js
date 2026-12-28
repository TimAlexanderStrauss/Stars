// Rahmen für jedes Rätsel: Uhr, Speichern, Zurück und Vor, Tipp, Abschluss.
// Was auf dem Brett passiert, regelt das jeweilige Spiel (js/games/*-play.js):
//
//   tools            [{ id, html }] Werkzeuge, das erste ist vorausgewählt
//   mount(element)   baut das Brett auf
//   pack(), load(s)  Zustand als Text, für Spielstand und Zurück
//   clear()          leeres Brett
//   touched          liegt schon etwas auf dem Brett?
//   solved           ist es gelöst?
//   nearly           Hinweis, wenn alles voll, aber etwas falsch ist
//   finish()         Lösung einsetzen, wenn ein gelöstes Rätsel geöffnet wird
//   hint()           { text, action, apply(), … } oder null
//   draw({ hint })   Brett zeichnen
//   celebrate(anim)  Bild nach dem Lösen
//   record           was als „gelöst“ gespeichert wird
//   winNote          Zeile unter der Zeit, darf leer sein

import { LEVEL_NAMES } from './library.js';
import { progressName } from './ids.js';
import { inWords, rivalList, rivals } from './friends.js';
import * as online from './online.js';
import { loadGame, loadProgress, saveGame, saveProgress, settings } from './store.js';
import { dateText, formatTime, icon, tips } from './text.js';

const HISTORY = 80;
const view = document.getElementById('view');

export class Game {
  /** def: Eintrag aus games.js; next(level, number): Adresse des nächsten Rätsels */
  constructor(options) {
    this.options = options;
    const { id, def, level, number, date, puzzle, next } = options;
    Object.assign(this, { id, def, level, number, date, next });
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
    if (!this.done && this.touched()) this.save();
  }

  touched() {
    return this.undoStack.length > 0 || this.play.touched;
  }

  save() {
    const record = { seconds: this.seconds, hints: this.hints, at: this.at };
    // Einmal gelöst bleibt gelöst, auch während man es erneut spielt.
    if (this.done || this.wasSolved) record.stars = this.play.record;
    if (this.first) record.first = this.first;
    if (!this.done) {
      record.board = this.play.pack();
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
    const { date, def, play } = this;
    const level = LEVEL_NAMES[this.level];
    const title = date ? dateText(date, { weekday: 'long', day: 'numeric', month: 'long' }) : `${level} Nr. ${this.number}`;
    document.title = `${def.name}, ${title} – Stars`;
    view.className = `play play-${def.key}`;
    view.innerHTML = `
      <header class="bar">
        <a class="round" href="#/" aria-label="Zur Übersicht">${icon('back')}</a>
        <h1 class="title">${date ? dateText(date, { weekday: 'short', day: 'numeric', month: 'long' }) : title}<small>${def.name}${date ? `, ${level}` : ''}</small></h1>
        <span class="clock" role="timer" aria-label="Spielzeit"></span>
        <button class="round" data-open="help" aria-label="Anleitung">${icon('help')}</button>
        <button class="round" data-open="settings" aria-label="Einstellungen">${icon('gear')}</button>
      </header>
      <div class="board"></div>
      <div class="panel">
        <div class="tools">
          <div class="modes" role="radiogroup" aria-label="Werkzeug" style="--count:${play.tools.length}">
            ${play.tools.map((t) => `<button role="radio" data-tool="${t.id}">${t.html}</button>`).join('')}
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
    play.mount(view.querySelector('.board'));
    view.querySelector('.tools').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.tool) this.setTool(b.dataset.tool);
      else if (b) this[b.dataset.do]();
    });
    view.querySelector('.modes').addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const ids = play.tools.map((t) => t.id);
      this.setTool(ids[(ids.indexOf(this.tool) + step + ids.length) % ids.length]);
      view.querySelector(`[data-tool="${this.tool}"]`).focus();
    });
    this.setTool(play.tools[0].id);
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
  }

  commit() {
    if (this.before === undefined) return;
    if (this.play.pack() !== this.before) {
      this.undoStack.push(this.before);
      if (this.undoStack.length > HISTORY) this.undoStack.shift();
      this.redoStack = [];
      this.changed();
    }
    this.before = undefined;
  }

  travel(from, to) {
    if (this.done || !from.length) return;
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
    if (this.undoStack.length) this.say('Feld geleert. Mit „Zurück“ holst du den Stand wieder.');
  }

  tip() {
    if (this.done) return;
    if (!this.hintShown) this.hints++;
    this.hintShown = this.play.hint();
    if (!this.hintShown) return;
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
      const { apply } = this.hintShown;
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
    this.first ??= [this.seconds, this.hints];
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
    view.classList.add('finished');
    const hints = this.hints ? ` mit ${tips(this.hints)}` : '';
    this.message.className = 'message open win';
    this.message.innerHTML = `
      <p><strong>Gelöst in ${formatTime(this.seconds)}</strong>${hints}</p>
      ${this.play.winNote ? `<p>${this.play.winNote}</p>` : ''}
      <div data-rivals>${rivalList(this.id)}</div>
      <div class="message-actions">
        <a class="primary" href="${this.date ? '#/' : this.next(this.level, this.number)}">${this.date ? 'Zur Übersicht' : 'Nächstes Rätsel'}</a>
        <button data-again>Nochmal spielen</button>
      </div>`;
    this.message.querySelector('[data-again]').onclick = () => this.reset();
  }

  draw() {
    this.play.draw({ hint: this.hintShown });
    view.querySelector('[data-do="undo"]').disabled = !this.undoStack.length;
    view.querySelector('[data-do="redo"]').disabled = !this.redoStack.length;
  }
}

// Dialog für Profil (Abgleich zwischen Geräten) und Runde mit Freunden.

import * as online from './online.js';
import { loadProfile } from './store.js';

const PROBLEMS = {
  denied: 'Die Datenbank lehnt den Zugriff ab. Sind die Regeln aus firestore.rules eingetragen?',
  offline: 'Gerade keine Verbindung. Dein Stand liegt sicher auf diesem Gerät und wird später abgeglichen.',
};

const attr = (text) => text.replace(/[&"<>]/g, (ch) => `&#${ch.charCodeAt(0)};`);

const codeBox = (code, label) => `
  <div class="code"><output aria-label="${label}">${online.showCode(code)}</output>
    <button class="plain" type="button" data-copy="${online.showCode(code)}">Kopieren</button></div>`;

const field = (form, label, button, extra) => `
  <form data-form="${form}"><label class="field">${label}
    <span class="field-row"><input name="value" autocomplete="off" required ${extra}>
    <button class="primary">${button}</button></span></label></form>`;

const NAME = 'maxlength="20"';
const CODE = 'autocapitalize="characters" autocorrect="off" spellcheck="false"';

function syncLine() {
  const { state, at } = online.status;
  if (PROBLEMS[state]) return `<p class="fine problem">${PROBLEMS[state]}</p>`;
  if (!at) return '<p class="fine">Wird abgeglichen …</p>';
  const time = new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `<p class="fine">Zuletzt abgeglichen um ${time} Uhr.</p>`;
}

export function renderProfile(box) {
  const { code, name, round } = loadProfile();
  // Eine laufende Eingabe nicht durch den Abgleich im Hintergrund wegwischen.
  if (box.contains(document.activeElement) && document.activeElement.matches('input') && box.dataset.code === code) return;
  box.dataset.code = code;
  const body = !code
    ? `
    <p>Mit einem Profil spielst du auf iPhone und iPad am selben Stand weiter und kannst deine Zeiten mit Freunden vergleichen. Ohne Passwort und ohne E-Mail.</p>
    ${field('create', 'Neues Profil: Wie heißt du?', 'Anlegen', `${NAME} placeholder="Spitzname"`)}
    ${field('connect', 'Du hast schon ein Profil?', 'Verbinden', `${CODE} placeholder="Code vom anderen Gerät"`)}`
    : `
    ${field('rename', 'Spitzname', 'Ändern', `${NAME} value="${attr(name)}"`)}
    <h3>Dein Code</h3>
    <p>Gib ihn auf deinem anderen Gerät unter „Du hast schon ein Profil?“ ein. Behalte ihn für dich: Wer ihn kennt, spielt auf deinem Stand.</p>
    ${codeBox(code, 'Dein Profil-Code')}
    ${syncLine()}
    <h3>Runde mit Freunden</h3>
    ${
      round
        ? `<p>Deine Freunde brauchen ein eigenes Profil und geben dort diesen Runden-Code ein. Die Zeiten der Tagesrätsel stehen auf der Startseite unter der Woche.</p>
           ${codeBox(round, 'Runden-Code')}
           <button class="danger" type="button" data-act="leave">Runde verlassen</button>`
        : `<p>Vergleicht eure Zeiten bei den Tagesrätseln. Es zählt der erste Versuch, ohne Tipps schlägt mit Tipps.</p>
           <button class="plain" type="button" data-act="round">Runde gründen</button>
           ${field('join', 'Oder einer Runde beitreten', 'Beitreten', `${CODE} placeholder="Runden-Code"`)}`
    }
    <h3>Profil verlassen</h3>
    <p class="fine">Beim Trennen bleibt dein Fortschritt auf diesem Gerät und online erhalten. Heb dir den Code auf, wenn du zurückkommen willst. Trenne vor dem Löschen zuerst deine anderen Geräte, sonst laden sie ihren Stand wieder hoch.</p>
    <div class="button-row">
      <button class="danger" type="button" data-act="disconnect">Dieses Gerät trennen</button>
      <button class="danger" type="button" data-act="delete">Online-Daten löschen</button>
    </div>`;
  box.innerHTML = `
    <h2 id="profile-title">${code ? 'Dein Profil' : 'Profil und Freunde'}</h2>
    <p class="problem" role="alert" data-problem hidden></p>
    ${body}
    <form method="dialog"><button class="primary">Fertig</button></form>`;
}

export function setupProfile(box, { beforeSync, afterChange }) {
  const fail = (text) => {
    const p = box.querySelector('[data-problem]');
    p.textContent = text;
    p.hidden = !text;
    if (text) p.scrollIntoView({ block: 'nearest' });
  };

  /** Führt eine Online-Aktion aus. Gibt sie einen Text zurück, war etwas falsch. */
  async function run(button, action) {
    fail('');
    button.disabled = true;
    beforeSync();
    let problem;
    try {
      problem = await action();
    } catch (err) {
      const denied = [401, 403].includes(err.status) || err.message === 'denied';
      problem = denied ? PROBLEMS.denied : 'Das hat nicht geklappt. Bist du online? Versuch es gleich nochmal.';
    }
    button.disabled = false;
    if (problem) {
      fail(problem);
      return;
    }
    document.activeElement?.blur();
    renderProfile(box);
    afterChange();
  }

  const forms = {
    create: (v) => online.createProfile(v),
    rename: (v) => online.rename(v),
    connect: async (v) =>
      (await online.connectProfile(v)) ? '' : 'Zu diesem Code gibt es kein Profil. Prüfe die 16 Zeichen.',
    join: async (v) => ((await online.joinRound(v)) ? '' : 'Diese Runde gibt es nicht. Prüfe die 10 Zeichen.'),
  };
  const acts = {
    round: () => online.createRound(),
    leave: () => online.leaveRound(),
    disconnect: async () => online.disconnect(),
    delete: () => online.deleteOnline(),
  };
  const SURE = {
    leave: 'Wirklich verlassen?',
    disconnect: 'Code notiert? Jetzt trennen',
    delete: 'Wirklich online löschen?',
  };

  box.addEventListener('submit', (e) => {
    const kind = e.target.dataset.form;
    if (!kind) return;
    e.preventDefault();
    const value = e.target.elements.value.value.trim();
    if (value) run(e.target.querySelector('button'), () => forms[kind](value));
  });

  box.addEventListener('click', async (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.copy);
        copy.textContent = 'Kopiert';
      } catch {
        getSelection().selectAllChildren(copy.parentElement.querySelector('output'));
      }
      return;
    }
    const button = e.target.closest('[data-act]');
    if (!button) return;
    const { act } = button.dataset;
    if (SURE[act] && !button.dataset.sure) {
      button.dataset.sure = '1';
      button.textContent = SURE[act];
      return;
    }
    run(button, acts[act]);
  });
}

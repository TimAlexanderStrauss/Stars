// Dialog für Konto und Freunde.

import * as auth from './auth.js';
import * as online from './online.js';
import { loadFriends, loadInvite, loadMe, loadSession, saveInvite } from './store.js';

const GOOGLE_HINT = 'Hast du dich mit Google registriert, nimm „Über Google anmelden“.';
const PROBLEMS = {
  EMAIL_EXISTS: `Für diese E-Mail gibt es schon ein Konto. Melde dich damit an. ${GOOGLE_HINT}`,
  INVALID_LOGIN_CREDENTIALS: `E-Mail oder Passwort stimmt nicht. ${GOOGLE_HINT}`,
  INVALID_EMAIL: 'Diese E-Mail-Adresse ist nicht gültig.',
  WEAK_PASSWORD: 'Das Passwort braucht mindestens 6 Zeichen.',
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'Das Passwort ist zu einfach. Nimm ein längeres.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Zu viele Versuche. Warte ein paar Minuten.',
  USER_DISABLED: 'Dieses Konto ist gesperrt.',
  OPERATION_NOT_ALLOWED: 'Diese Art der Anmeldung ist in Firebase noch nicht eingeschaltet.',
  OTHER_ACCOUNT:
    'Auf diesem Gerät liegt noch der Stand eines anderen Kontos. Melde dich damit an, oder lösche ihn in den Einstellungen.',
  CANCELLED: 'Anmeldung bei Google abgebrochen.',
  WRONG_WINDOW:
    'Google hat in einem anderen Fenster geantwortet. Versuch es nochmal. Klappt es in der App nicht, hol dir über „Passwort vergessen?“ ein Passwort für dasselbe Konto.',
  GOOGLE_FAILED: 'Die Antwort von Google war unvollständig. Versuch es nochmal.',
};
PROBLEMS.INVALID_PASSWORD = PROBLEMS.EMAIL_NOT_FOUND = PROBLEMS.INVALID_LOGIN_CREDENTIALS;
PROBLEMS.PASSWORD_LOGIN_DISABLED = PROBLEMS.CONFIGURATION_NOT_FOUND = PROBLEMS.OPERATION_NOT_ALLOWED;

const DENIED = 'Die Datenbank lehnt den Zugriff ab. Sind die Regeln aus firestore.rules eingetragen?';
const OFFLINE = 'Das hat nicht geklappt. Bist du online? Versuch es gleich nochmal.';

export function explain(err) {
  if (PROBLEMS[err.code]) return PROBLEMS[err.code];
  if (err.status === 401 || err.status === 403) return DENIED;
  return err.status >= 400 && err.code ? `Das hat nicht geklappt (${err.code}).` : OFFLINE;
}

const ADD_RESULT = {
  missing: 'Diesen Freundescode gibt es nicht. Prüfe die 8 Zeichen.',
  self: 'Das ist dein eigener Code. Du brauchst den von deinem Freund.',
};
const ADD_NOTE = {
  sent: 'Anfrage gesendet. Sobald sie angenommen ist, seht ihr eure Zeiten.',
  accepted: 'Ihr seid jetzt befreundet.',
  friend: 'Ihr seid schon befreundet.',
};

export const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const GOOGLE_LOGO =
  '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

const field = (label, name, extra) =>
  `<label class="field">${label}<span class="field-row"><input name="${name}" required ${extra}></span></label>`;
const fieldWithButton = (form, label, button, extra) => `
  <form data-form="${form}"><label class="field">${label}
    <span class="field-row"><input name="value" autocomplete="off" required ${extra}>
    <button class="primary">${button}</button></span></label></form>`;

let mode = 'login'; // oder 'register'

function signedOutView() {
  const session = loadSession(); // vorhanden, aber abgelaufen
  const invited = loadInvite();
  const register = mode === 'register' && !session;
  const intro = session
    ? 'Deine Anmeldung ist abgelaufen. Melde dich neu an, dein Fortschritt auf diesem Gerät ist noch da.'
    : `${invited ? 'Für die Freundschaft brauchst du ein Konto. ' : ''}Mit einem Konto spielst du auf iPhone und iPad am selben Stand weiter und siehst, wie deine Freunde abschneiden. Dein bisheriger Fortschritt auf diesem Gerät kommt mit.`;
  return `
    <h2 id="profile-title">${register ? 'Konto anlegen' : 'Anmelden'}</h2>
    <p>${intro}</p>
    <p class="problem" role="alert" data-problem hidden></p>
    <p role="status" data-note hidden></p>
    ${auth.hasGoogle ? `<button class="google" type="button" data-act="google">${GOOGLE_LOGO}Über Google anmelden</button><p class="or"><span>oder mit E-Mail</span></p>` : ''}
    <form data-form="${register ? 'register' : 'login'}" class="login">
      ${register ? field('Spitzname, den Freunde sehen', 'name', 'maxlength="20" autocomplete="nickname"') : ''}
      ${field('E-Mail', 'email', `type="email" autocomplete="username" value="${escape(session?.email || '')}"`)}
      ${field('Passwort', 'password', `type="password" minlength="6" autocomplete="${register ? 'new' : 'current'}-password"`)}
      <button class="primary wide">${register ? 'Konto anlegen' : 'Anmelden'}</button>
    </form>
    <div class="button-row">
      ${session ? '' : `<button class="link" type="button" data-act="${register ? 'to-login' : 'to-register'}">${register ? 'Ich habe schon ein Konto' : 'Neues Konto anlegen'}</button>`}
      ${register ? '' : '<button class="link" type="button" data-act="forgot">Passwort vergessen?</button>'}
    </div>
    <p class="fine">Gespeichert werden E-Mail, Spitzname, Spielstände und Zeiten bei Google Firebase. Freunde sehen nur Spitzname und Zeiten. Du kannst alles jederzeit wieder löschen.</p>
    <form method="dialog"><button class="plain">Schließen</button></form>`;
}

function friendRow(f) {
  const name = escape(f.name);
  if (f.state === 'received') {
    return `<li><span><b>${name}</b> möchte dein Freund sein</span>
      <span class="row-buttons"><button class="primary" type="button" data-act="accept" data-id="${f.id}">Annehmen</button>
      <button class="link" type="button" data-act="remove" data-id="${f.id}">Ablehnen</button></span></li>`;
  }
  if (f.state === 'sent') {
    return `<li><span><b>${name}</b><small>Anfrage gesendet</small></span>
      <button class="link" type="button" data-act="remove" data-id="${f.id}">Zurückziehen</button></li>`;
  }
  const solved = Object.keys(f.results || {}).length;
  return `<li><button class="friend" type="button" data-compare="${f.uid}"><b>${name}</b><small>${solved} gelöst, Zeiten vergleichen</small></button>
    <button class="link" type="button" data-act="remove" data-id="${f.id}" data-sure-text="Wirklich entfernen?" aria-label="${name} entfernen">Entfernen</button></li>`;
}

function syncLine() {
  const { state, at } = online.status;
  if (state === 'denied') return `<p class="fine problem">${DENIED}</p>`;
  if (state === 'offline') {
    return '<p class="fine problem">Gerade keine Verbindung. Dein Stand liegt sicher auf diesem Gerät und wird später abgeglichen.</p>';
  }
  if (!at) return '<p class="fine">Wird abgeglichen …</p>';
  const time = new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `<p class="fine">Spielstand zuletzt abgeglichen um ${time} Uhr.</p>`;
}

function signedInView() {
  const { name, code } = loadMe();
  const friends = loadFriends();
  const order = { received: 0, friend: 1, sent: 2 };
  const rows = [...friends].sort((a, b) => order[a.state] - order[b.state]).map(friendRow);
  const invited = loadInvite();
  return `
    <h2 id="profile-title">${escape(name)}</h2>
    <p class="problem" role="alert" data-problem hidden></p>
    <p role="status" data-note hidden></p>
    <h3>Freunde</h3>
    ${rows.length ? `<ul class="friends">${rows.join('')}</ul>` : '<p>Schick deinem Freund deinen Code oder gib seinen ein.</p>'}
    ${
      code
        ? `<div class="code"><span>Dein Freundescode <output>${online.showCode(code)}</output></span>
           <button class="plain" type="button" data-share>Teilen</button></div>`
        : ''
    }
    ${fieldWithButton('add', 'Freund hinzufügen', 'Anfragen', `autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="AB12-CD34" value="${invited ? online.showCode(invited) : ''}"`)}
    <h3>Konto</h3>
    ${fieldWithButton('rename', 'Spitzname', 'Ändern', `maxlength="20" value="${escape(name)}"`)}
    <p class="fine">Angemeldet als ${escape(loadSession().email)}. Beim Abmelden wird der Spielstand von diesem Gerät entfernt, im Konto bleibt er.</p>
    ${syncLine()}
    <div class="button-row">
      <button class="danger" type="button" data-act="logout">Abmelden</button>
      <button class="danger" type="button" data-act="delete" data-sure-text="Konto und Online-Daten endgültig löschen?">Konto löschen</button>
    </div>
    <form method="dialog"><button class="primary">Fertig</button></form>`;
}

export function renderProfile(box, { force = false } = {}) {
  const view = online.signedIn() ? 'in' : 'out';
  // Eine laufende Eingabe nicht durch den Abgleich im Hintergrund wegwischen.
  const typing = box.contains(document.activeElement) && document.activeElement.matches('input');
  const filled = [...box.querySelectorAll('input')].some((input) => input.value !== input.defaultValue);
  if (!force && box.dataset.view === view && (typing || filled || box.querySelector('[data-sure]'))) return;
  box.dataset.view = view;
  const note = !force && box.querySelector('[data-note]:not([hidden])')?.textContent;
  box.innerHTML = view === 'in' ? signedInView() : signedOutView();
  if (note) show(box, 'note', note);
}

function show(box, kind, text) {
  const p = box.querySelector(`[data-${kind}]`);
  if (!p) return;
  p.textContent = text;
  p.hidden = !text;
  if (text) p.scrollIntoView({ block: 'nearest' });
}

export function setupProfile(box, { beforeSync, afterChange, compare }) {
  /**
   * Führt eine Aktion aus. Rückgabe: { problem } bleibt stehen, sonst wird neu
   * gezeichnet und { note } gezeigt.
   */
  async function run(button, action) {
    show(box, 'problem', '');
    show(box, 'note', '');
    if (button) button.disabled = true;
    let result;
    try {
      beforeSync();
      result = (await action()) || {};
    } catch (err) {
      result = { problem: explain(err) };
    }
    if (button) button.disabled = false;
    if (result.problem) {
      if (box.dataset.view !== (online.signedIn() ? 'in' : 'out')) renderProfile(box, { force: true });
      show(box, 'problem', result.problem);
    } else if (!result.stay) {
      if (online.signedIn()) mode = 'login'; // für das nächste Abmelden
      document.activeElement?.blur();
      renderProfile(box, { force: true });
    }
    if (result.note) show(box, 'note', result.note);
    afterChange();
  }

  const forms = {
    async login({ email, password }) {
      await online.enter(await auth.login(email, password));
    },
    async register({ email, password, name }) {
      await auth.register(email, password);
      await online.enter(name);
    },
    async rename({ value }) {
      await online.rename(value);
      return { note: 'Spitzname geändert.' };
    },
    async add({ value }) {
      const answer = await online.addFriend(value);
      if (ADD_RESULT[answer]) return { problem: ADD_RESULT[answer] };
      saveInvite('');
      return { note: ADD_NOTE[answer] };
    },
  };

  const acts = {
    async google() {
      await auth.goToGoogle();
      return { stay: true };
    },
    async 'to-register'() {
      mode = 'register';
    },
    async 'to-login'() {
      mode = 'login';
    },
    async forgot() {
      const input = box.querySelector('[name=email]');
      if (!input.value.trim() || !input.checkValidity()) {
        input.focus();
        return { problem: 'Trag zuerst oben deine E-Mail ein, dann tippe nochmal auf „Passwort vergessen?“.' };
      }
      await auth.resetPassword(input.value.trim());
      return { stay: true, note: 'Wenn es das Konto gibt, ist eine E-Mail mit einem Link unterwegs. Schau auch im Spam nach.' };
    },
    accept: async ({ id }) => {
      await online.acceptFriend(id);
      return { note: ADD_NOTE.accepted };
    },
    remove: ({ id }) => online.removeFriend(id),
    async logout() {
      if (await online.signOut()) return {};
      return { problem: 'Abmelden geht nur mit Verbindung, sonst ginge dein letzter Stand verloren.' };
    },
    async delete() {
      if (await online.deleteEverything()) return { note: 'Konto gelöscht. Dein Fortschritt auf diesem Gerät bleibt.' };
      return { problem: 'Zur Sicherheit musst du dich dafür frisch anmelden: abmelden, wieder anmelden, dann gleich löschen.' };
    },
  };

  box.addEventListener('submit', (e) => {
    const kind = e.target.dataset.form;
    if (!kind) return;
    e.preventDefault();
    const values = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, k === 'password' ? v : v.trim()]));
    if (Object.values(values).every(Boolean)) run(e.target.querySelector('button'), () => forms[kind](values));
  });

  box.addEventListener('click', async (e) => {
    const friend = e.target.closest('[data-compare]');
    if (friend) {
      compare(friend.dataset.compare);
      return;
    }
    if (e.target.closest('[data-share]')) {
      const { code } = loadMe();
      const url = `${location.href.split('#')[0]}#/freund/${code}`;
      const text = `Spiel mit mir Stars! Mein Freundescode: ${online.showCode(code)}`;
      try {
        if (navigator.share) await navigator.share({ text, url });
        else {
          await navigator.clipboard.writeText(`${text}\n${url}`);
          show(box, 'note', 'Einladung kopiert.');
        }
      } catch (err) {
        if (err.name !== 'AbortError') getSelection().selectAllChildren(box.querySelector('.code output'));
      }
      return;
    }
    const button = e.target.closest('[data-act]');
    if (!button) return;
    const { act, sureText } = button.dataset;
    if (sureText && !button.dataset.sure) {
      button.dataset.sure = '1';
      button.textContent = sureText;
      return;
    }
    run(button, () => acts[act](button.dataset));
  });

  /** Rückkehr von Google: anmelden und das Ergebnis im Dialog zeigen. */
  return async function finishGoogle(answer) {
    renderProfile(box, { force: true });
    if (!box.open) box.showModal();
    show(box, 'note', 'Einen Moment, du wirst angemeldet …');
    await run(null, async () => {
      await online.enter(await auth.finishGoogle(answer));
      return { note: 'Du bist angemeldet.' };
    });
  };
}

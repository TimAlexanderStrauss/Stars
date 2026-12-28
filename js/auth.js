// Anmeldung über Firebase Authentication, direkt über deren REST-Schnittstelle.

import { FIREBASE, HOSTS } from './config.js';
import { loadSession, saveSession, takeReturn, saveReturn } from './store.js';

export const available = Boolean(FIREBASE.projectId && FIREBASE.apiKey);
export const hasGoogle = Boolean(FIREBASE.googleClientId);

/** Angemeldet und mit gültigem Schlüssel; eine abgelaufene Anmeldung zählt nicht. */
export const signedIn = () => available && Boolean(loadSession()?.refresh);

export class RemoteError extends Error {
  constructor(status, code = '') {
    super(code || `HTTP ${status}`);
    this.status = status;
    this.code = code;
  }
}

/** fetch mit Zeitlimit, wirft bei jeder Fehlerantwort einen RemoteError. */
export async function send(url, options) {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout?.(12000), ...options });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new RemoteError(res.status, String(body.error?.message || body[0]?.error?.message || '').split(' : ')[0]);
  return body;
}

const accounts = (action, body) =>
  send(`${HOSTS.auth}/v1/accounts:${action}?key=${FIREBASE.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Firebase-Locale': 'de' },
    body: JSON.stringify(body),
  });

const claims = (jwt) => {
  const text = atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (ch) => ch.charCodeAt(0))));
};

// --- Ausweis für Anfragen, gilt eine Stunde ---

let pass = { uid: '', token: '', until: 0 };
let renewing = null;

const keep = (uid, token, seconds) => {
  pass = { uid, token, until: Date.now() + (Number(seconds) - 300) * 1000 };
  return token;
};

const GONE = ['TOKEN_EXPIRED', 'USER_DISABLED', 'USER_NOT_FOUND', 'INVALID_REFRESH_TOKEN'];

async function renew(session) {
  try {
    const res = await send(`${HOSTS.token}/v1/token?key=${FIREBASE.apiKey}`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: session.refresh }),
    });
    if (loadSession()?.uid === session.uid) saveSession({ ...session, refresh: res.refresh_token });
    return keep(session.uid, res.id_token, res.expires_in);
  } catch (err) {
    // Zum Beispiel nach einer Passwortänderung: neu anmelden, Spielstand bleibt.
    if (GONE.includes(err.code) && loadSession()?.uid === session.uid) saveSession({ ...session, refresh: '' });
    throw err;
  }
}

export async function idToken({ fresh = false } = {}) {
  const session = loadSession();
  if (!session?.refresh) throw new RemoteError(401, 'SIGNED_OUT');
  if (!fresh && pass.uid === session.uid && pass.until > Date.now()) return pass.token;
  renewing ??= renew(session).finally(() => (renewing = null));
  return renewing;
}

/** Löschen erlaubt Firebase nur kurz nach einer echten Anmeldung. */
export const justSignedIn = async () => Date.now() / 1000 - claims(await idToken()).auth_time < 240;

// --- Anmelden ---

function accept(res) {
  if (!res.idToken) throw new RemoteError(0, 'EMAIL_EXISTS');
  // Der Stand auf diesem Gerät gehört noch zu einem anderen Konto: nicht vermischen.
  const old = loadSession();
  if (old && old.uid !== res.localId) throw new RemoteError(0, 'OTHER_ACCOUNT');
  saveSession({ uid: res.localId, email: res.email || '', refresh: res.refreshToken });
  keep(res.localId, res.idToken, res.expiresIn);
  return (res.firstName || res.displayName || '').trim();
}

export async function register(email, password) {
  if (loadSession()) throw new RemoteError(0, 'OTHER_ACCOUNT');
  return accept(await accounts('signUp', { email, password, returnSecureToken: true }));
}

export const login = async (email, password) =>
  accept(await accounts('signInWithPassword', { email, password, returnSecureToken: true }));

export const resetPassword = (email) => accounts('sendOobCode', { requestType: 'PASSWORD_RESET', email });

export const deleteAccount = async () => accounts('delete', { idToken: await idToken() });

// --- Google ---
// Popups öffnen sich in Apps auf dem Home-Bildschirm von iOS nicht. Deshalb geht
// die ganze Seite zu Google und kommt mit der Antwort hinter dem # zurück.

const home = () => new URL('./', location.href).href.split('#')[0];
const random = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function sha256(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function goToGoogle() {
  const state = random();
  const nonce = random();
  saveReturn({ state, nonce, at: Date.now() });
  const query = new URLSearchParams({
    client_id: FIREBASE.googleClientId,
    redirect_uri: home(),
    response_type: 'id_token',
    scope: 'openid email profile',
    nonce: await sha256(nonce),
    state,
    prompt: 'select_account',
  });
  location.assign(`${HOSTS.google}?${query}`);
}

/** Die Antwort von Google aus der Adresse, sonst null. */
export function googleAnswer() {
  const answer = new URLSearchParams(location.hash.slice(1));
  return answer.has('state') && (answer.has('id_token') || answer.has('error')) ? answer : null;
}

export async function finishGoogle(answer) {
  const asked = takeReturn();
  if (answer.get('error') === 'access_denied') throw new RemoteError(0, 'CANCELLED');
  if (!asked || asked.state !== answer.get('state') || Date.now() - asked.at > 15 * 60000) {
    throw new RemoteError(0, 'WRONG_WINDOW');
  }
  const token = answer.get('id_token');
  if (!token || claims(token).nonce !== (await sha256(asked.nonce))) throw new RemoteError(0, 'GOOGLE_FAILED');
  const signIn = (extra) =>
    accounts('signInWithIdp', {
      postBody: new URLSearchParams({ id_token: token, providerId: 'google.com', ...extra }).toString(),
      requestUri: home(),
      returnSecureToken: true,
    });
  try {
    return accept(await signIn({ nonce: asked.nonce }));
  } catch (err) {
    // Die Einmalzahl ist oben schon geprüft; stört sich Firebase daran, geht es ohne.
    if (err.status !== 400) throw err;
    return accept(await signIn());
  }
}

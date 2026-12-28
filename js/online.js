// Spielstand im Konto, Freunde und ihre Zeiten, über Firestore.
//
// Der Spielstand liegt immer zuerst auf dem Gerät. Online liegt eine Kopie;
// beide Seiten werden bei jedem Abgleich zusammengeführt, nie blind überschrieben.

import { FIREBASE, HOSTS } from './config.js';
import { available, deleteAccount, idToken, justSignedIn, send, signedIn } from './auth.js';
import {
  cleanResults, clearAll, exportAll, importAll, loadFriends, loadMe, loadSession, results, saveFriends, saveMe,
  saveSession,
} from './store.js';

const ROOT = `projects/${FIREBASE.projectId}/databases/(default)/documents`;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // ohne I, L, O, U
const CODE_LENGTH = 8;
const NAME_LENGTH = 20;

const newCode = () =>
  [...crypto.getRandomValues(new Uint8Array(CODE_LENGTH))].map((b) => ALPHABET[b % 32]).join('');

/** Tippfehler verzeihen: Kleinschreibung, Striche, O statt 0, I oder L statt 1. */
export function cleanCode(text) {
  return text.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
}
export const showCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;
export const cleanName = (name) => name.trim().slice(0, NAME_LENGTH).trim() || 'Spieler';

// --- Firestore über REST ---

async function call(path, body, retry = true) {
  const token = await idToken();
  const text = body && JSON.stringify(body);
  try {
    return await send(`${HOSTS.store}/v1/${ROOT}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: text,
      // Darf nach dem Schließen der Seite fertig werden (Browser erlauben 64 KB).
      keepalive: !!text && text.length < 60000,
    });
  } catch (err) {
    if (err.status !== 401 || !retry) throw err;
    await idToken({ fresh: true });
    return call(path, body, false);
  }
}

const fromValue = (v) =>
  v.stringValue ?? (v.arrayValue ? (v.arrayValue.values || []).map(fromValue) : Number(v.integerValue ?? 0));
const toValue = (v) => {
  if (typeof v === 'string') return { stringValue: v };
  return Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { integerValue: String(v) };
};
const mapValues = (o, fn) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, fn(v)]));
const plain = (doc) => mapValues(doc.fields, fromValue);

async function getDoc(path) {
  try {
    const doc = await call(`/${path}`);
    return { data: plain(doc), time: doc.updateTime };
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

/** only: nur diese Felder ändern. condition: { exists } oder { updateTime }. */
const putting = (path, data, { only, condition } = {}) => ({
  update: { name: `${ROOT}/${path}`, fields: mapValues(data, toValue) },
  ...(only && { updateMask: { fieldPaths: Object.keys(data) } }),
  ...(condition && { currentDocument: condition }),
});
const deleting = (path) => ({ delete: `${ROOT}/${path}` });
const commit = (...writes) => call(':commit', { writes });

/** Schreiben mit Bedingung: gibt die neue Fassung zurück oder null, wenn ein anderer schneller war. */
async function putIf(path, data, condition) {
  try {
    const res = await commit(putting(path, data, { condition }));
    return res.writeResults[0].updateTime || res.commitTime;
  } catch (err) {
    if ([400, 404, 409, 412].includes(err.status)) return null;
    throw err;
  }
}

// --- Abgleich ---

export const status = { state: 'idle', at: 0 };
const listeners = [];
export const onChange = (fn) => listeners.push(fn);
const tell = (changed) => listeners.forEach((fn) => fn(changed));

let known = null; // zuletzt gesehener Spielstand im Konto: { uid, data, time }
let published = ''; // zuletzt gesehene eigene Zeiten im Konto

const mine = (uid) => loadSession()?.uid === uid;

/** Eigenes Profil holen, beim ersten Mal anlegen. */
async function syncMe(uid) {
  const doc = await getDoc(`players/${uid}`);
  if (!mine(uid)) return;
  if (doc) {
    published = doc.data.results;
    saveMe({ name: doc.data.name, code: doc.data.code });
    return;
  }
  const name = cleanName(loadMe().name);
  const code = newCode();
  const text = JSON.stringify(results());
  await commit(
    putting(`codes/${code}`, { uid, name }, { condition: { exists: false } }),
    putting(`players/${uid}`, { name, code, results: text, updated: Date.now() }, { condition: { exists: false } })
  );
  published = text;
  if (mine(uid)) saveMe({ name, code });
}

async function exchange(pull) {
  const { uid } = loadSession();
  const before = exportAll(false);
  if (known?.uid !== uid) known = null;
  if (pull || !loadMe().code) await syncMe(uid);
  for (let attempt = 0; attempt < 5; attempt++) {
    if (pull || !known) {
      const doc = await getDoc(`saves/${uid}`);
      if (!mine(uid)) return false; // inzwischen abgemeldet
      known = { uid, data: doc?.data.data ?? null, time: doc?.time ?? null };
      if (known.data) importAll(known.data);
    }
    const data = exportAll(false);
    if (data === known.data) break;
    const time = await putIf(
      `saves/${uid}`,
      { data, updated: Date.now() },
      known.time ? { updateTime: known.time } : { exists: false }
    );
    if (time) {
      known = { uid, data, time };
      break;
    }
    pull = true; // Ein anderes Gerät war schneller: holen, zusammenführen, nochmal.
  }
  const text = JSON.stringify(results());
  if (text !== published && mine(uid)) {
    await commit(putting(`players/${uid}`, { results: text, updated: Date.now() }, { only: true, condition: { exists: true } }));
    published = text;
  }
  return exportAll(false) !== before;
}

let running = null;
let queued = null;

/** Läuft nie doppelt; Anfragen währenddessen lösen genau einen weiteren Lauf aus. */
export function sync({ pull = true } = {}) {
  if (!signedIn()) return Promise.resolve();
  if (running) {
    queued = { pull: pull || !!queued?.pull };
    return running;
  }
  running = (async () => {
    let changed = false;
    try {
      changed = await exchange(pull);
      status.state = 'ok';
      status.at = Date.now();
    } catch (err) {
      status.state = !signedIn() ? 'expired' : [401, 403].includes(err.status) ? 'denied' : 'offline';
    }
    running = null;
    tell(changed);
    if (queued) {
      const next = queued;
      queued = null;
      await sync(next);
    }
  })();
  return running;
}

let timer = 0;
/** Nach einem Zug kurz warten, damit nicht jedes Tippen einzeln hochgeht. */
export function syncSoon(delay = 4000) {
  if (!signedIn()) return;
  clearTimeout(timer);
  timer = setTimeout(() => sync({ pull: false }), delay);
}

export function flush() {
  clearTimeout(timer);
  return sync({ pull: false });
}

// --- Konto ---

/** Nach dem Anmelden. Der Name gilt nur, wenn das Konto noch keinen hat. */
export async function enter(name) {
  if (!loadMe().code) saveMe({ name: cleanName(name), code: '' });
  await sync();
  await refreshFriends().catch(() => {});
}

function forget() {
  clearTimeout(timer);
  known = null;
  published = '';
  status.state = 'idle';
  status.at = 0;
}

/** Erst alles ins Konto, dann das Gerät leeren. false, wenn das gerade nicht geht. */
export async function signOut() {
  await flush();
  if (signedIn() && status.state !== 'ok') return false;
  forget();
  clearAll();
  return true;
}

/** Gibt false zurück, wenn man sich dafür erst frisch anmelden muss. */
export async function deleteEverything() {
  if (!(await justSignedIn())) return false;
  clearTimeout(timer);
  await running;
  const { uid } = loadSession();
  const code = loadMe().code;
  const friendships = await friendDocs(uid);
  await commit(
    ...friendships.map((f) => deleting(`friends/${f.id}`)),
    deleting(`saves/${uid}`),
    deleting(`players/${uid}`),
    ...(code ? [deleting(`codes/${code}`)] : [])
  );
  await deleteAccount();
  forget();
  saveSession(null);
  saveMe(null);
  saveFriends(null);
  return true;
}

export async function rename(text) {
  const { uid } = loadSession();
  const { code } = loadMe();
  const name = cleanName(text);
  await commit(
    putting(`players/${uid}`, { name }, { only: true, condition: { exists: true } }),
    putting(`codes/${code}`, { name }, { only: true, condition: { exists: true } })
  );
  saveMe({ name, code });
}

// --- Freunde ---

async function friendDocs(uid) {
  const rows = await call(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'friends' }],
      where: { fieldFilter: { field: { fieldPath: 'members' }, op: 'ARRAY_CONTAINS', value: { stringValue: uid } } },
      limit: 200,
    },
  });
  return rows
    .filter((row) => row.document)
    .map(({ document: doc }) => {
      const { members, from, fromName, toName, state } = plain(doc);
      const other = members.find((m) => m !== uid);
      return {
        id: doc.name.split('/').pop(),
        uid: other,
        name: from === uid ? toName : fromName,
        state: state === 'accepted' ? 'friend' : from === uid ? 'sent' : 'received',
      };
    });
}

/** Holt Freunde, Anfragen und Zeiten. true, wenn sich etwas geändert hat. */
export async function refreshFriends() {
  if (!signedIn()) return false;
  const { uid } = loadSession();
  const list = await friendDocs(uid);
  await Promise.all(
    list
      .filter((f) => f.state === 'friend')
      .map(async (f) => {
        const doc = await getDoc(`players/${f.uid}`).catch((err) => {
          if (err.status === 403) return null; // gerade beendet
          throw err;
        });
        if (doc) f.name = doc.data.name;
        f.results = cleanResults(doc?.data.results);
      })
  );
  if (!mine(uid)) return false;
  list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const changed = JSON.stringify(list) !== JSON.stringify(loadFriends());
  saveFriends(list);
  if (changed) tell(false);
  return changed;
}

/** Ergebnis: 'missing' | 'self' | 'friend' | 'sent' | 'accepted' */
export async function addFriend(text) {
  const code = cleanCode(text);
  const { uid } = loadSession();
  const found = code.length === CODE_LENGTH && (await getDoc(`codes/${code}`))?.data;
  if (!found) return 'missing';
  if (found.uid === uid) return 'self';
  const members = [uid, found.uid].sort();
  const request = { members, from: uid, fromName: loadMe().name, toName: found.name, state: 'pending' };
  let answer = 'sent';
  let created = null;
  try {
    created = await putIf(`friends/${members.join('_')}`, request, { exists: false });
  } catch (err) {
    if (err.status !== 403) throw err; // gibt es schon
  }
  if (!created) {
    const existing = (await friendDocs(uid)).find((f) => f.uid === found.uid);
    if (existing?.state === 'received') {
      await acceptFriend(existing.id);
      return 'accepted';
    }
    answer = existing?.state || 'missing';
  }
  await refreshFriends();
  return answer;
}

export async function acceptFriend(id) {
  await commit(putting(`friends/${id}`, { state: 'accepted' }, { only: true, condition: { exists: true } }));
  await refreshFriends();
}

/** Ablehnen, Anfrage zurückziehen oder Freundschaft beenden. */
export async function removeFriend(id) {
  await commit(deleting(`friends/${id}`));
  await refreshFriends();
}

export { available, signedIn };

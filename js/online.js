// Abgleich zwischen Geräten und Zeiten in einer Runde, über Firestore.
//
// Der Spielstand liegt immer zuerst auf dem Gerät. Online liegt eine Kopie
// unter einem geheimen Code; beide Seiten werden bei jedem Abgleich
// zusammengeführt, nie blind überschrieben.

import { API, PROJECT_ID } from './config.js';
import { dailyResults, exportAll, importAll, loadProfile, mergeProfile, readRound, saveProfile, saveRound } from './store.js';

export const available = PROJECT_ID !== '';

const ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // ohne I, L, O, U
const PROFILE_LENGTH = 16;
const ROUND_LENGTH = 10;

function newCode(length) {
  return [...crypto.getRandomValues(new Uint8Array(length))].map((b) => ALPHABET[b % 32]).join('');
}

/** Tippfehler verzeihen: Kleinschreibung, Striche, O statt 0, I oder L statt 1. */
export function cleanCode(text) {
  return text.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
}

export const showCode = (code) => code.match(code.length === PROFILE_LENGTH ? /.{4}/g : /.{5}/g).join('-');

async function playerId(code) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stars-spieler:${code}`));
  return [...new Uint8Array(hash)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --- Firestore über REST ---

class OnlineError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

async function call(path, body) {
  const text = body && JSON.stringify(body);
  const res = await fetch(`${API}/v1/${ROOT}${path}`, {
    method: body ? 'POST' : 'GET',
    // text/plain erspart die CORS-Voranfrage, so macht es auch das Firebase-SDK.
    headers: body ? { 'Content-Type': 'text/plain' } : undefined,
    body: text,
    cache: 'no-store',
    // Darf nach dem Schließen der Seite fertig werden (Browser erlauben 64 KB).
    keepalive: !!text && text.length < 60000,
    signal: AbortSignal.timeout?.(12000),
  });
  if (!res.ok) throw new OnlineError(res.status);
  return res.json();
}

const plain = (doc) =>
  Object.fromEntries(
    Object.entries(doc.fields || {}).map(([k, v]) => [k, v.stringValue ?? Number(v.integerValue ?? 0)])
  );
const typed = (data) =>
  Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? { stringValue: v } : { integerValue: String(v) }])
  );

async function getDoc(path) {
  try {
    const doc = await call(`/${path}`);
    return { data: plain(doc), time: doc.updateTime };
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

/** condition: { exists: false } oder { updateTime }. Gibt null bei Konflikt zurück. */
async function putDoc(path, data, condition) {
  const write = { update: { name: `${ROOT}/${path}`, fields: typed(data) } };
  if (condition) write.currentDocument = condition;
  try {
    const res = await call(':commit', { writes: [write] });
    return res.writeResults[0].updateTime || res.commitTime;
  } catch (err) {
    if (condition && [400, 404, 409, 412].includes(err.status)) return null;
    throw err;
  }
}

const deleteDoc = (path) => call(':commit', { writes: [{ delete: `${ROOT}/${path}` }] });

// --- Abgleich ---

export const status = { state: 'idle', at: 0 };
const listeners = [];
export const onChange = (fn) => listeners.push(fn);
const tell = (changed) => listeners.forEach((fn) => fn(changed));

let known = null; // zuletzt gesehene Online-Fassung: { code, data, time }
let sentEntry = '';

function payload() {
  const { name, round, at } = loadProfile();
  return JSON.stringify({ ...JSON.parse(exportAll(false)), profile: { name, round, at } });
}

function absorb(text) {
  importAll(text);
  try {
    mergeProfile(JSON.parse(text).profile);
  } catch {
    // Unlesbare Kopie: wird gleich mit dem Stand dieses Geräts ersetzt.
  }
}

async function exchange(pull) {
  const { code } = loadProfile();
  if (!code) return false;
  const before = payload();
  if (known?.code !== code) known = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    if (pull || !known) {
      const doc = await getDoc(`saves/${code}`);
      if (loadProfile().code !== code) return false; // inzwischen getrennt
      known = { code, data: doc?.data.data ?? null, time: doc?.time ?? null };
      if (known.data) absorb(known.data);
    }
    const mine = payload();
    if (mine === known.data) break;
    const time = await putDoc(
      `saves/${code}`,
      { data: mine, updated: Date.now() },
      known.time ? { updateTime: known.time } : { exists: false }
    );
    if (time) {
      known = { code, data: mine, time };
      break;
    }
    pull = true; // Ein anderes Gerät war schneller: holen, zusammenführen, nochmal.
  }
  await publish();
  return payload() !== before;
}

/** Eigene Tageszeiten in die Runde schreiben, falls sich etwas geändert hat. */
async function publish() {
  const { code, name, round } = loadProfile();
  if (!code || !round) return;
  const entry = JSON.stringify([round, name, dailyResults()]);
  if (entry === sentEntry) return;
  await putDoc(`rounds/${round}/players/${await playerId(code)}`, {
    name,
    days: JSON.stringify(dailyResults()),
    updated: Date.now(),
  });
  sentEntry = entry;
}

let running = null;
let queued = null;

/** Läuft nie doppelt; Anfragen währenddessen lösen genau einen weiteren Lauf aus. */
export function sync({ pull = true } = {}) {
  if (!available || !loadProfile().code) return Promise.resolve();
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
      status.state = [401, 403].includes(err.status) ? 'denied' : 'offline';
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
  if (!available || !loadProfile().code) return;
  clearTimeout(timer);
  timer = setTimeout(() => sync({ pull: false }), delay);
}

export function flush() {
  clearTimeout(timer);
  return sync({ pull: false });
}

// --- Profil ---

export async function createProfile(name) {
  saveProfile({ code: newCode(PROFILE_LENGTH), name, round: '' });
  await sync();
  if (status.state !== 'ok') {
    saveProfile({ code: '', name, round: '' });
    throw new Error(status.state);
  }
}

/** true, wenn der Code existiert und dieses Gerät jetzt verbunden ist. */
export async function connectProfile(text) {
  const code = cleanCode(text);
  if (code.length !== PROFILE_LENGTH || !(await getDoc(`saves/${code}`))) return false;
  saveProfile({ code, name: '', round: '' }, 0);
  await sync();
  return true;
}

export function disconnect() {
  known = null;
  sentEntry = '';
  clearTimeout(timer);
  saveProfile({ code: '', name: '', round: '' });
  saveRound(null);
}

export async function deleteOnline() {
  const { code, round } = loadProfile();
  if (round) await deleteDoc(`rounds/${round}/players/${await playerId(code)}`);
  await deleteDoc(`saves/${code}`);
  disconnect();
}

// --- Runde ---

function parsePlayer(doc) {
  const { name, days } = plain(doc);
  const out = { id: doc.name.split('/').pop(), name: String(name).slice(0, 20), days: {} };
  try {
    for (const [day, value] of Object.entries(JSON.parse(days))) {
      if (/^\d{4}-\d\d-\d\d$/.test(day) && Array.isArray(value)) {
        out.days[day] = value.slice(0, 2).map((n) => Math.max(0, Math.trunc(Number(n)) || 0));
      }
    }
  } catch {
    // Beschädigter Eintrag: Name ohne Zeiten zeigen
  }
  return out;
}

const fetchPlayers = async (round) =>
  ((await call(`/rounds/${round}/players?pageSize=30`)).documents || []).map(parsePlayer);

export async function refreshRound() {
  const { code, round } = loadProfile();
  if (!available || !round) return false;
  const me = await playerId(code);
  const players = (await fetchPlayers(round)).map((p) => ({ ...p, me: p.id === me }));
  if (loadProfile().round !== round) return false;
  const changed = JSON.stringify(players) !== JSON.stringify(readRound());
  saveRound(players);
  return changed;
}

async function enterRound(round) {
  saveProfile({ ...loadProfile(), round });
  await sync();
  await refreshRound();
}

export const createRound = () => enterRound(newCode(ROUND_LENGTH));

export async function joinRound(text) {
  const round = cleanCode(text);
  if (round.length !== ROUND_LENGTH || !(await fetchPlayers(round)).length) return false;
  await enterRound(round);
  return true;
}

export async function leaveRound() {
  const { code, round } = loadProfile();
  await deleteDoc(`rounds/${round}/players/${await playerId(code)}`);
  sentEntry = '';
  saveProfile({ ...loadProfile(), round: '' });
  saveRound(null);
  await sync();
}

export async function rename(name) {
  saveProfile({ ...loadProfile(), name });
  await sync();
}

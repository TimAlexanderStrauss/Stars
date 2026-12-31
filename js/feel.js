// Klang und Vibration. Alle Töne entstehen im Browser, es wird nichts geladen.

import { settings } from './store.js';

let audio = null;
let out = null;

// Browser erlauben Ton erst nach einer Berührung, auf dem iPhone erst beim Loslassen.
function wake() {
  if (!settings.sound) return;
  if (!audio) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    // „ambient“: Musik läuft weiter, und der Stummschalter am iPhone gilt.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    audio = new Context();
    out = audio.createGain();
    out.gain.value = 0.5;
    out.connect(audio.destination);
  }
  if (audio.state !== 'running') audio.resume().catch(() => {});
}
for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
  document.addEventListener(type, wake, { capture: true, passive: true });
}

/** Ein Ton: Höhe, Länge, Lautstärke, Wellenform, Zielhöhe, Beginn */
function tone(from, length, { gain = 0.2, type = 'sine', to = from, at = 0 } = {}) {
  const start = audio.currentTime + at;
  const osc = audio.createOscillator();
  const vol = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + length);
  vol.gain.setValueAtTime(0, start);
  vol.gain.linearRampToValueAtTime(gain, start + 0.004);
  vol.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(vol).connect(out);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

/** Glockenton mit einem Oberton */
function bell(pitch, at = 0, gain = 0.16) {
  tone(pitch, 0.5, { gain, at });
  tone(pitch * 2.01, 0.22, { gain: gain * 0.4, at });
}

// Pentatonik: Darin klingt jede Folge gut, egal wie lang der Strich wird.
const SCALE = [0, 2, 4, 7, 9];
const note = (base, step) => base * 2 ** (Math.floor(step / 5) + SCALE[step % 5] / 12);

// step zählt die Felder eines Strichs, damit Wischen eine kleine Leiter ergibt.
const SOUNDS = {
  cross: (step) => tone(note(330, step), 0.055, { gain: 0.13, type: 'triangle', to: note(220, step) }),
  erase: () => tone(260, 0.07, { gain: 0.1, to: 150 }),
  mark: (step) => tone(note(440, step), 0.08, { gain: 0.09 }),
  fill: (step) => tone(note(392, step), 0.09, { gain: 0.16, to: note(440, step) }),
  fill2: (step) => tone(note(262, step), 0.1, { gain: 0.18, to: note(294, step) }),
  slide: (step) => tone(note(196, step), 0.05, { gain: 0.09, type: 'triangle' }),
  land() {
    tone(130, 0.14, { gain: 0.3, to: 62 });
    tone(420, 0.03, { gain: 0.05, type: 'triangle', to: 200 });
  },
  track: (step) => tone(note(294, step), 0.11, { gain: 0.15, type: 'triangle' }),
  star() {
    bell(659);
    bell(988, 0.07, 0.12);
  },
  line: () => [784, 988, 1175].forEach((f, k) => bell(f, 0.08 + k * 0.07, 0.09)),
  bad: () => tone(150, 0.16, { gain: 0.24, type: 'triangle', to: 95 }),
  good: () => [523, 784].forEach((f, k) => bell(f, k * 0.09, 0.12)),
  undo: () => tone(300, 0.08, { gain: 0.1, to: 400 }),
};
const BUZZ = { star: 14, bad: [20, 40, 20], line: 18, cross: 6, fill: 6, fill2: 6, track: 5, slide: 4, land: 12, erase: 4 };

export function feel(name, step = 0) {
  if (!settings.sound) return;
  if (BUZZ[name]) navigator.vibrate?.(BUZZ[name]);
  if (audio?.state === 'running') SOUNDS[name](Math.min(step, 14));
}

/** Kleine Melodie zum Abschluss, Ton für Ton im Takt der Bewegung */
export function melody(count, gap, delay = 0) {
  if (!settings.sound) return;
  navigator.vibrate?.([20, 60, 20, 60, 40]);
  if (audio?.state !== 'running') return;
  for (let k = 0; k < count; k++) bell(note(392, Math.round((k * 10) / Math.max(count - 1, 1))), delay + k * gap, 0.1);
  [523, 659, 784, 1047].forEach((f) => bell(f, delay + count * gap + 0.1, 0.09));
}

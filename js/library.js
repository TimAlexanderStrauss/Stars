// Welche Nummer und welcher Tag gehört zu welchem Rätsel?

import { decode, transform } from './engine.js';
import { CODE_LENGTH, POOLS } from './puzzles.js';

export const LEVEL_NAMES = {
  leicht: 'Leicht',
  mittel: 'Mittel',
  schwer: 'Schwer',
  experte: 'Experte',
};

// Die letzten Rätsel jeder Stufe sind für die Tagesrätsel reserviert.
const DAILY_RESERVE = 200;

function pick(level, index, turn) {
  const code = POOLS[level].slice(index * CODE_LENGTH, (index + 1) * CODE_LENGTH);
  return transform(decode(code), turn);
}

const poolSize = (level) => POOLS[level].length / CODE_LENGTH;
const freeSize = (level) => poolSize(level) - DAILY_RESERVE;

/** Danach beginnt der Vorrat von vorn, gedreht und gespiegelt. */
export const totalNumbers = (level) => freeSize(level) * 8;

export function numbered(level, number) {
  const n = number - 1;
  const size = freeSize(level);
  return pick(level, n % size, Math.floor(n / size) % 8);
}

// Montag bis Sonntag
const WEEK = ['leicht', 'leicht', 'mittel', 'mittel', 'schwer', 'schwer', 'experte'];
const DAY = 86400000;
const EPOCH = Date.UTC(2024, 0, 1); // ein Montag

export function toKey(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function fromKey(key) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(key);
  if (!m) return null;
  const date = new Date(+m[1], +m[2] - 1, +m[3]);
  return toKey(date) === key ? date : null;
}

const dayNumber = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / DAY);

export const weekdayIndex = (date) => (date.getDay() + 6) % 7;
export const dailyLevel = (date) => WEEK[weekdayIndex(date)];
export const FIRST_DAY = new Date(2024, 0, 1);

export function daily(date) {
  const level = dailyLevel(date);
  const day = weekdayIndex(date);
  const week = Math.floor(dayNumber(date) / 7);
  const perWeek = WEEK.filter((l) => l === level).length;
  const n = week * perWeek + (day - WEEK.indexOf(level));
  const index = freeSize(level) + (n % DAILY_RESERVE);
  return pick(level, index, Math.floor(n / DAILY_RESERVE) % 8);
}

export function weekOf(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - weekdayIndex(date));
  return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

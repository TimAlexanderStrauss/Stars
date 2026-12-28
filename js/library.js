// Welche Nummer und welcher Tag gehört zu welchem Rätsel?

export const LEVEL_NAMES = {
  leicht: 'Leicht',
  mittel: 'Mittel',
  schwer: 'Schwer',
  experte: 'Experte',
};

/**
 * Regelt für ein Spiel, welches Rätsel zu welcher Nummer und welchem Tag gehört.
 *   size(level)               Vorrat je Stufe
 *   reserve(level)            die letzten davon sind für die Tagesrätsel
 *   turns                     Drehungen und Spiegelungen; danach beginnt der Vorrat von vorn
 *   freeTurns                 wie viele davon das freie Spiel nutzt
 *   pick(level, index, turn)  liefert das Rätsel
 */
export function makeLibrary({ size, reserve, turns, freeTurns = turns, pick }) {
  const free = (level) => size(level) - reserve(level);
  return {
    total: (level) => free(level) * freeTurns,
    numbered(level, number) {
      const n = number - 1;
      return pick(level, n % free(level), Math.floor(n / free(level)) % turns);
    },
    daily(date) {
      const level = dailyLevel(date);
      const week = Math.floor(dayNumber(date) / 7);
      const perWeek = WEEK.filter((l) => l === level).length;
      const n = week * perWeek + (weekdayIndex(date) - WEEK.indexOf(level));
      return pick(level, free(level) + (n % reserve(level)), Math.floor(n / reserve(level)) % turns);
    },
  };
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

export function weekOf(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - weekdayIndex(date));
  return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

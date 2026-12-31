// Kennungen der Rätsel. Die Sternrätsel waren zuerst da und kommen ohne Vorsatz aus:
//   leicht-12, tag-2026-12-28, bahn.leicht-12, bahn.tag-2026-12-28

export const LEVELS = ['leicht', 'mittel', 'schwer', 'experte'];
export const GAME_KEYS = ['stern', 'tagnacht', 'bahn', 'bild', 'fracht'];

const PATTERN = /^(?:(tagnacht|bahn|bild|fracht)\.)?(?:(tag)-(\d{4}-\d\d-\d\d)|(leicht|mittel|schwer|experte)-(\d{1,5}))$/;

/** { game, kind: 'tag' | Stufe, value } oder null */
export function parseId(id) {
  const m = PATTERN.exec(id);
  return m && { game: m[1] || 'stern', kind: m[2] || m[4], value: m[3] || Number(m[5]) };
}

export const makeId = (game, kind, value) => `${game === 'stern' ? '' : `${game}.`}${kind}-${value}`;

export function hrefOf(id) {
  const { game, kind, value } = parseId(id);
  return `#/${game === 'stern' ? '' : `${game}/`}${kind}/${value}`;
}

/** Unter diesem Namen liegt der Fortschritt einer Stufe. */
export const progressName = (game, level) => (game === 'stern' ? level : `${game}.${level}`);

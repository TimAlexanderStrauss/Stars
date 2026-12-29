// Die Zeichnungen auf den Bändern der Startseite, je eine pro Spiel.
// Alles aus flachen Formen, das Licht kommt immer von links oben.

const STAR =
  'M10.51 4.30Q12.00 1.70 13.49 4.30L15.09 7.10Q15.59 7.96 16.56 8.17L19.72 8.83Q22.65 9.44 20.64 11.66L18.47 14.04Q17.80 14.79 17.91 15.78L18.26 18.98Q18.58 21.96 15.85 20.73L12.91 19.41Q12.00 19.00 11.09 19.41L8.15 20.73Q5.42 21.96 5.74 18.98L6.09 15.78Q6.20 14.79 5.53 14.04L3.36 11.66Q1.35 9.44 4.28 8.83L7.44 8.17Q8.41 7.96 8.91 7.10z';

const small = (x, y, s, fill = '#fff') =>
  `<path fill="${fill}" d="${STAR}" transform="translate(${x} ${y}) scale(${s}) translate(-12 -12)"/>`;

/** Sterntaler mit Gesicht, dazu ein Sternbild */
const star = `
  <path d="M26 40L50 16L74 42M26 40L36 76" fill="none" stroke="#8f8cf5" stroke-width="2.5" stroke-dasharray="1 7" stroke-linecap="round"/>
  ${small(26, 40, 0.75)}${small(50, 16, 1)}${small(36, 78, 0.6)}
  <g transform="translate(128 88) rotate(10) scale(6.3) translate(-12 -12)">
    <clipPath id="a-star"><path d="${STAR}"/></clipPath>
    <path d="${STAR}" fill="#ffdc2e"/>
    <g clip-path="url(#a-star)"><path d="${STAR}" fill="#fff08a" transform="translate(-2.2 -2.4)"/><path d="${STAR}" fill="#ffdc2e" transform="translate(-.9 -.8) translate(12 12) scale(.93) translate(-12 -12)"/><path d="M24 2Q20 20 2 22L24 26z" fill="#ffb300" opacity=".55"/></g>
    <use href="#i-face" width="24" height="24" class="a-face"/>
  </g>`;

/** Ringplanet auf seiner Bahn, mit Mond */
const orbit = `
  <path d="M-10 128C40 158 190 120 214 40" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="3" stroke-dasharray="1 9" stroke-linecap="round"/>
  <g transform="translate(118 78) rotate(-16)">
    <path d="M-84 0A84 21 0 0184 0" fill="none" stroke="#fff3d6" stroke-width="11"/>
    <clipPath id="a-planet"><circle r="50"/></clipPath>
    <circle r="50" fill="#ff5a3d"/>
    <g clip-path="url(#a-planet)">
      <path d="M-60-30Q0-14 60-32V-18Q0 0-60-16zM-60 14Q0 34 60 10V20Q0 44-60 24z" fill="#ff8a5e"/>
      <path d="M22-56Q34 20-34 44L10 70 70 40 60-40z" fill="#d9304a" opacity=".5"/>
    </g>
    <path d="M-84 0A84 21 0 0084 0" fill="none" stroke="#fff3d6" stroke-width="11"/>
    <path d="M10 20.8A84 21 0 0084 0" fill="none" stroke="#e8c9a0" stroke-width="11"/>
  </g>
  <g transform="translate(34 3)"><circle cx="34" cy="138" r="13" fill="#fff3d6"/><path d="M41 127A13 13 0 0124 146.300A13 13 0 1041 127z" fill="#e8c9a0"/></g>
  ${small(38, 30, 0.9)}${small(188, 132, 0.6)}`;

/** Ein Herz aus Kästchen, wie es im Rätsel erscheint */
const heart = [' ## ##', '#######', '#######', ' #####', '  ###', '   #']
  .flatMap((row, r) => [...row].map((ch, c) => (ch === '#' ? `<path fill="${(r + c) % 3 ? '#e8265e' : '#ff4f7f'}" d="M${c * 8} ${r * 8}h7.200v7.200h-7.200z"/>` : '')))
  .join('');

/** Fernrohr, das ein Bild am Himmel gefunden hat */
const scope = `
  <path d="M88 84L-6-8 66-30 112 60z" fill="#fff" opacity=".38"/>
  <g transform="translate(14 14)">${heart}</g>
  <path d="M136 98L112 164M140 98L142 166M144 98L176 164" stroke="#16123f" stroke-width="7" stroke-linecap="round"/>
  <g transform="translate(138 90) rotate(45)">
    <path d="M-56-21H4V21H-56z" fill="#3a37b8"/><path d="M-56 5H4V21H-56z" fill="#26237f"/>
    <path d="M4-15H46V15H4z" fill="#5a57e0"/><path d="M4 4H46V15H4z" fill="#3a37b8"/>
    <rect x="-66" y="-26" width="15" height="52" rx="5" fill="#ffdc2e"/><path d="M-66 8H-51V21Q-51 26-56 26H-61Q-66 26-66 21z" fill="#ffb300"/>
    <rect x="-2" y="-22" width="10" height="44" rx="4" fill="#ffdc2e"/><path d="M-2 7H8V18Q8 22 4 22H2Q-2 22-2 18z" fill="#ffb300"/>
    <rect x="44" y="-10" width="17" height="20" rx="4" fill="#16123f"/>
  </g>
  <circle cx="140" cy="98" r="9" fill="#ffdc2e"/><circle cx="140" cy="98" r="3.5" fill="#16123f"/>`;

const rays = [100, 128, 156, 184, 212, 240, 268]
  .map((a) => `<path d="M-9-66L0-86 9-66z" transform="rotate(${a + 180 - 10})" fill="#ffdc2e"/>`)
  .join('');

/** Halb Sonne, halb Mond: eine Hälfte wach, die andere schläft */
const daynight = `
  <g transform="translate(112 92)">
    ${rays}
    <path d="M0-56A56 56 0 000 56z" fill="#ffdc2e"/><path d="M-10-50A52 52 0 00-50 8 60 60 0 01-10-50z" fill="#fff08a"/>
    <path d="M0-56A56 56 0 010 56z" fill="#2c2a94"/><path d="M30-47A56 56 0 010 56V44A62 62 0 0030-47z" fill="#1d1a66"/>
    <circle cx="26" cy="-26" r="7" fill="#4744c4"/><circle cx="38" cy="22" r="5" fill="#4744c4"/><circle cx="14" cy="38" r="4" fill="#4744c4"/>
    <circle cx="-20" cy="-4" r="5.5" fill="#16123f"/>
    <path d="M13-5Q20 3 27-5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
    <path d="M-15 15Q-8 24 0 24" fill="none" stroke="#16123f" stroke-width="4.5" stroke-linecap="round"/><path d="M0 24Q9 24 15 15" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
  </g>
  ${small(186, 40, 0.8)}${small(192, 108, 0.55)}${small(168, 146, 0.45)}`;

const PICTURES = { stern: star, bahn: orbit, bild: scope, tagnacht: daynight };

export const art = (key) => `<svg class="art" viewBox="0 0 200 160" aria-hidden="true">${PICTURES[key]}</svg>`;

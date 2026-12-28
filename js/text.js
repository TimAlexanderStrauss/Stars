// Kleine Helfer für Texte und Symbole.

export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;

export const escape = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export const formatTime = (s) => {
  const p = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
};

export const dateText = (d, opt) => d.toLocaleDateString('de-DE', opt);

export const tips = (n) => `${n} ${n === 1 ? 'Tipp' : 'Tipps'}`;

/** 'a', 'a und b', 'a, b und c' */
export const listText = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}`);

export const place = (n, i) => `Zeile ${Math.floor(i / n) + 1}, Spalte ${(i % n) + 1}`;

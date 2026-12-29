// Jede Seite hat ihre eigene Farbwelt: die Startseite, und je Spiel eine.

const root = document.documentElement;
const bars = document.querySelectorAll('meta[name="theme-color"]');

/** Färbt die Seite und die Leiste des Browsers. Ohne Angabe wird nur neu gelesen. */
export function paint(world = root.dataset.world) {
  root.dataset.world = world;
  const color = getComputedStyle(root).backgroundColor;
  for (const bar of bars) bar.content = color;
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => paint());

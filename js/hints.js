// Übersetzt Schritte des logischen Lösers in erklärte Tipps.

import {
  CELLS, EMPTY, STAR, CROSS, N, STARS, colOf, rowOf, nextStep, directCrosses,
} from './engine.js';

function within(g) {
  if (g < N) return `in Zeile ${g + 1}`;
  if (g < 2 * N) return `in Spalte ${g - N + 1}`;
  return 'in der getönten Region';
}
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const starsWord = (n) => (n === 1 ? 'einen Stern' : `${n} Sterne`);

function lineSpan(lines) {
  const rows = lines[0] < N;
  const a = (lines[0] % N) + 1;
  const b = (lines.at(-1) % N) + 1;
  if (a === b) return { name: rows ? `Zeile ${a}` : `Spalte ${a}`, one: true };
  const many = rows ? 'Zeilen' : 'Spalten';
  return { name: b === a + 1 ? `${many} ${a} und ${b}` : `${many} ${a} bis ${b}`, one: false };
}

function describe(step, val, groups) {
  const open = (g) => STARS - groups[g].filter((i) => val[i] === STAR).length;
  if (step.tech === 'direct') {
    return {
      text: 'Rund um gesetzte Sterne und in Reihen oder Regionen, die schon zwei Sterne haben, ist kein Platz mehr. Dort kommt überall ein X hin.',
      area: [],
    };
  }
  const area = step.group === undefined ? [] : groups[step.group];
  const one = step.crosses.length === 1;
  if (step.tech === 'fit') {
    const where = capital(within(step.group));
    let text;
    if (step.stars.length === open(step.group)) {
      text =
        step.stars.length === 1
          ? `${where} ist nur noch ein Feld für den fehlenden Stern frei.`
          : `${where} passen die beiden Sterne nur noch auf eine Weise.`;
    } else if (step.stars.length) {
      text = `${where} gibt es noch mehrere Möglichkeiten, aber hier steht bei jeder ein Stern.`;
    } else {
      text = `${where} fehlen noch zwei Sterne. Ein Stern auf ${one ? 'diesem Feld' : 'einem dieser Felder'} ließe dem zweiten keinen Platz. Also X.`;
    }
    return { text, area };
  }
  if (step.tech === 'touch') {
    const who = open(step.group) === 1 ? 'der fehlende Stern' : 'die beiden Sterne';
    const verb = open(step.group) === 1 ? 'landet' : 'landen';
    return {
      text: `Egal, wo ${who} ${within(step.group)} ${verb}: ${one ? 'Dieses Feld wird' : 'Diese Felder werden'} immer berührt. Also X.`,
      area,
    };
  }
  if (step.tech === 'count') {
    const span = lineSpan(step.lines);
    const verb = span.one ? 'braucht' : 'brauchen zusammen';
    const inside = new Set(step.lines.flatMap((g) => groups[g]));
    const cells = step.regions.flatMap((g) => groups[g]);
    const tinted = step.partial ? cells : cells.filter((i) => inside.has(i));
    const several = step.regions.length > 1;
    const text =
      step.mode === 'min'
        ? `${span.name} ${verb} noch ${starsWord(step.want)}. Genau so viele ${several ? 'müssen die getönten Regionen' : 'muss die getönte Region'} dort mindestens unterbringen. Für alles andere bleibt nichts übrig.`
        : `${span.name} ${verb} noch ${starsWord(step.want)}. Mehr als das ${several ? 'können die getönten Regionen' : 'kann die getönte Region'} dort nicht liefern, also ${several ? 'müssen sie' : 'muss sie'} es voll ausschöpfen.`;
    return { text, area: tinted };
  }
  if (step.tech === 'blocked') {
    return {
      text: `Mit einem Stern hier wäre ${within(step.group)} kein Platz mehr für zwei Sterne. Also X.`,
      area,
    };
  }
  const k = step.forced.length;
  const chain = k === 0 ? 'mehrere X' : k === 1 ? 'einen weiteren Stern (blass)' : `${k} weitere Sterne (blass)`;
  return {
    text: `Spiel es in Gedanken durch: Ein Stern hier erzwingt ${chain}. Danach ist ${within(step.group)} kein Platz mehr für zwei Sterne. Also X.`,
    area,
    ghosts: step.forced,
  };
}

/**
 * Nächster Tipp für das Brett des Spielers.
 * Fehler gehen vor, danach der einfachste logische Schritt.
 */
export function makeHint(val, solution, groups, autoCross) {
  const isStar = new Set(solution);
  for (let i = 0; i < CELLS; i++) {
    const wrongStar = val[i] === STAR && !isStar.has(i);
    const wrongCross = val[i] === CROSS && isStar.has(i);
    if (wrongStar || wrongCross) {
      return {
        text: wrongStar
          ? `Der Stern in Zeile ${rowOf(i) + 1}, Spalte ${colOf(i) + 1} ist falsch.`
          : `Das X in Zeile ${rowOf(i) + 1}, Spalte ${colOf(i) + 1} ist falsch.`,
        wrong: true,
        action: 'Feld leeren',
        area: [],
        ghosts: [],
        crosses: [],
        targets: [i],
        changes: [[i, EMPTY]],
      };
    }
  }
  const v = val.slice();
  if (autoCross) for (const i of directCrosses(v, groups)) v[i] = CROSS;
  const step = nextStep(v, groups);
  if (!step) return null;
  // Erst die Sterne: die X daneben ergeben sich danach von selbst.
  if (step.tech === 'fit' && step.stars.length) step.crosses = [];
  const { ghosts = [], ...about } = describe(step, v, groups);
  return {
    ...about,
    ghosts: [...ghosts, ...step.stars],
    crosses: step.crosses,
    action: 'Eintragen',
    targets: [...step.stars, ...step.crosses],
    changes: [...step.stars.map((i) => [i, STAR]), ...step.crosses.map((i) => [i, CROSS])],
  };
}

// Gemeinsames Denkgerüst für „Tag und Nacht“ und „Umlaufbahn“.
//
// Beide Spiele bestehen aus Ja/Nein-Fragen (Feld hell oder dunkel, Bahn oder
// keine). Geschlossen wird immer gleich: Führt eine Antwort sofort zu einem
// Widerspruch, gilt die andere. Reicht das nicht, denkt man einige Züge voraus.
// Weil jeder Schluss ein Beweis ist, hat ein so gelöstes Rätsel genau eine Lösung.
//
// Ein Modell liefert:
//   size                 Anzahl der Fragen
//   clash(state, i)      Widerspruch nach dem Setzen von Frage i, sonst null
//   near(state, i)       Fragen, die sich dadurch neu entscheiden könnten
// Antworten sind 1 und 2, offen ist 0.

/** Alle sofortigen Schlüsse, beginnend bei `queue`. Gibt einen Widerspruch oder null zurück. */
function spread(model, state, queue, limit, trail) {
  const waiting = new Uint8Array(model.size);
  for (const i of queue) waiting[i] = 1;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    waiting[i] = 0;
    if (state[i]) continue;
    let fits = 0;
    let bad = null;
    for (let v = 1; v <= 2; v++) {
      state[i] = v;
      const clash = model.clash(state, i);
      if (clash) bad = clash;
      else fits |= v;
    }
    state[i] = 0;
    if (!fits) return bad;
    if (fits === 3) continue;
    state[i] = fits;
    trail.push(i);
    if (trail.length >= limit) return null;
    for (const n of model.near(state, i)) {
      if (!state[n] && !waiting[n]) {
        waiting[n] = 1;
        queue.push(n);
      }
    }
  }
  return null;
}

/** Leichtester sofortiger Schluss: { i, value, clash } oder null. */
export function directStep(model, state) {
  let best = null;
  for (let i = 0; i < model.size; i++) {
    if (state[i]) continue;
    for (let v = 1; v <= 2; v++) {
      state[i] = v;
      const clash = model.clash(state, i);
      if (clash && (!best || clash.cost < best.clash.cost)) best = { i, value: 3 - v, clash, length: 0 };
    }
    state[i] = 0;
  }
  return best;
}

/**
 * Kürzeste Gedankenkette, die eine Antwort ausschließt. Kurze Ketten werden zuerst
 * gesucht. `quick` nimmt die erstbeste, das genügt beim Erzeugen von Rätseln.
 */
export function chainStep(model, state, maxLength, quick = false) {
  for (let reach = 2; ; reach = Math.min(maxLength, reach * 2)) {
    let best = null;
    for (let i = 0; i < model.size; i++) {
      if (state[i]) continue;
      for (let v = 1; v <= 2; v++) {
        const limit = best ? best.length - 1 : reach;
        if (limit < 1) return best;
        const trial = state.slice();
        trial[i] = v;
        const trail = [];
        const clash = spread(model, trial, model.near(trial, i).filter((n) => !trial[n]), limit, trail);
        if (clash) best = { i, value: 3 - v, clash, length: trail.length + 1, trail, values: trail.map((n) => trial[n]) };
        if (clash && quick) return best;
      }
    }
    if (best || reach >= maxLength) return best;
  }
}

/** Nächster menschlicher Schritt: erst sofortige Schlüsse, dann Ketten. */
export const nextStep = (model, state, maxLength = 40) =>
  directStep(model, state) || chainStep(model, state, maxLength);

/**
 * Löst so weit wie möglich. { solved, state, direct, chains: [Längen], hardest }
 * hardest ist der größte Aufwand unter den sofortigen Schlüssen.
 */
export function solveLogically(model, start, maxLength = 40, maxChains = Infinity, quick = false) {
  const state = Uint8Array.from(start);
  const chains = [];
  let hardest = 0;
  let direct = 0;
  for (;;) {
    // Alles Leichte auf einmal, das ist schneller und für die Einstufung gleich.
    for (;;) {
      const found = [];
      let cheapest = Infinity;
      for (let i = 0; i < model.size; i++) {
        if (state[i]) continue;
        for (let v = 1; v <= 2; v++) {
          state[i] = v;
          const clash = model.clash(state, i);
          if (clash) {
            found.push([i, 3 - v, clash.cost]);
            cheapest = Math.min(cheapest, clash.cost);
          }
        }
        state[i] = 0;
      }
      if (!found.length) break;
      for (const [i, v, cost] of found) {
        if (cost > cheapest) continue;
        if (state[i] && state[i] !== v) return { solved: false, state, chains, hardest, direct };
        state[i] = v;
        if (model.clash(state, i)) return { solved: false, state, chains, hardest, direct };
        direct++;
      }
      hardest = Math.max(hardest, cheapest);
    }
    if (!state.includes(0)) break;
    const step = chains.length < maxChains && maxLength > 0 ? chainStep(model, state, maxLength, quick) : null;
    if (!step) return { solved: false, state, chains, hardest, direct };
    state[step.i] = step.value;
    if (model.clash(state, step.i)) return { solved: false, state, chains, hardest, direct };
    chains.push(step.length);
  }
  return { solved: true, state, chains, hardest, direct };
}

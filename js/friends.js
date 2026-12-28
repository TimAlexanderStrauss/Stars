// Vergleich mit Freunden: Zeiten je Tag und je Rätsel.

import { LEVELS, hrefOf, makeId, parseId } from './ids.js';
import { LEVEL_NAMES, fromKey, toKey } from './library.js';
import * as online from './online.js';
import { loadFriends, results } from './store.js';
import { dateText, escape, formatTime, tips } from './text.js';

const friends = () => (online.signedIn() ? loadFriends().filter((f) => f.state === 'friend') : []);
const score = ([seconds, hints]) => seconds + hints * 1e6; // ohne Tipps schlägt mit Tipps

/** Eine Zelle mit Zeit und Tipps; best hebt die bessere hervor. */
function timeCell(result, best) {
  if (!result) return '<td><span aria-label="nicht gelöst">–</span></td>';
  const time = formatTime(result[0]);
  return `<td>${best ? `<b>${time}</b><span class="sr">, am besten</span>` : time}${result[1] ? `<small>${tips(result[1])}</small>` : ''}</td>`;
}

/** Zeiten der Woche in einem Spiel, Spalte für Spalte unter den Tagen. */
export function weekTable(game, week) {
  const others = friends();
  if (!others.length) return '';
  const keys = week.map((d) => makeId(game, 'tag', toKey(d)));
  const players = [{ name: 'Du', results: results() }, ...others];
  const best = keys.map((k) => Math.min(...players.map((p) => (p.results?.[k] ? score(p.results[k]) : Infinity))));
  const rows = players.map((p) => {
    const cells = keys.map((k, i) => timeCell(p.results?.[k], p.results?.[k] && score(p.results[k]) === best[i]));
    const name = p.uid ? `<button data-compare="${p.uid}">${escape(p.name)}</button>` : p.name;
    return `<tr><th scope="rowgroup" colspan="7">${name}</th></tr><tr>${cells.join('')}</tr>`;
  });
  return `<table class="week-table"><caption class="sr">Zeiten von dir und deinen Freunden, Montag bis Sonntag</caption><tbody>${rows.join('')}</tbody></table>`;
}

/** Wie haben Freunde dieses eine Rätsel gelöst? */
export function rivals(id) {
  return friends()
    .filter((f) => f.results?.[id])
    .map((f) => ({ name: escape(f.name), result: f.results[id] }))
    .sort((a, b) => score(a.result) - score(b.result));
}

export const inWords = ([seconds, hints]) => `${formatTime(seconds)}${hints ? ` mit ${tips(hints)}` : ''}`;

export function rivalList(id) {
  const mine = results()[id];
  const list = rivals(id);
  if (!mine || !list.length) return '';
  const all = [{ name: 'Du', result: mine }, ...list].sort((a, b) => score(a.result) - score(b.result));
  return `<ol class="ranking">${all.map((p) => `<li><b>${p.name}</b> ${inWords(p.result)}</li>`).join('')}</ol>`;
}

/** Inhalt des Vergleichsfensters oder '' */
export function comparison(uid, games) {
  const friend = friends().find((f) => f.uid === uid);
  if (!friend) return '';
  const mine = results();
  const theirs = friend.results || {};
  const name = escape(friend.name);
  const tally = (ids) => {
    const both = ids.filter((id) => mine[id] && theirs[id]);
    return {
      both: both.length,
      wins: both.filter((id) => score(mine[id]) < score(theirs[id])).length,
      losses: both.filter((id) => score(mine[id]) > score(theirs[id])).length,
    };
  };
  const all = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].map((id) => ({ id, ...parseId(id) }));

  const table = (list) => {
    list.sort((a, b) => (a.value < b.value ? 1 : -1));
    const rows = list.map(({ id, kind, value }) => {
      const label = kind === 'tag' ? dateText(fromKey(value), { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' }) : `Nr. ${value}`;
      const [a, b] = [mine[id], theirs[id]];
      return `<tr><th scope="row"><a href="${hrefOf(id)}">${label}</a></th>${timeCell(a, a && b && score(a) < score(b))}${timeCell(b, a && b && score(b) < score(a))}</tr>`;
    });
    return `<table class="compare-table"><thead><tr><td></td><th scope="col">Du</th><th scope="col">${name}</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  };
  const kinds = [['tag', 'Tagesrätsel'], ...LEVELS.map((l) => [l, LEVEL_NAMES[l]])];
  const parts = games.map((def) => {
    const own = all.filter((x) => x.game === def.key);
    if (!own.length) return '';
    const { both, wins, losses } = tally(own.map((x) => x.id));
    const inner = kinds.map(([kind, title]) => {
      const list = own.filter((x) => x.kind === kind);
      if (!list.length) return '';
      return `<details ${kind === 'tag' ? 'open' : ''}><summary>${title}<small>du ${list.filter((x) => mine[x.id]).length}, ${name} ${list.filter((x) => theirs[x.id]).length}</small></summary>${table(list)}</details>`;
    });
    return `<h3>${def.name}${both ? ` <small>${wins} : ${losses}</small>` : ''}</h3>${inner.join('')}`;
  });
  const sum = tally(all.map((x) => x.id));
  return `
    <h2 id="compare-title">Du und ${name}</h2>
    <p>${
      sum.both
        ? `${sum.both === 1 ? 'Ein Rätsel habt' : `${sum.both} Rätsel habt`} ihr beide gelöst. Du warst ${sum.wins}‑mal besser, ${name} ${sum.losses}‑mal.`
        : 'Ihr habt noch kein gemeinsames Rätsel gelöst.'
    } Es zählt der erste Versuch, ohne Tipps schlägt mit Tipps.</p>
    ${parts.join('') || '<p class="fine">Hier stehen eure Zeiten, sobald einer von euch ein Rätsel löst.</p>'}
    <form method="dialog"><button class="primary">Fertig</button></form>`;
}

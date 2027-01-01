// Alle Spiele mit Namen, Rätselvorrat, Oberfläche und Anleitung.

import { figure as starFigure, miniConstellation } from './board.js';
import * as star from './games/star-play.js';
import * as daynight from './games/daynight-play.js';
import * as orbit from './games/orbit-play.js';
import * as picture from './games/picture-play.js';
import * as cargo from './games/cargo-play.js';

const fig = (svg, caption) => `<figure>${svg}<figcaption>${caption}</figcaption></figure>`;

export const GAMES = [
  {
    key: 'stern',
    name: 'Sterne',
    goal: 'Zwei in jeder Reihe, und keiner berührt den anderen',
    Play: star.StarPlay,
    library: star.library,
    mini: (puzzle, saved) => miniConstellation(saved.stars),
    levels: {
      leicht: 'Ohne Vorausdenken lösbar',
      mittel: 'Reihen zusammenzählen, Sackgassen sehen',
      schwer: 'Ab und zu ein paar Züge vorausdenken',
      experte: 'Lange Gedankenketten',
    },
    help: `
      <p>Setze Sterne, bis in <b>jeder Zeile, jeder Spalte und jeder Region genau zwei</b> liegen. Sterne dürfen sich <b>nie berühren</b>, auch nicht über Eck.</p>
      <h3>Bedienung</h3>
      <ul>
        <li>Einmal tippen setzt ein X, zweimal einen Stern, dreimal leert das Feld.</li>
        <li>Wischen streicht mehrere Felder aus. Von einem X aus wischen löscht sie wieder.</li>
        <li>Eine Region mit zwei Sternen wird gelb.</li>
        <li>Mit den Farben markierst du Felder, in denen du einen Stern vermutest.</li>
        <li class="keys">Tastatur: Pfeile, Leertaste, <kbd>S</kbd> Stern, <kbd>X</kbd> Kreuz, <kbd>1</kbd> und <kbd>2</kbd> Farben, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück. Rechtsklick setzt direkt einen Stern.</li>
      </ul>
      <h3>Drei Kniffe für den Anfang</h3>
      <div class="tricks">
        ${fig(starFigure(['xxxxx', 'x*x*x', 'xxxxx'], ['aaaaa', 'abbba', 'aaaaa']), 'Drei Felder in einer Reihe: Die Sterne müssen an die Enden.')}
        ${fig(starFigure(['.xx.', '....', '.xx.'], ['aaaa', 'abba', 'aaaa'], ['11', '12']), 'Einer der zwei getönten Plätze wird ein Stern. Darüber und darunter ist nichts mehr frei.')}
        ${fig(starFigure(['....xx', '....xx', '......'], ['aabbcc', 'aabbcc', 'dddccc'], ['00', '01', '10', '11', '02', '03', '12', '13']), 'Zwei Regionen füllen zwei Zeilen: Sie liefern dort schon alle vier Sterne.')}
      </div>`,
  },
  {
    key: 'tagnacht',
    name: 'Tag & Nacht',
    goal: 'Helle und dunkle Flächen, jede genau so groß wie ihre Zahl',
    Play: daynight.DayNightPlay,
    library: daynight.library,
    mini: daynight.mini,
    levels: {
      leicht: '6 × 6, ohne Vorausdenken',
      mittel: '7 × 7, kurze Gedankenketten',
      schwer: '8 × 8, öfter vorausdenken',
      experte: '9 × 9, viele Gedankenketten',
    },
    help: `
      <p>Färbe jedes Feld <b>hell oder dunkel</b>. Felder gleicher Farbe, die Seite an Seite liegen, bilden eine Fläche. In <b>jeder Fläche steht genau eine Zahl</b>, und die sagt, wie viele Felder sie hat. Über Eck dürfen sich gleiche Farben berühren.</p>
      <p>Ein <b>?</b> zählt wie eine Zahl, verrät aber die Größe nicht.</p>
      <h3>Bedienung</h3>
      <ul>
        <li>Einmal tippen färbt hell, zweimal dunkel, dreimal leert das Feld.</li>
        <li>Wischen zieht die Farbe weiter, mit der du anfängst.</li>
        <li>Mit „Hell“ oder „Dunkel“ färbt jeder Strich gleich in dieser Farbe.</li>
        <li>Felder mit Punkt sind vorgegeben. Eine blasse Zahl heißt: Diese Fläche ist fertig.</li>
        <li class="keys">Tastatur: Pfeile, Leertaste, <kbd>H</kbd> hell, <kbd>D</kbd> dunkel, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück.</li>
      </ul>
      <h3>Drei Kniffe für den Anfang</h3>
      <div class="tricks">
        ${fig(daynight.figure(['.d.', 'dhd', '.d.'], { 11: '1' }), 'Eine 1 ist sofort fertig. Ringsum liegt die andere Farbe.')}
        ${fig(daynight.figure(['...', 'hdh', '...'], { 10: '3', 12: '4' }), 'Zwei Zahlen gleicher Farbe dürfen nicht zusammenhängen. Dazwischen liegt die andere Farbe.')}
        ${fig(daynight.figure(['hdd', 'hd.', 'dd.'], { '00': '3', '01': '6' }), 'Vorsicht, eingesperrt: Die 3 hat erst zwei Felder und keinen Weg mehr nach draußen.')}
      </div>`,
  },
  {
    key: 'bahn',
    name: 'Umlaufbahn',
    goal: 'Eine einzige Schleife durch jedes freie Feld',
    Play: orbit.OrbitPlay,
    library: orbit.library,
    mini: orbit.mini,
    levels: {
      leicht: '6 × 6, ohne Vorausdenken',
      mittel: '7 × 7, kurze Gedankenketten',
      schwer: '8 × 8, öfter vorausdenken',
      experte: '9 × 9, viele Gedankenketten',
    },
    help: `
      <p>Ziehe <b>eine einzige geschlossene Bahn</b>, die durch <b>jedes freie Feld genau einmal</b> führt. Sie kreuzt sich nicht, verzweigt nicht und endet nirgends. Durch Mauern und Brocken kommt sie nicht.</p>
      <h3>Bedienung</h3>
      <ul>
        <li>Von Feld zu Feld wischen zieht die Bahn. Über ein vorhandenes Stück wischen löscht es.</li>
        <li>Tippen nahe an einer Feldgrenze setzt dort ein X: Hier führt sie nicht durch.</li>
        <li>Mit „X setzen“ kannst du auch wischen, um mehrere Grenzen zu sperren.</li>
        <li class="keys">Tastatur: Pfeile, <kbd>Umschalt</kbd>+Pfeil zieht die Bahn, <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> setzen ein X zur jeweiligen Seite, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück.</li>
      </ul>
      <h3>Drei Kniffe für den Anfang</h3>
      <div class="tricks">
        ${fig(orbit.figure(3, 3, { track: ['00-01', '00-10'], tint: ['00'] }), 'Eine Ecke hat nur zwei Ausgänge. Die Bahn nimmt beide.')}
        ${fig(orbit.figure(3, 3, { track: ['10-11', '11-21'], crosses: ['01-11', '11-12'], tint: ['11'] }), 'Führt die Bahn schon durch ein Feld, sind seine übrigen Seiten zu.')}
        ${fig(orbit.figure(3, 3, { track: ['00-01', '01-11', '00-10'], crosses: ['10-11'], tint: ['10', '11'] }), 'Hier würde sich die Bahn zu früh schließen. Also X.')}
      </div>`,
  },
  {
    key: 'bild',
    name: 'Fernrohr',
    goal: 'Zahlen am Rand verraten ein verstecktes Bild',
    Play: picture.PicturePlay,
    library: picture.library,
    mini: picture.mini,
    levels: {
      leicht: '8 × 8, geht flott auf',
      mittel: '10 × 10, etwas suchen',
      schwer: '12 × 12, genauer hinsehen',
      experte: '15 × 15, gut versteckte Schritte',
    },
    help: `
      <p>Fülle Felder, bis ein Bild erscheint. Die Zahlen am Rand nennen für jede Zeile und Spalte die <b>Längen der gefüllten Blöcke, in dieser Reihenfolge</b>. Zwischen zwei Blöcken bleibt mindestens ein Feld leer.</p>
      <h3>Bedienung</h3>
      <ul>
        <li>Einmal tippen füllt, zweimal setzt ein X (bleibt leer), dreimal löscht.</li>
        <li>Wischen zieht weiter, womit du anfängst, und bleibt dabei in der Reihe.</li>
        <li>Mit „Füllen“ oder „X“ macht jeder Strich gleich das Richtige.</li>
        <li>Blasse Zahlen heißen: Die Blöcke dieser Reihe stimmen.</li>
        <li class="keys">Tastatur: Pfeile, Leertaste, <kbd>F</kbd> füllen, <kbd>X</kbd> Kreuz, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück.</li>
      </ul>
      <h3>Drei Kniffe für den Anfang</h3>
      <div class="tricks wide">
        ${fig(picture.figure('6', '..####..'), 'Eine 6 auf acht Feldern: Wo sie auch liegt, die mittleren vier sind immer gefüllt.')}
        ${fig(picture.figure('3 4', '###x####'), '3 + Lücke + 4 = 8: Die Reihe geht genau auf.')}
        ${fig(picture.figure('3', '###xxxxx'), 'Ist am Rand ein Feld gefüllt, fängt der Block dort an. Danach ist die Reihe fertig.')}
      </div>`,
  },
  {
    key: 'fracht',
    name: 'Frachtraum',
    goal: 'Schieben, fallen lassen, alle Kisten verstauen',
    Play: cargo.CargoPlay,
    library: cargo.library,
    mini: cargo.mini,
    levels: {
      leicht: '3 bis 5 Züge, kaum Fallen',
      mittel: '4 bis 8 Züge, erste Sackgassen',
      schwer: '6 bis 11 Züge, gut versteckt',
      experte: '8 bis 14 Züge, viele Irrwege',
    },
    help: `
      <p>Bringe alle Kisten <b>unter die Ladelinie</b>. Du kannst sie nur <b>nach links und rechts</b> schieben, nie nach oben. Ist darunter frei, fallen sie von selbst.</p>
      <h3>Bedienung</h3>
      <ul>
        <li>Zieh eine Kiste zur Seite. Egal wie weit, das ist ein Zug.</li>
        <li>„Zurück“ nimmt einen Zug zurück, so oft du willst. „Neustart“ stellt alles auf Anfang.</li>
        <li>Leuchtet das Lämpchen einer Kiste, liegt sie ganz unter der Linie.</li>
        <li>„Optimal“ sagt, wie viele Züge mindestens nötig sind. Gelöst ist es auch mit mehr. Im Vergleich mit Freunden gewinnen weniger Züge, bei Gleichstand die Zeit.</li>
        <li class="keys">Tastatur: <kbd>Tab</kbd> wählt eine Kiste, Pfeile schieben sie, <kbd>Strg</kbd>+<kbd>Z</kbd> zurück.</li>
      </ul>
      <h3>Drei Dinge, die man wissen muss</h3>
      <div class="tricks">
        ${fig(cargo.figure(4, 4, 2, [[0, 2, 2, 1], [0, 0, 2, 2], [2, 0, 2, 1], [2, 1, 2, 1, 'ghost']], [[1, 2.5, 3, 2.5], [3, 2.5, 3, 1.4]]), 'Über dem freien Platz fällt die Kiste sofort. Über ein Loch hinweg schieben geht nicht.')}
        ${fig(cargo.figure(4, 4, 2, [[0, 0, 2, 1], [0, 1, 1, 2], [0, 0, 1, 2, 'ghost']], [[1, 0.5, 3, 0.5], [0.5, 1.9, 0.5, 0.9]]), 'Jede Kiste bewegt sich allein. Was obendrauf liegt, wandert nicht mit, sondern fällt herunter.')}
        ${fig(cargo.figure(4, 4, 2, [[0, 0, 1, 2], [1, 0, 1, 1], [1, 1, 1, 2], [2, 0, 1, 1, 'ghost']], [[1.5, 0.5, 2.5, 0.5]]), 'Fällt unterwegs eine andere Kiste, ist dein Zug zu Ende. Willst du weiterschieben, ist das der nächste.')}
      </div>`,
    helpEnd: `
      <p>Kisten kommen nie wieder hoch, darum führt manche Reihenfolge in eine Sackgasse. <b>Prüfen</b> sagt dir, ob es noch aufgeht, und zählt wie ein Tipp. <b>Tipp</b> zeigt den nächsten Zug auf dem kürzesten Weg. Steckst du fest, bringen dich beide dorthin zurück, wo es noch ging.</p>`,
  },
];

// Auf der Startseite geht es vom Weltraum hinunter zum Horizont.
export const SKY = ['stern', 'bahn', 'bild', 'tagnacht', 'fracht'].map((key) => GAMES.find((g) => g.key === key));

export const gameOf = (key) => GAMES.find((g) => g.key === key);

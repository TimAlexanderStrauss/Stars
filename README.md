# Stars

Sternenrätsel für Handy und Browser: In jeder Zeile, jeder Spalte und jeder Region liegen genau zwei Sterne, und Sterne berühren sich nie.

**Spielen:** https://timalexanderstrauss.github.io/Stars/

Am Handy über „Zum Home-Bildschirm“ installieren, dann läuft es wie eine App und auch ohne Netz.

## Was drin ist

- Vier Schwierigkeiten mit je 1.000 Rätseln (danach gedreht und gespiegelt, zusammen je 8.000 Nummern)
- Ein Tagesrätsel, das von Montag (leicht) bis Sonntag (Experte) schwerer wird
- Tipps, die den nächsten logischen Schritt begründen
- Zwei Markierfarben, Rückgängig, Zeit, helles und dunkles Design
- Gelöste Rätsel und Zwischenstände werden bei jedem Zug auf dem Gerät gespeichert, ohne Konto und ohne Server
- Spielstand als Datei sichern und auf einem anderen Gerät laden, beide Stände werden zusammengeführt

## Wie die Schwierigkeit entsteht

Jedes Rätsel hat genau eine Lösung. Ein Löser, der nur begründbare Schritte macht, spielt es durch, und die schwerste nötige Technik bestimmt die Stufe:

| Stufe | Nötig ist |
| --- | --- |
| Leicht | eine Zeile, Spalte oder Region auf einmal betrachten |
| Mittel | mehrere Reihen zusammenzählen, direkte Sackgassen erkennen |
| Schwer | 2 bis 5 kurze Widerspruchsketten |
| Experte | 8 bis 16 Widerspruchsketten, teils länger |

## Entwicklung

Reines HTML, CSS und JavaScript ohne Build-Schritt.

```sh
npm start               # http://localhost:8000
npm test                # prüft alle 4.800 Rätsel und die Spiellogik
npm run generate 1200   # erzeugt js/puzzles.js neu (ändert auch die Tagesrätsel)
```

## Hinweis

Privates Fanprojekt nach dem Spielprinzip „Star Battle“, angeregt durch [Stars von Inkwell Games](https://inkwellgames.com/games/stars). Es gibt keine Verbindung zu Inkwell Games. Rätsel, Grafik und Code sind eigenständig. Schrift: Jost (SIL Open Font License, siehe `fonts/OFL.txt`).

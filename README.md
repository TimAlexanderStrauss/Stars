# Stars

Sternenrätsel für Handy und Browser: In jeder Zeile, jeder Spalte und jeder Region liegen genau zwei Sterne, und Sterne berühren sich nie.

**Spielen:** https://timalexanderstrauss.github.io/Stars/

Am Handy über „Zum Home-Bildschirm“ installieren, dann läuft es wie eine App und auch ohne Netz.

## Was drin ist

- Vier Schwierigkeiten mit je 1.000 Rätseln (danach gedreht und gespiegelt, zusammen je 8.000 Nummern)
- Ein Tagesrätsel, das von Montag (leicht) bis Sonntag (Experte) schwerer wird
- Tipps, die den nächsten logischen Schritt begründen
- Zwei Markierfarben, Rückgängig, Zeit, helles und dunkles Design
- Gelöste Rätsel und Zwischenstände werden bei jedem Zug auf dem Gerät gespeichert
- Optional: automatischer Abgleich zwischen Geräten und Zeitenvergleich mit Freunden, wenn man sich anmeldet
- Spielstand als Datei sichern und auf einem anderen Gerät laden, beide Stände werden zusammengeführt

## Konto und Freunde

Optional, über Firebase (kostenloser Tarif). Anmelden geht mit Google oder mit E-Mail und Passwort.

- Gespeichert wird immer zuerst auf dem Gerät. Im Konto liegt eine Kopie, beim Abgleich werden beide Stände zusammengeführt.
- Freunde finden sich über einen Code mit 8 Zeichen oder einen Einladungslink. Die Anfrage muss angenommen werden. Danach sehen beide Spitzname und Zeiten des anderen, nicht den Spielstand und nicht die E-Mail.
- Es zählt der erste Versuch pro Rätsel, ohne Tipps schlägt mit Tipps. Die Zeiten meldet jedes Gerät selbst, sie sind also nicht fälschungssicher.
- Das Konto lässt sich im Spiel samt allen Online-Daten löschen.

Einrichten:

1. Firebase-Projekt mit Firestore anlegen und den Inhalt von `firestore.rules` unter „Regeln“ veröffentlichen.
2. Unter Authentication die Anbieter „E-Mail/Passwort“ und „Google“ einschalten und die Domain der Seite freigeben.
3. In der Google Cloud Console beim „Web client“ die Adresse der Seite (mit `/` am Ende) als Weiterleitungs-URI eintragen.
4. Projekt-ID, Web-API-Schlüssel und Client-ID in `js/config.js` eintragen. Alle drei sind öffentlich, den Zugriff regelt `firestore.rules`. Ohne sie bleibt der Bereich ausgeblendet.

Die Anmeldung läuft über die ganze Seite statt über ein Popup, weil Popups in Apps auf dem iOS-Home-Bildschirm nicht aufgehen.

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

# Sternwarte

Fünf Logikrätsel für Handy und Browser, jeden Tag neu und in vier Schwierigkeiten:

| Spiel | Ziel |
| --- | --- |
| **Sterne** | In jeder Zeile, Spalte und Region liegen genau zwei Sterne, und Sterne berühren sich nie. |
| **Tag & Nacht** | Jedes Feld wird hell oder dunkel. Jede Fläche enthält genau eine Zahl, und die nennt ihre Größe. |
| **Umlaufbahn** | Eine einzige geschlossene Bahn führt durch jedes freie Feld. |
| **Fernrohr** | Zahlen am Rand verraten die gefüllten Blöcke. Am Ende erscheint ein farbiges Bild. |
| **Frachtraum** | Kisten seitwärts schieben und fallen lassen, bis alle unter der Ladelinie liegen. |

**Spielen:** https://timalexanderstrauss.github.io/Stars/

Am Handy über „Zum Home-Bildschirm“ installieren, dann läuft es wie eine App und auch ohne Netz.

## Was drin ist

- Je Spiel ein Tagesrätsel, das von Montag (leicht) bis Sonntag (Experte) schwerer wird
- Dazu freies Spiel mit durchnummerierten Rätseln in vier Stufen
- Tipps, die den nächsten logischen Schritt begründen
- „Prüfen“ sagt, ob bis hierhin alles stimmt, und zählt wie ein Tipp
- Leise Töne zu jedem Zug (abschaltbar), fertige Reihen und Flächen leuchten auf
- Rückgängig bis zum ersten Zug (auch im „Frachtraum“), Zeit, helles und dunkles Design, Bedienung mit Finger, Maus oder Tastatur
- Gelöste Rätsel und Zwischenstände werden bei jedem Zug auf dem Gerät gespeichert
- Optional: automatischer Abgleich zwischen Geräten und Zeitenvergleich mit Freunden, wenn man sich anmeldet
- Spielstand als Datei sichern und auf einem anderen Gerät laden, beide Stände werden zusammengeführt

## Konto und Freunde

Optional, über Firebase (kostenloser Tarif). Anmelden geht mit Google oder mit E-Mail und Passwort.

- Gespeichert wird immer zuerst auf dem Gerät. Im Konto liegt eine Kopie, beim Abgleich werden beide Stände zusammengeführt.
- Freunde finden sich über einen Code mit 8 Zeichen oder einen Einladungslink. Die Anfrage muss angenommen werden. Danach sehen beide Spitzname und Zeiten des anderen, nicht den Spielstand und nicht die E-Mail.
- Es zählt der erste Versuch pro Rätsel, ohne Tipps schlägt mit Tipps. Im „Frachtraum“ entscheiden danach die Züge und erst dann die Zeit. Die Zeiten meldet jedes Gerät selbst, sie sind also nicht fälschungssicher.
- Das Konto lässt sich im Spiel samt allen Online-Daten löschen.

Einrichten:

1. Firebase-Projekt mit Firestore anlegen und den Inhalt von `firestore.rules` unter „Regeln“ veröffentlichen.
2. Unter Authentication die Anbieter „E-Mail/Passwort“ und „Google“ einschalten und die Domain der Seite freigeben.
3. In der Google Cloud Console beim „Web client“ die Adresse der Seite (mit `/` am Ende) als Weiterleitungs-URI eintragen.
4. Projekt-ID, Web-API-Schlüssel und Client-ID in `js/config.js` eintragen. Alle drei sind öffentlich, den Zugriff regelt `firestore.rules`. Ohne sie bleibt der Bereich ausgeblendet.

Die Anmeldung läuft über die ganze Seite statt über ein Popup, weil Popups in Apps auf dem iOS-Home-Bildschirm nicht aufgehen.

## Wie die Schwierigkeit entsteht

Außer im „Frachtraum“ hat jedes Rätsel genau eine Lösung und geht ohne Raten auf. Ein Löser, der nur begründbare Schritte macht, spielt es durch, und was er dafür braucht, bestimmt die Stufe. Bei den Sternen:

| Stufe | Nötig ist |
| --- | --- |
| Leicht | eine Zeile, Spalte oder Region auf einmal betrachten |
| Mittel | mehrere Reihen zusammenzählen, direkte Sackgassen erkennen |
| Schwer | 2 bis 5 kurze Widerspruchsketten |
| Experte | 8 bis 16 Widerspruchsketten, teils länger |

„Tag & Nacht“ und „Umlaufbahn“ wachsen von 6 × 6 bis 9 × 9 Felder und brauchen dabei immer mehr Gedankenketten (`levelFits` in `tools/*-maker.mjs`). „Fernrohr“ wächst von 8 × 8 bis 15 × 15 und geht immer Reihe für Reihe auf. Weil die Größe allein wenig über die Schwierigkeit sagt, muss jedes Bild auch zum Suchaufwand seiner Stufe passen (`tools/picture-effort.mjs`).

Im „Frachtraum“ sagt die Zahl der Züge allein wenig. Darum sucht ein gedachter Spieler die Lösung (`tools/cargo-effort.mjs`): Er probiert zuerst, was nach Fortschritt aussieht, und gezählt wird, wie viele Stellungen er durchdenkt. Leicht heißt etwa 4 bis 30, mittel bis 180, schwer bis 830, Experte darüber (`LEVELS` in `tools/cargo-maker.mjs`). Das ist ein Modell und nicht an echten Spielzeiten geeicht. Tipps und „Prüfen“ rechnen alle erreichbaren Stellungen durch. Sie erkennen darum jede Sackgasse und führen dorthin zurück, wo es noch aufging.

## Vorrat

| Spiel | Rätsel je Stufe | gedreht und gespiegelt |
| --- | --- | --- |
| Sterne | 1.200 | 8-fach |
| Tag & Nacht | 160 | 16-fach (auch Farben getauscht) |
| Umlaufbahn | 400 | 8-fach |
| Fernrohr | 295 bis 349 Motive | nur gespiegelt |
| Frachtraum | 300 | 2-fach (gespiegelt) |

Ein Teil davon ist für die Tagesrätsel reserviert. Beim „Fernrohr“ kehren Motive deshalb am ehesten wieder.

## Entwicklung

Reines HTML, CSS und JavaScript ohne Build-Schritt.

```sh
npm start               # http://localhost:8000
npm test                # prüft alle Rätsel und die Spiellogik
npm run generate 1200   # erzeugt js/puzzles.js neu (ändert auch die Tagesrätsel)
npm run generate:games orbit 400      # Vorrat für „Umlaufbahn“
npm run generate:games daynight 160   # Vorrat für „Tag & Nacht“
npm run generate:games cargo 300      # Vorrat für „Frachtraum“
```

Jedes Spiel besteht aus Regeln und Löser (`js/games/orbit.js`), Oberfläche (`orbit-play.js`) und Vorrat (`orbit-pool.js`). Rahmen, Speichern, Tipps und Vergleich mit Freunden sind für alle gleich. Die Bilder für „Fernrohr“ macht `tools/pictures.py` aus Noto Emoji, `tools/pick-pictures.mjs` wählt sie nach Aufwand aus und lässt passende an ihrem Platz.

## Hinweis

Privates Fanprojekt, angeregt durch [Inkwell Games](https://inkwellgames.com) und, beim „Frachtraum“, durch das Schieberätsel [Kestli](https://www.sueddeutsche.de/raetsel/kestli/spielen) von Johannes Kestler (Süddeutsche Zeitung). Es gibt keine Verbindung zu ihnen. Die Spielprinzipien sind altbekannte Rätselarten (Star Battle, Nurikabe-Verwandte, Rundwege, Nonogramme), das von Kestli ist neuer. Rätsel, Namen, Grafik und Code sind eigenständig.

- Schriften: Bagel Fat One und Figtree (SIL Open Font License, siehe `fonts/OFL.txt`)
- Bildmotive im „Fernrohr“: verkleinert und bearbeitet nach [Noto Emoji](https://github.com/googlefonts/noto-emoji) von Google (Apache License 2.0, siehe `licenses/noto-emoji-APACHE-2.0.txt`)

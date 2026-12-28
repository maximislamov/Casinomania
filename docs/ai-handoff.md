# Casino Mania: Projektuebergabe

Stand: 27. Dezember 2026. Ziel ist **ein** begehbares Offline-Windows-Spiel:
eine 3D-Stadt, Lucky8 als oeffentliches Casino und eigene Betriebe zum
Aufbauen. Lucky 7, Dice, die vier Duelle und alle anderen Spiele bleiben
Stationen in Casino Mania, keine separaten Programme. Nur fiktive Chips,
kein Echtgeld. Duellchips finanzieren weder Bau noch Automaten oder Personal.

## Mit welchem Stand anfangen?

| Stand | Wo und wofuer |
| --- | --- |
| Akzeptierte Basis | [`origin/main` beim Uebergabestand `a23bab9`](https://github.com/maximislamov/Casinomania/commit/a23bab921ce5cf045c32436e5c5c7e83b34c1680). Vor einem neuen Task `git fetch origin` und eine eigene Branch vom dann aktuellen `origin/main` anlegen. |
| **Hier weiterarbeiten:** neuester gemeinsamer Stand | [Entwurf #127](https://github.com/maximislamov/Casinomania/pull/127), Branch `devin/casino-mania-bar`, Commit `0348bbe`. Enthaelt Windows und Browser mit Tag/Nacht, Bett in Club 08 ([#126](https://github.com/maximislamov/Casinomania/pull/126), CM-O99 gruen) und Bar 09, aufgebaut auf dem gemeinsamen Teststand [#125](https://github.com/maximislamov/Casinomania/pull/125) (CM-O98 gruen). 109/109 Browser-/Modelltests und 31/31 Windows-Tests gruen; Gegencheck CM-O100 steht aus. Nicht ohne Freigabe mergen. |
| Frueherer Browser-Stand | [`devin/casino-mania-handoff-browser`](https://github.com/maximislamov/Casinomania/tree/devin/casino-mania-handoff-browser). Dieser Quell-Snapshot sichert die bisher nur lokal getestete Kombination, nicht eine Merge-Vorlage. Die Einzel-PRs bleiben die Referenz fuer Diffs und Reviews. Der Snapshot enthaelt nicht jeden Test aus allen Einzel-PRs. |
| Frueherer Windows-Stand | [Entwurf #123](https://github.com/maximislamov/Casinomania/pull/123), Commit `94a50a57e9e50ae2c9a708aa12e19a4b45c50e5c`, gestapelt auf [#122](https://github.com/maximislamov/Casinomania/pull/122) und [#87](https://github.com/maximislamov/Casinomania/pull/87). Enthaelt vier Offline-Duelle gegen Bots, Fehlbetraege in Club 08 sowie Tag, Nacht und Schlafecken. Spielquellen unter `apps/phantos` und `prototypes/lucky8-web`; Bauweg wie in [#89](https://github.com/maximislamov/Casinomania/pull/89), aber mit diesem Commit. Kein Release oder Installer. |
| Fruehere Einzelaufgabe | [Entwurf #124](https://github.com/maximislamov/Casinomania/pull/124), Commit `71f91189eec937569ed70f2b992219a9fcdfa6fc`, auf #123: dieselbe Uhr in der Offline-Browserfassung. Diese Linie enthaelt die Browser-PRs #90 bis #117 nicht; der Browser-Pruefbranch oben enthaelt dafuer Tag und Nacht nicht. |

Nicht direkt in `main` pushen oder ohne Freigabe mergen. Neue Tasks getrennt
in Branches/PRs bearbeiten und Tests, Grenzen und Abhaengigkeiten dort
notieren. Ein gruener Review ist keine Merge-Freigabe. Fuer die verbindlichen
Arbeitsregeln siehe [AGENTS.md](../AGENTS.md).

## Was funktioniert und wo es liegt

- Der Browser-Referenzbau unter `prototypes/lucky8-web` erzeugt mit `build.py`
  eine HTML-Datei, die offline laeuft. `world.js`/`world.css` steuern Stadt,
  Textnavigation und Club-08-Dialoge, `main.js` Lobby, Tische, Speichern und
  Storage-Events; `tycoon.js` berechnet Bau, Betrieb, Personal und Tresor.
  Die Spiele liegen in `games/`, nicht in separaten Startprogrammen.
- `domain/save.js` migriert `lucky8.v1` zu `lucky8.v2` und prueft Revisionen.
  Nur erfolgreiche Schreibvorgaenge uebernehmen neuen Zustand. `balance`
  gehoert zum Casino; `duelBalance` und `guestBalance` sind getrennt. Historie
  bleibt auf 50 Eintraege beschraenkt. Fehler duerfen keine Teilbuchung, keine
  erneute Zufallsauswertung und keinen Uebertrag zwischen Wallets ausloesen.
- Auf dem Windows-Stand #87 sind Coin Clash, Dice Duel, 21 Blitz und Gold Rush
  offline gegen Bots als Tische derselben Halle eingebunden. Browser-Duelle
  haben weiterhin ihren lokalen Zwei-Personen-Modus und die gesonderte
  bestehende Online-Option. Offline-QA prueft nicht die Online-Verbindung.
- Club 08 kostet 15.000 Spielchips, enthaelt zuerst Lucky 7 und laesst sich
  mit weiteren Automaten, Personal und Schichten betreiben. Lucky 7 kostet
  beim Zukauf 2.200, Dice 3.300, Plinko 5.400 (ab Direktor). Betraege im
  Modell sind Hundertstel Chips. Personal kostet nacheinander 1.300, 2.000
  und 2.700; maximal drei Mitarbeiter. Regeln nicht nebenbei veraendern.

## Letzte Arbeit und Testnachweise

- [#123](https://github.com/maximislamov/Casinomania/pull/123): 15 Minuten aktive Spielzeit von 06:00 bis 22:00 Uhr, danach
  Nacht bis zum Schlafen. Zeit laeuft auch am Tisch, nicht bei minimiertem oder
  verborgenem Fenster. `domain/clock.js` rechnet, der Host speichert Uhr und
  Schicht pro Takt in einer Revision. Schlafen geht nur nachts und nur in
  `corner-west` oder `corner-south`. Windows-Suite 28/28, Modell 50/50.
  Der Befund aus CM-O96 (beliebiger Schlafort) ist in `94a50a5` behoben.
- [#124](https://github.com/maximislamov/Casinomania/pull/124): Browser-Host dazu, 65/65 Tests und fuenf M1-Faelle gruen.
- [#122](https://github.com/maximislamov/Casinomania/pull/122): Fehlbetraege fuer Bau, Automat und Personal im Windows-Spiel;
  CM-O95 unabhaengig gruen. CM-O97 zu #123 und #124 unabhaengig gruen.
- [#118](https://github.com/maximislamov/Casinomania/pull/118) zeigt den
  fehlenden Betrag beim Grundstueck und im Baufortschritt. In
  [#119](https://github.com/maximislamov/Casinomania/pull/119) bleibt ein
  unbezahlbarer Automat auswaehlbar, die Bestaetigung ist gesperrt. Bei 2.500
  Spielchips fehlen fuer Dice 800; bei 3.299,99 genau 0,01. Bei Guthabenverlust
  in einem anderen Tab wechselt der Fokus zurueck zur Auswahl. Bei exakt 3.300
  wird einmal gebucht. Ranggrenzen, Preise und andere Wallets bleiben gleich.
- Beim erzwungenen Schreibfehler bleibt das Automatenangebot offen, Auswahl
  und Fokus bleiben erhalten und der Save bleibt unveraendert. Gehaltenes
  Enter wiederholt nicht; ein frischer Tastendruck installiert einmal. Der
  Browser-Pruefbranch enthaelt diese Zusatzprobe und die Chrome-Neustartprobe.
- Der Browser-Pruefbranch enthaelt seit `b772d4c` auch [#121](https://github.com/maximislamov/Casinomania/pull/121)
  und die an #118 angepasste M1-Pruefung (`tests/ui/m1/pc.cjs`). Diese
  Erwartung war im ersten Snapshot `e6b7573` veraltet und schlug dort fehl;
  jetzt sind alle fuenf M1-Faelle gruen.
- Zur ersten Uebergabe (`e6b7573`) neu gebaut: HTML bytegleich mit der zuletzt lokal getesteten
  Einzeldatei. 13 von 13 Modelltests und alle fuenf unten aufgefuehrten
  Browser-Faelle bestanden.
- [#110](https://github.com/maximislamov/Casinomania/pull/110) deckt den
  Browser-Aufbau mit leerem Save ab: getrenntes Duellguthaben, Lucky-7-Gewinne,
  Club 08, Dice, Schichten, Tresorentnahme und erneutes Oeffnen. Ein separater
  Browser-Test startet Chrome mit demselben Wegwerfprofil komplett neu.
  Der Windows-Spielweg wurde separat an #87 gegen einen Bot und nach einem
  kompletten App-Neustart mit einem Wegwerfprofil geprueft, nicht mit #119.
- Weitere Browserarbeit: [#98](https://github.com/maximislamov/Casinomania/pull/98)
  und [#99](https://github.com/maximislamov/Casinomania/pull/99) zu Club-08-Fokus
  und Tresor; #100 bis #105 zur Tastatur und
  [#106](https://github.com/maximislamov/Casinomania/pull/106) /
  [#107](https://github.com/maximislamov/Casinomania/pull/107) zu reduzierter
  Bewegung an den Tischen;
  [#108](https://github.com/maximislamov/Casinomania/pull/108),
  [#112](https://github.com/maximislamov/Casinomania/pull/112) und
  [#113](https://github.com/maximislamov/Casinomania/pull/113) zu Tischwechsel
  und Speicher-Retry;
  [#109](https://github.com/maximislamov/Casinomania/pull/109) und
  [#111](https://github.com/maximislamov/Casinomania/pull/111) zur Stadt;
  [#114](https://github.com/maximislamov/Casinomania/pull/114),
  [#115](https://github.com/maximislamov/Casinomania/pull/115),
  [#116](https://github.com/maximislamov/Casinomania/pull/116) und
  [#117](https://github.com/maximislamov/Casinomania/pull/117) zu Favoriten,
  Lobby, Verlauf und Dialogen. Aeltere Entscheidungen und Reviews stehen
  in den [Issues](https://github.com/maximislamov/Casinomania/issues) und
  [PRs](https://github.com/maximislamov/Casinomania/pulls).

## Lokal reproduzieren

In einem separaten Checkout des Browser-Pruefbranches ab Repository-Wurzel.
Python 3, Node.js, Chrome und `playwright-core` sind fuer Browser-QA noetig.
`playwright-core@1.66.0` (fuer diese Uebergabe getestet) kann ausserhalb des
Repos installiert werden; dann `PLAYWRIGHT_CORE` auf dessen absolutes
Modulverzeichnis setzen. Chrome muss als Channel `chrome` installiert sein.
`LUCKY8_OFFLINE_FILE` ist ein optionaler Pfad zu einer anderen Einzeldatei.

```bash
git fetch origin
git switch --detach origin/devin/casino-mania-handoff-browser
python3 prototypes/lucky8-web/build.py
node --test prototypes/lucky8-web/tests/tycoon.test.cjs
node --test --test-concurrency=1 prototypes/lucky8-web/tests/{club-build-shortfall,club-hire-shortfall,club-machine-shortfall,club-machine-save-retry,fresh-club,fresh-club-restart}.browser.cjs
```

Das Beispiel nutzt Bash; unter Windows kann Python `python` heissen.
Die HTML-Datei liegt unter `prototypes/lucky8-web/dist/Lucky8-3D.html`. Nicht
versionieren. Die Browser-Faelle verwenden isolierte Kontexte bzw. ein eigenes
Wegwerfprofil; sie erfassen HTTP(S), WebSocket-Versuche und Seitenfehler.
Windows nach [#89](https://github.com/maximislamov/Casinomania/pull/89) aus
dem oben genannten #127-Commit bauen, nicht aus dem dort gepinnten #87. Beim Start immer ein neues
`--user-data-dir` fuer Tests setzen. Den normalen Starter, Waechter und
Spielstand nicht fuer QA verwenden. Lokale Profile, Zugangsdaten,
Chatverlaeufe, Arbeitskopien und generierte Pakete sind nicht Teil der Uebergabe.

## Wo die naechste KI ansetzt

1. [CM-O93](https://github.com/maximislamov/Casinomania/pull/119#issuecomment-7992487852)
   ist abgeschlossen; #119 und #118 bleiben Entwuerfe. Vor Integration die
   Freigabe einholen und dann die zusammenwirkenden Pfade erneut pruefen.
2. Das Personalangebot in Club 08 ist als [Entwurf #121](https://github.com/maximislamov/Casinomania/pull/121)
   umgesetzt, getrennt gegen `main`. Exakter Restbetrag, gesperrte
   Bestaetigung, Preis nach Einstellung in zweitem Tab, Teamlimit, Fokus und
   Speicher-Retry sind getestet; CM-O94 unabhaengig gruen.
   Gehaltenes Enter beim Einstellen schuetzt separat [#90](https://github.com/maximislamov/Casinomania/pull/90).
3. CM-O100 auswerten: Ergebnis kommt als Kommentar an [#127](https://github.com/maximislamov/Casinomania/pull/127).
4. Bett und Bar sind umgesetzt. Maxims Regeln: Bett in Club 08 einmalig
   5.000 Spielchips, Strassenecken gratis. Bar 30.000 Spielchips mit eigenem
   Tresor; ein Gast bestellt eines von drei Getraenken, richtig 50 Chips,
   falsch 0; Barkeeper einmalig 5.000, halb so schnell, behaelt ein Fuenftel.
   Regeln in `domain/clock.js` und `domain/bar.js`. Weitere Betriebe nicht
   erfinden, sondern Maxim fragen.
5. Noch aenderbare Annahmen: Es bleibt Nacht, bis die Figur schlaeft, und
   Schichten laufen nachts weiter. Ueberfaelle ([#10](https://github.com/maximislamov/Casinomania/issues/10)) sind weder
   umgesetzt noch mit Regeln freigegeben.

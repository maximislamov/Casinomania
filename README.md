# Casinomania

Phantos ist das eigenstaendige PC-Aufbauspiel: vom Gast zum Betreiber eines
3D-Casinos mit fiktiven Spielchips. Der separate [Windows-App-Einstieg](apps/phantos/README.md)
ist in Arbeit. Lucky8 3D bleibt der spielbare Browser-Referenzprototyp; seine
Minispiele werden gezielt uebernommen, nicht die Lucky8-App selbst.

## Spielen und testen

Die folgenden Befehle laufen aus dem Repository-Ordner. Unter Windows kann der
Python-Befehl je nach Installation `python` statt `python3` heissen.

```sh
python3 prototypes/lucky8-web/build.py
node --test prototypes/lucky8-web/tests/tycoon.test.cjs
```

`prototypes/lucky8-web/dist/Lucky8-3D.html` laesst sich danach direkt im Browser
und fuer Einzelspiele offline oeffnen. Die erzeugte Datei wird nicht eingecheckt.
Laufe mit WASD oder den Pfeiltasten, interagiere mit E. Auf Touch gibt es
Richtungstasten und eine Aktionsschaltflaeche. Alles funktioniert mit fiktiven
Spielchips, ohne Echtgeld.

## Zusammenarbeit

[Spielstand und Uebergabe](docs/game-handoff.md) beschreibt die vorhandene
Spielschleife, den technischen Aufbau und offene Pruefpunkte. `AGENTS.md`
enthaelt gemeinsame Hinweise fuer Devin und OpenCode. Fuer getrennte Aufgaben
koennen beide auf eigenen Branches arbeiten und Aenderungen in Pull Requests
pruefen. OpenCode kann aus dem Repository-Ordner mit `opencode` gestartet werden.

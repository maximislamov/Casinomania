# Casinomania

Ziel: ein begehbares 3D-Casino mit Spielgeld, in dem man vom Gast zum Betreiber
und CEO des eigenen Casinos aufsteigt. Lucky8 3D ist der aktuell spielbare
Browser-Prototyp und die Referenz fuer die weitere Entwicklung.

## Windows-Spieltest

Der portable [Windows-Spieltest #87](https://github.com/maximislamov/Casinomania/pull/87)
ist ein separat nachvollziehbarer Entwurf und noch nicht in `main`. Casino Mania
ist ein einziges Spiel: Die Tische und die vier Offline-Duelle gegen den
Computer stehen in derselben Lucky8-Halle. Einsaetze verwenden fiktive Chips;
Duellchips sind vom Casino-Aufbau getrennt.

In einem frischen Klon mit Node.js 22.12 oder neuer den geprueften Stand in
PowerShell auschecken und bauen:

```powershell
git fetch origin refs/pull/87/head
git switch --detach 6c8d9b001f10b0affaadd45f7e0bfa58473ca79c
Set-Location apps/phantos
npm.cmd ci
npm.cmd run package:win
```

Das Paket benoetigt beim Spielen kein Internet. Behalte den Ordner
`dist/CasinoMania-win32-x64` zusammen; es gibt noch keinen Installer. Starte
es mit einem separaten Testprofil statt mit deinem normalen Spielstand:

```powershell
$exe = (Resolve-Path 'dist/CasinoMania-win32-x64/CasinoMania.exe').Path
$profile = Join-Path $env:LOCALAPPDATA 'CasinoMania-QA\FromSource'
$env:ELECTRON_RUN_AS_NODE = $null
Start-Process -FilePath $exe -ArgumentList ('--user-data-dir="{0}"' -f $profile)
```

Im Buero von Club 08 oeffnet gehaltenes Enter das Personalangebot, ohne
es zu bestaetigen. Erst ein getrennter Tastendruck bestaetigt den Kauf.

Bei Lucky 7, Dice, Plinko und Roulette loest gehaltenes Enter nach Ende
der Animation keine weitere Runde aus. Fuer eine neue Runde lass Enter
los und druecke es erneut. Auch die vier Offline-Duelle bleiben vor
wiederholten Buchungen durch gehaltenes Enter geschuetzt.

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

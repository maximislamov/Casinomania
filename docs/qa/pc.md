# M0O · PC-Referenzlauf

[Issue #3](https://github.com/maximislamov/Casinomania/issues/3) ·
Spielbasis: `04e45216fa6d72066d5a10b96e7fc04915305c27`.
Die Spielquellen des Browser-Prototyps sind für M0O unverändert.

## Umgebung und Ausgangslagen

Am 15. Dezember 2026 geprüft: Windows 11 Home (Build 26300), Chrome
158.0.8127.108 im Headless-Modus mit WebGL, 1440 × 900 CSS-Pixel.
Der Test öffnet `dist/Lucky8-3D.html` direkt per `file:` in einem neuen
isolierten Chrome-Kontext pro Fall. Der Kontext emuliert Netztrennung;
`navigator.onLine` ist `false`. Es wurden weder HTTP(S)-Requests noch
WebSocket-Versuche oder unbehandelte JavaScript-Ausnahmen erfasst. Der
Test fängt WebSocket-Versuche auch ohne erfolgreich gesendeten Handshake ab.

| Ausgangslage | Daten vor dem Start | Beobachtung |
| --- | --- | --- |
| Frisch | Kein Spielstand | 10.000 Spielchips, Start auf der Mitternachtsmeile |
| Gast (v1) | Gemeinsames Gastbeispiel, 12.500 Spielchips, kein Besitz | Guthaben lädt; öffentliches Casino und Lucky 7 erreichbar |
| Besitzer (v1) | Gemeinsames Besitzerbeispiel, 230 Spielchips, Club 08, drei Automaten und zwei Mitarbeiter | Guthaben lädt; öffentlicher Rundgang und separate Tür zu Club 08; Rang Direktor |

Gast und Besitzer stammen aus `tests/contracts/m0-v1.json` in
[M0D-Commit `6ae1658`](https://github.com/maximislamov/Casinomania/commit/6ae1658128444cd9bc6cba30b162c9ac8c7374a2).
Der Test setzt nur `legacy` unter `lucky8.v1` und nur im ersten Tab.

## Ablauf und Ergebnis

| Schritt | Soll am Referenzstand | Ist |
| --- | --- | --- |
| Welt fokussieren und `W` bis „Lucky8 betreten“ halten | Figur läuft geradeaus; Third-Person-Kamera folgt von hinten | Bestanden: Z sinkt um mehr als vier Welteinheiten; Kamera folgt in positiver Höhe hinter der Figur |
| Vor der Tür `E`, dann `↑` bis „Lucky 7 spielen“ | Eintritt in die Spielhalle; Pfeiltaste bewegt die Figur bis zum Automaten | Bestanden |
| `E`, Lucky 7 öffnen, im Hauptmenü „3D-Welt“ anklicken | Lucky 7 ist offen; ohne laufenden Einsatz kehrt man an denselben Automaten und dieselbe Position zurück | Bestanden: in allen Fällen vor und nach dem Spiel exakt gleiche X/Z-Werte im Renderbild (`x = 0`, `z ≈ 6,112`; der genaue Wert hängt vom Frame ab) |
| `↓` bis „Zur Straße“, dann `E` | Ausgang führt auf die Straße vor die Lucky8-Tür | Bestanden: Straße sichtbar, „Lucky8 betreten“ erneut erreichbar |
| Tab schließen und Datei im selben Browserkontext neu öffnen | HTML startet offline an der ursprünglichen Position auf der Straße; v1-Guthaben und Besitz bleiben erhalten | Bestanden: `x = 0, z = 7`; vorhandene Spieler-, Duell- und Gastguthaben bleiben getrennt und erhalten |
| Als Besitzer nach Neustart `D` in Richtung Objekt 08, dann `W` und `E` bei „Privatcasino betreten“ | Besitzer betritt Club 08; Automaten, Personaldaten und Rang stammen aus dem alten Stand | Bestanden |

## M0 wiederholen

Für den Referenzlauf den integrierten M0-Stand `a80c54e` verwenden. Der
M0-Test läuft noch zur damaligen Club-08-Tür rechts neben Lucky8. Seit M1
liegt die Tür auf der anderen Straßenseite; dafür gibt es einen eigenen Lauf.

Benötigt Python, Node.js, Google Chrome und `playwright-core` 1.55.0.
Playwright kann außerhalb des Repositories installiert werden; der Test
verwendet das vorhandene Chrome und lädt keinen Browser herunter.
Beispiel für PowerShell ab Repository-Wurzel. Quellstand und HTML werden
in ein separates temporäres Verzeichnis geschrieben:

```powershell
$qa = Join-Path ([System.IO.Path]::GetTempPath()) "lucky8-qa-$([guid]::NewGuid())"
New-Item -ItemType Directory $qa | Out-Null
$archive = Join-Path $qa 'm0.zip'
git archive --format=zip --output=$archive a80c54e
Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $qa 'm0')
$m0 = Join-Path $qa 'm0/prototypes/lucky8-web'
npm install --prefix $qa playwright-core@1.55.0
$env:PLAYWRIGHT_CORE = Join-Path $qa 'node_modules/playwright-core'
python "$m0/build.py"
node --test "$m0/tests/tycoon.test.cjs"
node "$m0/tests/ui/baseline/pc.cjs" "$m0/tests/contracts/m0-v1.json" "$m0/dist/Lucky8-3D.html"
```

Der archivierte Stand `a80c54e` bestand alle drei Browserfälle (HTML-SHA-256
`AD59A4E3D13C2971C5CC9BA72DF390B5EA9836760B8FBAAF3031E52E22600F6E`).
Historische Messung auf `04e4521`: Offline-Build erfolgreich (SHA-256
`BC753167B916C59F40758BCC688D23D81D9A8882F7D37B37914F2472E39A5677`),
13 Modelltests grün und alle drei Browserfälle bestanden.
Der Nachweis gilt für einen neuen Tab im selben Browserprofil, nicht
für die Datenübernahme zwischen Preview, lokaler Datei und Installer.

## Separater Vergleich mit M0D

Der gleiche Lauf bestand am separat gebauten Offline-Artefakt von
[M0D `3720af8`](https://github.com/maximislamov/Casinomania/commit/3720af817c71d0cb1d7782d3dd6af3d2d1e51c8b)
(SHA-256 `69F9AEEEC94E877625C949E003215E3CEDEB706A65B7515A6C7A6EF7FA5E9F90`).
Für die Wiederholung den absoluten Pfad zu diesem separaten HTML-Build als
zweites Argument an `pc.cjs` übergeben. So bleibt der Referenz-Build unangetastet.

Der Test vergleicht zusätzlich den unmittelbar migrierten Weltzustand mit
`world` aus den Beispielen: Gast mit freiem `plot-08`, Besitzer mit
`plot-08` → `club-08`. IDs, getrennte Guthaben, Automaten und Personal bleiben
im aktiven v2-Stand beim Offline-Wiederöffnen erhalten; die ursprünglichen
v1-Daten bleiben unverändert. Schichtabhängige Werte können sich ändern.
Dieser Vergleich ersetzt nicht Devins Integrationsprüfung des finalen PR-Stands.

## M1 · Baufläche gegenüber und neuer Eingang

Der M1-Rundgang verwendet den neuen Weg und benötigt einen Build mit **M1D
und M1O**. Nach der Integration beide Befehle ab Repository-Wurzel ausführen. `PLAYWRIGHT_CORE`
wie oben setzen, falls die Bibliothek außerhalb des Repositories liegt.

```powershell
python prototypes/lucky8-web/build.py
node prototypes/lucky8-web/tests/ui/m1/pc.cjs
```

Vor der Integration kann dem Skript stattdessen der absolute Pfad zum
HTML-Artefakt eines separaten gemeinsamen Prüf-Builds übergeben werden.
In Chrome 158 bei 1440 × 900 und emulierter Netztrennung wurden geprüft:

1. Frischer Start mit 10.000 Spielchips: Der Baupreis von 15.000 Chips ist
   sichtbar, der Bau ist gesperrt.
2. Von der öffentlichen Halle über die Straße zur neuen Fläche: Ein
   erzwungener Schreibfehler ändert weder Besitz noch Guthaben. Der Retry
   eröffnet `club-08` mit Lucky 7 für 15.000 Chips. Nach einer Lucky-7-Runde
   geht es an dieselbe X/Z-Position zurück. Der Ausgang führt vor Club 08;
   nach dem Neuladen ist dieselbe Tür erneut nutzbar.
3. Alter Besitzerspielstand ohne WebGL: Club 08 und sein Automat sind über
   die Textnavigation erreichbar, ohne den Bau nochmals abzubuchen.

## Schmale 3D-Steuerleiste per Touch

Der Test nutzt Google Chrome mit emuliertem Touch bei 320 CSS-Pixeln und
aktivem WebGL. Er prueft die gestapelte Steuerleiste, die Bewegung beim
Halten, den Stillstand nach Abbruch und Loslassen sowie den Eintritt in
Lucky8 per Antippen. Spielstand und Netzwerk bleiben unveraendert.

```powershell
python prototypes/lucky8-web/build.py
node prototypes/lucky8-web/tests/ui/m2/touch.cjs
```

`PLAYWRIGHT_CORE` kann wie oben auf eine externe Installation verweisen.
Optional kann der Pfad zu einer gebauten Offline-HTML als erstes Argument
uebergeben werden. Der Lauf ersetzt keinen Test auf einem echten Touchgeraet.

## Duelle und offene Prüfungen

- **Ist auf `04e4521`:** Coin Clash, Dice Duel, 21 Blitz und Gold Rush sind
  lokale Zwei-Personen-Spiele oder Online-Duelle per PeerJS-Einladung.
  Sie nutzen getrennte Duellguthaben. Im Rundgang wurde kein Duell gespielt.
- **Soll für die installierbare PC-Fassung:** Alle vier Duelle offline
  Mensch gegen Bots; kein Mensch-gegen-Mensch-Matchmaking. Bestehende
  Duellguthaben bleiben erhalten und vom normalen Spielguthaben getrennt.
- **Offen:** Installer, Bot-Spielabläufe, vollständige Minispiel-Abnahme,
  visuelle Prüfung der Kamera am interaktiven Fenster und weitere Browser
  oder Hardware. In M0 wurde Lucky 7 nur geöffnet und ohne Einsatz verlassen;
  M1 prüft eine abgeschlossene Lucky-7-Runde. Kein vollständiger Neustart
  des Browserprozesses wurde geprüft.

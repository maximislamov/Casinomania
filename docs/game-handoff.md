# Lucky8 3D: Spielstand und Uebergabe

## Ziel und spielbarer Stand

Der Spieler laeuft mit einer sichtbaren Figur von der Mitternachtsmeile in die
oeffentliche Lucky8-Spielhalle. Die Welt ist echtes 3D; die Minispiele behalten
ihre vorhandene Ansicht. WASD oder Pfeiltasten bewegen die Figur, E interagiert.
Es gibt Touch-Steuerung und eine direkte Textnavigation, falls WebGL ausfaellt.

- Start: 10.000 Spielchips. Die Lizenz fuer Objekt 08 kostet einmalig 15.000
  Chips und stellt den ersten Lucky-7-Automaten im Club 08 auf.
- Die bestehenden Spiele sind Lucky 7, Roulette, Blackjack, Crash, Plinko,
  Mines, Dice, Hi-Lo, Coin Clash, Dice Duel, 21 Blitz und Gold Rush. Die vier
  Duelle verwenden ein separates Guthaben und finanzieren die Lizenz nicht.
- Im eigenen Casino sind Stellplaetze bebaubar und die Automaten bespielbar.
  Im Buero stellt man bis zu drei Mitarbeiter ein und holt positives
  Tresorguthaben ab. Sichtbare Spiel-Tabs fuehren alle 3,5 Sekunden eine Schicht
  aus; simulierte Besucher koennen Gewinne oder Verluste fuer das Haus bringen.
- Besuche schalten mehr Stellplaetze frei: Betreiber hat drei, Direktor ab 20
  Besuchen fuenf und CEO ab 60 Besuchen acht. Lucky 7 und Dice sind von Anfang an
  baubar, Plinko ab Direktor. Position beim Minispiel-Wechsel bleibt erhalten.
- Auf Grundstueck 09 westlich von Club 08 steht die Bar 09 fuer 30.000 Chips
  einmalig: Gaeste bestellen Getraenke, die du kostenlos an der Theke
  servierst; jede richtige Bestellung bringt 50 Chips in den Tresor, den die
  Kasse abholt. Fuer 5.000 Chips stellt sie einen Barkeeper ein, der auch
  waehrend deiner Abwesenheit Getraenke serviert.

## Technische Landkarte

Alle folgenden Pfade sind relativ zu `prototypes/lucky8-web/`.

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `style.css`, `main.js` | Navigation, Spielkonto, Verlauf, Minispiel-API, Schicht-Timer und Speicherung |
| `world.js`, `world.css` | Drei begehbare Orte, Third-Person-Kamera, Kollisionen, Interaktionen und Text-Fallback |
| `tycoon.js` | Kauf, Platzierung, Personal, Tresor und Besuchersimulation; Betraege in Hundertstel Chips |
| `games/` | Die 12 vorhandenen Spiele, angebunden ueber `window.games` |
| `vendor/`, `assets/` | Lokales Three.js, Bilder, Schrift und Lizenzen; kein CDN fuer die 3D-Welt |
| `build.py` | Erzeugt `dist/Lucky8-3D.html` als einzelne Datei mit eingebetteten Ressourcen |
| `tests/tycoon.test.cjs` | Node-Tests fuer Kauf, Preise, Schichten, Tresor und Rangspruenge |

Der Browser speichert unter `lucky8.v1` mit `localStorage`. Konto, Automaten,
Personal und Fortschritt bleiben beim Neuladen erhalten; Vorschau-URL und
Offline-Datei verwenden unterschiedliche Speicherbereiche. Die online
verabredeten Duelle nutzen bereits PeerJS und brauchen Internet. Lokal am
selben Geraet funktionieren Duelle auch offline. Echtgeld ist nicht vorgesehen.

## Letzte Verifikation und offene Punkte

- 13 Modelltests bestanden. Auf dem uebernommenen Stand wurden die komplette
  3D-Spielschleife bis zum Casinobetrieb, Schicht und Auszahlung, Touch am
  schmalen Browser, Text-Fallback und die Offline-Datei geprueft.
- Alle 12 Spiele liessen sich oeffnen; ein lokales Duell hat nur das Duellkonto
  veraendert. Eine echte PeerJS-Verbindung zwischen zwei Spielern wurde nicht
  geprueft. Langzeit-Balance und echte Mobilgeraete sind weitere Testfelder.
- Der Prototyp ist kein Cloud-Deployment. Devin Cloud und OpenCode beziehen
  Code und Projektkontext aus GitHub; der lokale Browser-Spielstand wird nicht
  uebertragen.

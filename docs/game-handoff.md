# Lucky8 3D: Spielstand und Uebergabe

## Ziel und spielbarer Stand

Der Spieler laeuft mit einer sichtbaren Figur von der Mitternachtsmeile in die
oeffentliche Lucky8-Spielhalle. Die Welt ist echtes 3D; die Minispiele behalten
ihre vorhandene Ansicht. WASD oder Pfeiltasten bewegen die Figur, E interagiert.
Es gibt Touch-Steuerung und eine direkte Textnavigation, falls WebGL ausfaellt.

- Start: 10.000 Spielchips. Grundstueck 08 liegt gegenueber von Lucky8.
  Der Bau kostet einmalig 15.000 Chips und stellt den ersten Lucky-7-Automaten
  in Club 08 auf. Migrierte Besitzer behalten ihren Club ohne erneute Zahlung.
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

## Technische Landkarte

Alle folgenden Pfade sind relativ zu `prototypes/lucky8-web/`.

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `style.css`, `main.js` | Navigation, Spielkonto, Verlauf, Minispiel-API, Schicht-Timer und Speicherung |
| `world.js`, `world.css` | Drei begehbare Orte, Third-Person-Kamera, Kollisionen, Interaktionen und Text-Fallback |
| `tycoon.js` | Kauf, Platzierung, Personal, Tresor und Besuchersimulation; Betraege in Hundertstel Chips |
| `domain/save.js` | v1-Migration, aktiver v2-Spielstand und revisionsgeprueftes Speichern |
| `domain/property.js` | Bauangebot und gespeicherter Bau fuer Grundstueck 08 |
| `domain/operations.js` | Tresorentnahme pro Betriebs-ID; der bestehende Club nutzt denselben Buchungsweg |
| `games/` | Die 12 vorhandenen Spiele, angebunden ueber `window.games` |
| `vendor/`, `assets/` | Lokales Three.js, Bilder, Schrift und Lizenzen; kein CDN fuer die 3D-Welt |
| `build.py` | Erzeugt `dist/Lucky8-3D.html` als einzelne Datei mit eingebetteten Ressourcen |
| `tests/*.test.cjs` | Node-Tests fuer Spielstand, Bau, Tresor und Casino-Modell |

Der Browser speichert in `localStorage` unter `lucky8.v2`. Beim ersten
Laden wird ein vorhandener v1-Stand uebernommen; `lucky8.v1` bleibt
unveraendert. Ein gueltiger v2-Stand hat Vorrang. Vorschau-URL und
Offline-Datei verwenden unterschiedliche Speicherbereiche. Schlaegt die
Speicherung einer Spielabrechnung fehl, zeigt der Host keinen gebuchten
Ausgang an; die Abrechnung kann im selben Tab erneut gespeichert werden.

Der Browser-Prototyp bietet PeerJS-Duelle (Internet erforderlich) und Duelle
am selben Geraet (offline). Fuer die installierbare PC-Fassung sind alle
vier Duelle offline gegen Bots vorgesehen, nicht gegen andere Menschen.
Die Duellguthaben bleiben vom normalen Konto getrennt. Bot-Duelle sind noch
nicht umgesetzt; Echtgeld ist nicht vorgesehen.

## Verifikation und offene Punkte

- Die getrennten [M0- und M1-Offline-Rundgaenge](qa/pc.md) dokumentieren den
  jeweils passenden Build. M0 prueft frischen Start, Gast und Altbesitzer.
  M1 prueft den Bau gegenueber von Lucky8, Schreibfehler und Wiederholung,
  eine Lucky-7-Runde sowie Rueckkehr und Neuladen.
- Der integrierte Tresorvertrag wurde mit zwei Referenzbetrieben geprueft:
  Nur der angegebene Tresor wird geleert. Wiederholung nach Neuladen bucht
  nicht doppelt. Die Testbetriebe sind keine zusaetzlichen Orte in der Welt.
- Noch offen sind unter anderem Installer, Bot-Duelle, vollstaendige
  Minispiel- und Langzeitpruefung, reale Mobilgeraete und Migration zwischen
  verschiedenen Speicherbereichen. Ein Browser-Spielstand bleibt lokal;
  er wird nicht in GitHub uebertragen.

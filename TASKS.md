# Casinomania • Entwicklungsplan zur Freigabe

Der Game Director entscheidet über den Umfang. Umsetzung erst nach Zustimmung. Ausgangspunkt ist die spielbare Lucky8-Welt. [Spielidee und offene Fragen](GAME_DESIGN.md) · [Verträge](ARCHITECTURE.md) · [Teamregeln](AGENTS.md)

## Ziel und Aufwand

Der erste spielbare Schnitt M0–M1 führt vom öffentlichen Casino über die Straße bis zum ersten eigenen Betrieb. Danach prüfen wir mit dem Director, ob Wege, Größenverhältnisse und Kaufablauf passen. Weitere Abschnitte werden einzeln besprochen. Die Spannen sind grobe **Personentage für beide Pakete zusammen**, keine Terminzusagen. Basis sind die bestehende Grafik, wiederverwendbare Innenräume, feste Bauflächen als Vorschlag und ein Offline-PC-Browser. Freies Bauen, zusätzliche Gebäudearten oder ein Installer erfordern eine neue Schätzung. Nach M1 anhand gemessener Arbeit nachschätzen.

| Abschnitt | Devin | OpenCode | Aufwand |
| --- | --- | --- | --- |
| M0 Bestand absichern | [M0D Spielstand und Verträge](https://github.com/maximislamov/Casinomania/issues/2) | [M0O PC-Rundgang als Referenz](https://github.com/maximislamov/Casinomania/issues/3) | 2–3 |
| M1 Erstes Casino gegenüber | [M1D Bau und Eigentum](https://github.com/maximislamov/Casinomania/issues/4) | [M1O Straße und erster Innenraum](https://github.com/maximislamov/Casinomania/issues/5) | 4–7 |
| M2 Mehrere Betriebe | [M2D Betriebswirtschaft je Gebäude](https://github.com/maximislamov/Casinomania/issues/6) | [M2O Gebäude und Personalansicht](https://github.com/maximislamov/Casinomania/issues/7) | 5–9 |
| M3 Tagesablauf und Schlaf | [M3D Spieluhr und Nachtwechsel](https://github.com/maximislamov/Casinomania/issues/8) | [M3O Bett, Tagesanzeige und Morgen](https://github.com/maximislamov/Casinomania/issues/9) | 3–5 |
| M4 Überfälle und Beobachterkamera | [M4D Nachtmodell und Abrechnung](https://github.com/maximislamov/Casinomania/issues/10) | [M4O Vorbereitung und Kamerafahrt](https://github.com/maximislamov/Casinomania/issues/11) | 5–9 |
| M5 Startcasino übernehmen | [M5D Übernahme und Langzeitziele](https://github.com/maximislamov/Casinomania/issues/12) | [M5O Kaufansicht und sichtbarer Besitz](https://github.com/maximislamov/Casinomania/issues/13) | 3–6 |
| M6 PC-Abnahme | [M6D Integration und Offline-Build](https://github.com/maximislamov/Casinomania/issues/14) | [M6O PC-Spieltest und Darstellung](https://github.com/maximislamov/Casinomania/issues/15) | 3–5 |

## Start- und Integrationsmatrix

Alle Pakete warten auf die Zustimmung zum Plan und die Entscheidung zum jeweiligen Abschnitt. D steht für Devin, O für OpenCode. „Frei“ bedeutet technisch unabhängig. Die Startspalten nennen die direkten Vorgänger für die Einzelarbeit. Eine komplette Zeile muss erst für die gemeinsame Abnahme zusammenlaufen.

| Abschnitt | Devin startet nach | OpenCode startet nach | Gemeinsame Abnahme |
| --- | --- | --- | --- |
| M0 | Frei | Frei | Neuen und alten Stand mit dem M0-Referenzlauf vergleichen. M0O kann bereits am unveränderten Ausgangsstand geprüft werden. |
| M1 | M0D | M0O | M0D und M0O müssen integriert sein. Gemeinsam Bau und Rückweg mit echter Speicherung prüfen. |
| M2 | M1D | M1O | M1 muss integriert sein. Zwei echte Betriebs-IDs und getrennte Konten prüfen. |
| M3 | M0D | M0O | Die echte Schichtkopplung braucht M2. Uhr und Bett vorher isoliert mit Beispieldaten prüfen. |
| M4 | M2D + M3D | M3O + M1O | M2 und M3 müssen integriert sein. Eine vollständige Nacht mit beiden PRs und gespeichertem Verlauf prüfen. |
| M5 | M2D | M1O | M2 muss integriert sein. M4 ist unabhängig. Für einen weiteren Tag braucht der gemeinsame Test zusätzlich M3. |
| M6 | M0–M5 | M0–M5 | M0 bis M5 müssen integriert sein. Beide Agenten testen denselben Commit und dieselbe Offline-Datei. |

## Arbeitsreihenfolge und Übergaben

1. Beide beginnen nach Freigabe mit M0 auf demselben Basis-Commit. Devin veröffentlicht zuerst die Datenbeispiele im eigenen PR. OpenCode kann die Referenz unabhängig aufnehmen. Liegen die Beispiele noch nicht vor, dienen die dokumentierten Rückgaben als lokale Testdaten.
2. M1 hat Priorität für den ersten spielbaren Abschnitt. Nach dem jeweils eigenen M0-Paket sind auch M3-Uhr und Bettansicht vorziehbar. Wer beim Bauen auf eine Entscheidung wartet, nimmt das bereits freigegebene unabhängige Modul.
3. Nach M1 folgt M2. M5O kann bereits nach M1O mit Beispielwerten starten. M4O braucht M1O und M3O. M5D kann bei ausstehenden Nachtregeln vor M4D umgesetzt werden.
4. Für die Endabnahme friert Devin die Build-ID ein. M6D prüft Daten und Paket, M6O die Darstellung. Bei Abweichungen meldet der Finder genau ein Issue mit Reproduktion und Dateieigentümer.

**Dateikonflikte.** Die Schreibbereiche in den Issues sind exklusiv. Nur Devin bearbeitet main.js und index.html. Nur OpenCode bearbeitet world.js und world.css. Bei mehreren offenen PRs desselben Agenten bleibt jeder Einstiegspunkt bis zum Merge für genau einen PR reserviert. Vorgezogene Pakete ändern nur ihre isolierten Module. M3O und M5O liefern registrierbare Ansichten, die Devin im eigenen Paket einbindet. Keine gemeinsam bearbeiteten Statusdateien.

**Übergabe.** Jeder Agent meldet im Issue Basis-Commit, reservierte Pfade, Vertragsversion, Beispiel, Prüfschritte und PR. Im Blockerfall sofort den fehlenden Vorgänger, den betroffenen Test und die vorziehbare Arbeit an den Director melden. Bei abweichendem Vertrag zuerst eine kompatible Ergänzung vereinbaren und das Beispiel aktualisieren.

**Merge pro geprüftem Paket.** Der jeweils andere Agent prüft den aktuellen Diff. Devin verifiziert das Paket in einem temporären Worktree mit aktuellem main. Unabhängig lauffähige Änderungen nach den relevanten Integrationsprüfungen einzeln per PR zusammenführen. Bei gekoppelten PRs beide Spitzen zusammen testen, kompatiblen Anbieter zuerst integrieren und den Verbraucher auf dem neuen main erneut prüfen. Bei Konflikten, ausstehendem Review oder fehlgeschlagenen Tests bleibt der PR offen. Nach jedem Paar den gemeinsamen Spielweg prüfen und die Ergebnisse im Issue festhalten.

Für die Grundprüfung gelten [AGENTS.md](AGENTS.md), bestehende Modelltests, die betroffenen Modultests, Offline-Build, PC-Spielweg und Speichern/Laden. Die Endabnahme ersetzt keine Zwischenprüfung.

## Aufgaben und direkt kopierbare Prompts

### M0 • Bestand absichern

Director-Entscheidung – PC-Auslieferung und Umgang mit Duellen.

Schnittstelle – v1-Import → readWorld() mit revision und stabilen IDs. Referenzfälle Gast und Besitzer.

**[M0D Devin – Spielstand und Verträge](https://github.com/maximislamov/Casinomania/issues/2)** · `devin/lucky8-m0d`

Erstelle v2-Migration, lesbaren Adapter und Beispieldaten für leere, eigene und mehrere Flächen sowie Nacht und Übernahme. Prüfe die freigegebene PC-Konfiguration. Gast und Besitzer laden korrekt. Ein zweiter Import dupliziert nichts. Ein Schreibfehler erhält v1. Die 13 Bestandstests laufen.

**[M0O OpenCode – PC-Rundgang als Referenz](https://github.com/maximislamov/Casinomania/issues/3)** · `opencode/lucky8-m0o`

Dokumentiere reproduzierbar Tastatur, Kamera, Türen und Rückkehr aus einem Minispiel. Erstelle einen isolierten Testablauf für den heutigen Stand. Auflösung und Browser, Laufweg und Rückkehrposition sind dokumentiert. Die Offline-Datei startet ohne Netz. Neue Sichtbarkeitsregeln aus der Freigabe sind als Soll vermerkt.

**Gemeinsamer Test** – Alten Spielstand laden, Tisch öffnen, zurückgehen und offline neu starten.

**OpenCode-Prompt**

~~~text
Du bist OpenCode für maximislamov/Casinomania. Übernimm M0O – PC-Rundgang als Referenz. Issue https://github.com/maximislamov/Casinomania/issues/3
Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Erst nach dokumentierter Freigabe und Klärung von „PC-Auslieferung und Umgang mit Duellen“ starten. Technische Startbedingung: keine technischen Vorgänger. Bei Blockade sofort fehlende Entscheidung oder Issue-ID melden und nur freigegebene unabhängige Arbeit vorziehen.

Nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m0o ab origin/main anlegen. Reserviere im Issue ausschließlich tests/ui/baseline/, docs/qa/pc.md (Code unter prototypes/lucky8-web/, docs ab Repo-Wurzel). Bewahre fremde Änderungen. Halte die bestehende Lucky8-Welt und ihren Stil bei.

Dokumentiere reproduzierbar Tastatur, Kamera, Türen und Rückkehr aus einem Minispiel. Erstelle einen isolierten Testablauf für den heutigen Stand.
Vertrag v2: v1-Import → readWorld() mit revision und stabilen IDs. Referenzfälle Gast und Besitzer. Nutze bei fehlender Gegenseite die vereinbarten Beispiele. Keine Geschäftsregeln erfinden.
Einzelabnahme: Auflösung und Browser, Laufweg und Rückkehrposition sind dokumentiert. Die Offline-Datei startet ohne Netz. Neue Sichtbarkeitsregeln aus der Freigabe sind als Soll vermerkt.
Integration: Neuen und alten Stand mit dem M0-Referenzlauf vergleichen. M0O kann bereits am unveränderten Ausgangsstand geprüft werden. Alten Spielstand laden, Tisch öffnen, zurückgehen und offline neu starten.

Führe die relevanten Tests aus AGENTS.md aus. Dokumentiere Stand, Prüfergebnisse und Lücken im Issue. Öffne einen PR gegen main und fordere Devin zum Review auf. Merge nur durch Devin nach erfolgreichem Review und Integrationstest.
~~~

### M1 • Erstes Casino gegenüber

Director-Entscheidung – Bauweise und Kosten des ersten Grundstücks.

Schnittstelle – build({plotId, kind}) als Nutzdaten für dispatch. built liefert die venueId. Fehlerfälle PLOT_OCCUPIED und INSUFFICIENT_FUNDS.

**[M1D Devin – Bau und Eigentum](https://github.com/maximislamov/Casinomania/issues/4)** · `devin/lucky8-m1d`

Verbinde build mit Fläche, Preis, Besitz, Eingang und altem Objekt 08. Liefere Ereignisse und Fehlercodes. Zu wenig Geld und belegter Platz ändern nichts. Ein gültiger Bau belastet genau einmal. Der Altbesitzer behält seinen Betrieb.

**[M1O OpenCode – Straße und erster Innenraum](https://github.com/maximislamov/Casinomania/issues/5)** · `opencode/lucky8-m1o`

Erweitere die bestehende Straße im aktuellen Stil. Zeige Lucky8 als größtes Casino und gegenüber eine freie Fläche. Nutze den Bauvertrag mit Beispieldaten. Weg, Kollision, Bauhinweis, sichtbares Gebäude und Eingang stimmen überein. Nach Tischbesuch stimmt die Position. Keine zweite Spielwelt.

**Gemeinsamer Test** – Aus dem großen Casino zur leeren Fläche gehen, bauen, eintreten, Lucky 7 spielen und nach Neuladen zurückkehren.

**OpenCode-Prompt**

~~~text
Du bist OpenCode für maximislamov/Casinomania. Übernimm M1O – Straße und erster Innenraum. Issue https://github.com/maximislamov/Casinomania/issues/5
Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Erst nach dokumentierter Freigabe und Klärung von „Bauweise und Kosten des ersten Grundstücks“ starten. Technische Startbedingung: M0O (#3). Bei Blockade sofort fehlende Entscheidung oder Issue-ID melden und nur freigegebene unabhängige Arbeit vorziehen.

Nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m1o ab origin/main anlegen. Reserviere im Issue ausschließlich world.js, world.css, views/plots.js (Code unter prototypes/lucky8-web/, docs ab Repo-Wurzel). Bewahre fremde Änderungen. Halte die bestehende Lucky8-Welt und ihren Stil bei.

Erweitere die bestehende Straße im aktuellen Stil. Zeige Lucky8 als größtes Casino und gegenüber eine freie Fläche. Nutze den Bauvertrag mit Beispieldaten.
Vertrag v2: build({plotId, kind}) als Nutzdaten für dispatch. built liefert die venueId. Fehlerfälle PLOT_OCCUPIED und INSUFFICIENT_FUNDS. Nutze bei fehlender Gegenseite die vereinbarten Beispiele. Keine Geschäftsregeln erfinden.
Einzelabnahme: Weg, Kollision, Bauhinweis, sichtbares Gebäude und Eingang stimmen überein. Nach Tischbesuch stimmt die Position. Keine zweite Spielwelt.
Integration: M0D und M0O müssen integriert sein. Gemeinsam Bau und Rückweg mit echter Speicherung prüfen. Aus dem großen Casino zur leeren Fläche gehen, bauen, eintreten, Lucky 7 spielen und nach Neuladen zurückkehren.

Führe die relevanten Tests aus AGENTS.md aus. Dokumentiere Stand, Prüfergebnisse und Lücken im Issue. Öffne einen PR gegen main und fordere Devin zum Review auf. Merge nur durch Devin nach erfolgreichem Review und Integrationstest.
~~~

### M2 • Mehrere Betriebe

Director-Entscheidung – Ladentypen, Rollen, Getränkeerlöse, Löhne und Freischaltungen.

Schnittstelle – hire, place und collect adressieren genau eine venueId. Die Ansicht liest staff, slots, vault und das Schichtergebnis.

**[M2D Devin – Betriebswirtschaft je Gebäude](https://github.com/maximislamov/Casinomania/issues/6)** · `devin/lucky8-m2d`

Trenne Personal, Stellplätze, Besucher, Getränkeumsatz und Tresor pro ID. Nutze einen gemeinsamen Schichttakt. Prüfe lange Folgen reproduzierbar. Gebäude A verändert beim Abholen weder B noch das Duellkonto. Einnahmen und Kosten sind nachvollziehbar. Neuladen erhält beide Teams.

**[M2O OpenCode – Gebäude und Personalansicht](https://github.com/maximislamov/Casinomania/issues/7)** · `opencode/lucky8-m2o`

Verwende die Innenraumansicht für mehrere Betriebs-IDs. Zeige Personal, Getränkeverkauf und Büro nach freigegebenem Umfang. Zwei Standorte sind einzeln betretbar. Auswahl, Personal und Kasse folgen der richtigen ID. Der Rückweg führt zur jeweiligen Tür.

**Gemeinsamer Test** – In zwei Betrieben unterschiedliche Teams einsetzen und nach mehreren Schichten nur einen Tresor abholen.

**OpenCode-Prompt**

~~~text
Du bist OpenCode für maximislamov/Casinomania. Übernimm M2O – Gebäude und Personalansicht. Issue https://github.com/maximislamov/Casinomania/issues/7
Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Erst nach dokumentierter Freigabe und Klärung von „Ladentypen, Rollen, Getränkeerlöse, Löhne und Freischaltungen“ starten. Technische Startbedingung: M1O (#5). Bei Blockade sofort fehlende Entscheidung oder Issue-ID melden und nur freigegebene unabhängige Arbeit vorziehen.

Nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m2o ab origin/main anlegen. Reserviere im Issue ausschließlich world.js, world.css, views/venues.js (Code unter prototypes/lucky8-web/, docs ab Repo-Wurzel). Bewahre fremde Änderungen. Halte die bestehende Lucky8-Welt und ihren Stil bei.

Verwende die Innenraumansicht für mehrere Betriebs-IDs. Zeige Personal, Getränkeverkauf und Büro nach freigegebenem Umfang.
Vertrag v2: hire, place und collect adressieren genau eine venueId. Die Ansicht liest staff, slots, vault und das Schichtergebnis. Nutze bei fehlender Gegenseite die vereinbarten Beispiele. Keine Geschäftsregeln erfinden.
Einzelabnahme: Zwei Standorte sind einzeln betretbar. Auswahl, Personal und Kasse folgen der richtigen ID. Der Rückweg führt zur jeweiligen Tür.
Integration: M1 muss integriert sein. Zwei echte Betriebs-IDs und getrennte Konten prüfen. In zwei Betrieben unterschiedliche Teams einsetzen und nach mehreren Schichten nur einen Tresor abholen.

Führe die relevanten Tests aus AGENTS.md aus. Dokumentiere Stand, Prüfergebnisse und Lücken im Issue. Öffne einen PR gegen main und fordere Devin zum Review auf. Merge nur durch Devin nach erfolgreichem Review und Integrationstest.
~~~

### M3 • Tagesablauf und Schlaf

Director-Entscheidung – Zeitregeln, Bettstandort und Schlafbedingung.

Schnittstelle – clock.phase, clock.elapsedMs und clock.canSleep aus readWorld(). sleep löst Morgen oder Überfall aus.

**[M3D Devin – Spieluhr und Nachtwechsel](https://github.com/maximislamov/Casinomania/issues/8)** · `devin/lucky8-m3d`

Entwickle advance und sleep isoliert mit Testuhr. Kopple den bestehenden Schichttakt erst beim integrierten Test an die Betriebe. Etwa 20 aktive Minuten je Tag gemäß Freigabe. Fokuswechsel und Laden verdoppeln keine Schicht. Ruhige Nacht überspringt genau einen Nachtabschnitt.

**[M3O OpenCode – Bett, Tagesanzeige und Morgen](https://github.com/maximislamov/Casinomania/issues/9)** · `opencode/lucky8-m3o`

Erstelle eine eigenständige Ansicht für Bett, Zeitanzeige und Schlafinteraktion gegen Beispieldaten. Melde die benötigte Einbindung an den Eigentümer der Welt. Schlafen ist nur in erlaubter Phase möglich. Ruhige Nacht zeigt keine Überfallszene. Kamera und Eingabe kehren beim Aufwachen zurück.

**Gemeinsamer Test** – Mit beschleunigter Testuhr einen Tag durchlaufen, schlafen und ohne Überfall direkt am nächsten Morgen spielen.

**OpenCode-Prompt**

~~~text
Du bist OpenCode für maximislamov/Casinomania. Übernimm M3O – Bett, Tagesanzeige und Morgen. Issue https://github.com/maximislamov/Casinomania/issues/9
Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Erst nach dokumentierter Freigabe und Klärung von „Zeitregeln, Bettstandort und Schlafbedingung“ starten. Technische Startbedingung: M0O (#3). Bei Blockade sofort fehlende Entscheidung oder Issue-ID melden und nur freigegebene unabhängige Arbeit vorziehen.

Nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m3o ab origin/main anlegen. Reserviere im Issue ausschließlich views/sleep.js, views/sleep.css (Code unter prototypes/lucky8-web/, docs ab Repo-Wurzel). Bewahre fremde Änderungen. Halte die bestehende Lucky8-Welt und ihren Stil bei.

Erstelle eine eigenständige Ansicht für Bett, Zeitanzeige und Schlafinteraktion gegen Beispieldaten. Melde die benötigte Einbindung an den Eigentümer der Welt.
Vertrag v2: clock.phase, clock.elapsedMs und clock.canSleep aus readWorld(). sleep löst Morgen oder Überfall aus. Nutze bei fehlender Gegenseite die vereinbarten Beispiele. Keine Geschäftsregeln erfinden.
Einzelabnahme: Schlafen ist nur in erlaubter Phase möglich. Ruhige Nacht zeigt keine Überfallszene. Kamera und Eingabe kehren beim Aufwachen zurück.
Integration: Die echte Schichtkopplung braucht M2. Uhr und Bett vorher isoliert mit Beispieldaten prüfen. Mit beschleunigter Testuhr einen Tag durchlaufen, schlafen und ohne Überfall direkt am nächsten Morgen spielen.

Führe die relevanten Tests aus AGENTS.md aus. Dokumentiere Stand, Prüfergebnisse und Lücken im Issue. Öffne einen PR gegen main und fordere Devin zum Review auf. Merge nur durch Devin nach erfolgreichem Review und Integrationstest.
~~~

### M4 • Überfälle und Beobachterkamera

Director-Entscheidung – Vorbereitung, abstrakte Schutzwerte, mögliche Verluste und Grenzen.

Schnittstelle – prepare vor dem Schlafen. raid.beats nur darstellen. finishNight mit nightId genau einmal anfordern.

**[M4D Devin – Nachtmodell und Abrechnung](https://github.com/maximislamov/Casinomania/issues/10)** · `devin/lucky8-m4d`

Plane den nächsten Angriff nach fünf bis sieben Nächten. Verarbeite die freigegebenen Schutzoptionen je Betrieb. Speichere Ablauf und Bilanz vor der Wiedergabe. Testfolgen enthalten Abstände 5, 6 und 7. Gleicher Spielstand ergibt denselben Verlauf. Wiederholtes finishNight belastet keinen Tresor doppelt.

**[M4O OpenCode – Vorbereitung und Kamerafahrt](https://github.com/maximislamov/Casinomania/issues/11)** · `opencode/lucky8-m4o`

Zeige die freigegebenen Vorbereitungen im Betrieb. Spiele die vorgegebenen beats vom Bett zur Gang und zu den betroffenen Gebäuden ab. Spieler beobachtet ohne direkte Steuerung. Die Kamera folgt den IDs. Bei Abschluss und erneutem Laden stimmen Morgenansicht und Eingabe.

**Gemeinsamer Test** – Ruhige und betroffene Nacht vergleichen, mitten in der Szene laden und genau eine Bilanz am Morgen prüfen.

**OpenCode-Prompt**

~~~text
Du bist OpenCode für maximislamov/Casinomania. Übernimm M4O – Vorbereitung und Kamerafahrt. Issue https://github.com/maximislamov/Casinomania/issues/11
Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Erst nach dokumentierter Freigabe und Klärung von „Vorbereitung, abstrakte Schutzwerte, mögliche Verluste und Grenzen“ starten. Technische Startbedingung: M3O (#9), M1O (#5). Bei Blockade sofort fehlende Entscheidung oder Issue-ID melden und nur freigegebene unabhängige Arbeit vorziehen.

Nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m4o ab origin/main anlegen. Reserviere im Issue ausschließlich world.js, views/raid.js, views/raid.css (Code unter prototypes/lucky8-web/, docs ab Repo-Wurzel). Bewahre fremde Änderungen. Halte die bestehende Lucky8-Welt und ihren Stil bei.

Zeige die freigegebenen Vorbereitungen im Betrieb. Spiele die vorgegebenen beats vom Bett zur Gang und zu den betroffenen Gebäuden ab.
Vertrag v2: prepare vor dem Schlafen. raid.beats nur darstellen. finishNight mit nightId genau einmal anfordern. Nutze bei fehlender Gegenseite die vereinbarten Beispiele. Keine Geschäftsregeln erfinden.
Einzelabnahme: Spieler beobachtet ohne direkte Steuerung. Die Kamera folgt den IDs. Bei Abschluss und erneutem Laden stimmen Morgenansicht und Eingabe.
Integration: M2 und M3 müssen integriert sein. Eine vollständige Nacht mit beiden PRs und gespeichertem Verlauf prüfen. Ruhige und betroffene Nacht vergleichen, mitten in der Szene laden und genau eine Bilanz am Morgen prüfen.

Führe die relevanten Tests aus AGENTS.md aus. Dokumentiere Stand, Prüfergebnisse und Lücken im Issue. Öffne einen PR gegen main und fordere Devin zum Review auf. Merge nur durch Devin nach erfolgreichem Review und Integrationstest.
~~~

### M5 • Startcasino übernehmen

Director-Entscheidung – Kaufpreis, Voraussetzungen, Weltumfang und Zielanzeige.

Schnittstelle – acquire mit venueId. Kaufoption aus dem Modell lesen. goals.ownsLucky8 und goals.allPlotsBuilt getrennt anzeigen.

**[M5D Devin – Übernahme und Langzeitziele](https://github.com/maximislamov/Casinomania/issues/12)** · `devin/lucky8-m5d`

Bilde Kaufbedingungen, Eigentümerwechsel und beide Ziele aus dem gespeicherten Bestand ab. Unzulässiger und wiederholter Kauf bleiben ohne Belastung. Tische bleiben zugänglich. Nach beiden Zielen laufen weitere Tage.

**[M5O OpenCode – Kaufansicht und sichtbarer Besitz](https://github.com/maximislamov/Casinomania/issues/13)** · `opencode/lucky8-m5o`

Nutze die bestehende Lucky8-Halle. Zeige Kaufbedingungen, Eigentum und belegte Flächen aus readWorld. Gesperrter und erfolgreicher Kauf sind unterscheidbar. Lucky8 bleibt das größte Haus. Weiteres Spielen bleibt möglich.

**Gemeinsamer Test** – Lucky8 kaufen, alle freigegebenen Flächen belegen und danach weiter spielen, speichern und laden.

**OpenCode-Prompt**

~~~text
Du bist OpenCode für maximislamov/Casinomania. Übernimm M5O – Kaufansicht und sichtbarer Besitz. Issue https://github.com/maximislamov/Casinomania/issues/13
Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Erst nach dokumentierter Freigabe und Klärung von „Kaufpreis, Voraussetzungen, Weltumfang und Zielanzeige“ starten. Technische Startbedingung: M1O (#5). Bei Blockade sofort fehlende Entscheidung oder Issue-ID melden und nur freigegebene unabhängige Arbeit vorziehen.

Nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m5o ab origin/main anlegen. Reserviere im Issue ausschließlich views/flagship.js, views/flagship.css (Code unter prototypes/lucky8-web/, docs ab Repo-Wurzel). Bewahre fremde Änderungen. Halte die bestehende Lucky8-Welt und ihren Stil bei.

Nutze die bestehende Lucky8-Halle. Zeige Kaufbedingungen, Eigentum und belegte Flächen aus readWorld.
Vertrag v2: acquire mit venueId. Kaufoption aus dem Modell lesen. goals.ownsLucky8 und goals.allPlotsBuilt getrennt anzeigen. Nutze bei fehlender Gegenseite die vereinbarten Beispiele. Keine Geschäftsregeln erfinden.
Einzelabnahme: Gesperrter und erfolgreicher Kauf sind unterscheidbar. Lucky8 bleibt das größte Haus. Weiteres Spielen bleibt möglich.
Integration: M2 muss integriert sein. M4 ist unabhängig. Für einen weiteren Tag braucht der gemeinsame Test zusätzlich M3. Lucky8 kaufen, alle freigegebenen Flächen belegen und danach weiter spielen, speichern und laden.

Führe die relevanten Tests aus AGENTS.md aus. Dokumentiere Stand, Prüfergebnisse und Lücken im Issue. Öffne einen PR gegen main und fordere Devin zum Review auf. Merge nur durch Devin nach erfolgreichem Review und Integrationstest.
~~~

### M6 • PC-Abnahme

Director-Entscheidung – Zielhardware und vereinbarte Auslieferungsform.

Schnittstelle – Gleiche Build-ID, gleicher Ausgangsspielstand und reproduzierbare Eingaben. Soll und Ist je Spielweg festhalten.

**[M6D Devin – Integration und Offline-Build](https://github.com/maximislamov/Casinomania/issues/14)** · `devin/lucky8-m6d`

Prüfe Build, Migration, Mehrfachbuchungen und lange Spielverläufe über mehrere Nächte bis nach der Übernahme. Reproduzierbare Testdaten und Ergebnisse liegen vor. Der PC-Einzelspieler startet offline. Kritische Fehler haben eigene Issues und erfolgreiche Nachtests.

**[M6O OpenCode – PC-Spieltest und Darstellung](https://github.com/maximislamov/Casinomania/issues/15)** · `opencode/lucky8-m6o`

Prüfe den kompletten Laufweg, wiederholte Raumwechsel, Kamerafahrt und Bedienung auf vereinbarter PC-Hardware. Vergleiche mit M0. Build-ID, Hardware, Bildzeiten, Eingabe, Fehler und Nachtests dokumentiert. Fehlende Hardware ist ausdrücklich als ungeprüft markiert.

**Gemeinsamer Test** – Frischen und migrierten Spielstand vom Start bis nach der Übernahme prüfen. Alle kritischen Fehler vor Freigabe schließen.

**OpenCode-Prompt**

~~~text
Du bist OpenCode für maximislamov/Casinomania. Übernimm M6O – PC-Spieltest und Darstellung. Issue https://github.com/maximislamov/Casinomania/issues/15
Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Erst nach dokumentierter Freigabe und Klärung von „Zielhardware und vereinbarte Auslieferungsform“ starten. Technische Startbedingung: M0D (#2), M0O (#3), M1D (#4), M1O (#5), M2D (#6), M2O (#7), M3D (#8), M3O (#9), M4D (#10), M4O (#11), M5D (#12), M5O (#13). Bei Blockade sofort fehlende Entscheidung oder Issue-ID melden und nur freigegebene unabhängige Arbeit vorziehen.

Nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m6o ab origin/main anlegen. Reserviere im Issue ausschließlich tests/ui/release/, docs/qa/pc-release.md (Code unter prototypes/lucky8-web/, docs ab Repo-Wurzel). Bewahre fremde Änderungen. Halte die bestehende Lucky8-Welt und ihren Stil bei.

Prüfe den kompletten Laufweg, wiederholte Raumwechsel, Kamerafahrt und Bedienung auf vereinbarter PC-Hardware. Vergleiche mit M0.
Vertrag v2: Gleiche Build-ID, gleicher Ausgangsspielstand und reproduzierbare Eingaben. Soll und Ist je Spielweg festhalten. Nutze bei fehlender Gegenseite die vereinbarten Beispiele. Keine Geschäftsregeln erfinden.
Einzelabnahme: Build-ID, Hardware, Bildzeiten, Eingabe, Fehler und Nachtests dokumentiert. Fehlende Hardware ist ausdrücklich als ungeprüft markiert.
Integration: M0 bis M5 müssen integriert sein. Beide Agenten testen denselben Commit und dieselbe Offline-Datei. Frischen und migrierten Spielstand vom Start bis nach der Übernahme prüfen. Alle kritischen Fehler vor Freigabe schließen.

Führe die relevanten Tests aus AGENTS.md aus. Dokumentiere Stand, Prüfergebnisse und Lücken im Issue. Öffne einen PR gegen main und fordere Devin zum Review auf. Merge nur durch Devin nach erfolgreichem Review und Integrationstest.
~~~

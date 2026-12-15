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

## Was parallel geht und was warten muss

- **M0 zuerst.** Die Referenzaufnahme und die Arbeit an Speicherformat und Vertragsbeispielen sind unabhängig. Vor dem ersten Umbau den bisherigen Laufweg sichern. Für den ersten Abschnitt 6–10 Personentage einschließlich M1 einplanen.
- **M1 und M3.** Nach M0 können die Agenten in ihren jeweiligen Bereichen bauen oder die isolierte Uhr und Schlafansicht vorziehen. M1 braucht für die Abnahme den migrierten Bestand. M3 kann die Zeit mit Beispieldaten testen. Die Verbindung zu allen Betrieben wartet auf M2.
- **M2 nach M1.** Echte Personalbuchungen brauchen stabile Betriebs-IDs, die zweite Tür braucht das erste betretbare Gebäude. Vor der Integration die erste Kaufstrecke gemeinsam abnehmen.
- **M4 wartet auf M2D und M3D für die Abrechnung.** Die Kamerafahrt kann nach Bettansicht und erstem Eingang mit aufgezeichneten Ereignissen entstehen. Erst mit echten Kassen und Uhr wird der Gesamtweg freigegeben.
- **M5 unabhängig von M4.** Das Kaufmodell braucht M2D, die Anzeige nur M1O und Beispieldaten. Bei offenen Nachtregeln M5 vorziehen. Für die Gesamtprüfung beider Ziele müssen alle freigegebenen Flächen spielbar sein.
- **M6 zuletzt.** Beide prüfen denselben integrierten Stand. Bei Änderungen nach dem Test betroffene Wege erneut prüfen.

Die Vorgänger unten gelten für den Beginn der jeweiligen Einzelarbeit. Die obigen Integrationsbedingungen gelten zusätzlich. Pro Agent ein aktiver Schreibbereich. Gemeinsam genutzte Einstiegspunkte wie main.js und index.html nur durch Devin, world.js nur durch OpenCode und jeweils erst nach der vorherigen Änderung daran anfassen. Beim Vorziehen ausschließlich isolierte Module bearbeiten. In M3 und M5 bindet OpenCode die Ansichten über die von Devin registrierten Skripte an. Bei Bedarf world.js vorab im betreffenden Issue reservieren und die Erweiterung des Schreibbereichs festhalten.

## Prüfung und regelmäßige Zusammenführung

Je Paket ein Branch, ein Issue und ein PR gegen main. Beispielantworten ermöglichen unabhängige Tests. Vor jedem Merge prüft der andere Agent den Diff. Devin testet die Kombination beider PR-Stände in einem temporären Integrations-Worktree auf aktuellem main. Vertragsanbieter zuerst mergen, sofern er allein kompatibel ist. Danach den zweiten Stand auf aktualisiertem main erneut prüfen. Keine Zusammenführung bei Konflikten, fehlender Abnahme oder roten Tests.

Die Grundprüfung umfasst die Modelltests und den Offline-Build aus [AGENTS.md](AGENTS.md), neue Modultests, einen PC-Browserdurchlauf und einen Speicher-/Ladetest. Das Issue erhält geprüfte Commit-IDs, Soll und Ist, offene Lücken und den PR. Der Game Director erhält nach jedem Abschnitt den spielbaren Stand und die nächste Entscheidung. Bestehende PeerJS- und Mobiltests bleiben als historische Prüflücken in der [Übergabe](docs/game-handoff.md).

## Pakete und kopierbare OpenCode-Prompts

### M0 • Bestand absichern

**Director vor Start** – PC-Auslieferung und Umgang mit Duellen.

**[M0D Spielstand und Verträge](https://github.com/maximislamov/Casinomania/issues/2)** · Devin · Start nach Freigabe ohne technische Vorgänger

Erstelle v2-Migration, lesbaren Adapter und Beispieldaten für leere, eigene und mehrere Flächen sowie Nacht und Übernahme. Prüfe die freigegebene PC-Konfiguration. Gast und Besitzer laden korrekt. Ein zweiter Import dupliziert nichts. Ein Schreibfehler erhält v1. Die 13 Bestandstests laufen.

**[M0O PC-Rundgang als Referenz](https://github.com/maximislamov/Casinomania/issues/3)** · OpenCode · Start nach Freigabe ohne technische Vorgänger

Dokumentiere reproduzierbar Tastatur, Kamera, Türen und Rückkehr aus einem Minispiel. Erstelle einen isolierten Testablauf für den heutigen Stand. Auflösung und Browser, Laufweg und Rückkehrposition sind dokumentiert. Die Offline-Datei startet ohne Netz. Neue Sichtbarkeitsregeln aus der Freigabe sind als Soll vermerkt.

**Gemeinsame Abnahme** – Alten Spielstand laden, Tisch öffnen, zurückgehen und offline neu starten.

**Prompt für OpenCode**

~~~text
Du bist OpenCode in maximislamov/Casinomania. Übernimm M0O – PC-Rundgang als Referenz. Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Prüfe das zugehörige GitHub-Issue und die Freigabe des Game Directors. Ohne Freigabe oder bei offenen Regeln bitte stoppen und nachfragen.

Vorbedingungen: keine technischen Vorgänger. Director-Entscheidung: PC-Auslieferung und Umgang mit Duellen. Nutze nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m0o ab origin/main. Reserviere im Issue nur tests/ui/baseline/, docs/qa/pc.md (Codepfade relativ zu prototypes/lucky8-web/, docs/ ab Repo-Wurzel).

Dokumentiere reproduzierbar Tastatur, Kamera, Türen und Rückkehr aus einem Minispiel. Erstelle einen isolierten Testablauf für den heutigen Stand. Verwende die Verträge aus ARCHITECTURE.md. Bei fehlendem Gegenstück verwende isolierte Beispieldaten. Keine fremden Dateien ändern.

Abnahme: Auflösung und Browser, Laufweg und Rückkehrposition sind dokumentiert. Die Offline-Datei startet ohne Netz. Neue Sichtbarkeitsregeln aus der Freigabe sind als Soll vermerkt. Gemeinsamer Integrationstest: Alten Spielstand laden, Tisch öffnen, zurückgehen und offline neu starten.

Führe die relevanten Tests aus AGENTS.md aus und prüfe den betroffenen PC-Spielweg. Aktualisiere das Issue, eröffne einen PR gegen main mit Ergebnissen und Lücken und bitte Devin um Review. Kein eigenständiger Merge.
~~~

### M1 • Erstes Casino gegenüber

**Director vor Start** – Bauweise und Kosten des ersten Grundstücks.

**[M1D Bau und Eigentum](https://github.com/maximislamov/Casinomania/issues/4)** · Devin · Start nach M0D

Verbinde build mit Fläche, Preis, Besitz, Eingang und altem Objekt 08. Liefere Ereignisse und Fehlercodes. Zu wenig Geld und belegter Platz ändern nichts. Ein gültiger Bau belastet genau einmal. Der Altbesitzer behält seinen Betrieb.

**[M1O Straße und erster Innenraum](https://github.com/maximislamov/Casinomania/issues/5)** · OpenCode · Start nach M0O

Erweitere die bestehende Straße im aktuellen Stil. Zeige Lucky8 als größtes Casino und gegenüber eine freie Fläche. Nutze den Bauvertrag mit Beispieldaten. Weg, Kollision, Bauhinweis, sichtbares Gebäude und Eingang stimmen überein. Nach Tischbesuch stimmt die Position. Keine zweite Spielwelt.

**Gemeinsame Abnahme** – Aus dem großen Casino zur leeren Fläche gehen, bauen, eintreten, Lucky 7 spielen und nach Neuladen zurückkehren.

**Prompt für OpenCode**

~~~text
Du bist OpenCode in maximislamov/Casinomania. Übernimm M1O – Straße und erster Innenraum. Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Prüfe das zugehörige GitHub-Issue und die Freigabe des Game Directors. Ohne Freigabe oder bei offenen Regeln bitte stoppen und nachfragen.

Vorbedingungen: M0O. Director-Entscheidung: Bauweise und Kosten des ersten Grundstücks. Nutze nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m1o ab origin/main. Reserviere im Issue nur world.js, world.css, views/plots.js (Codepfade relativ zu prototypes/lucky8-web/, docs/ ab Repo-Wurzel).

Erweitere die bestehende Straße im aktuellen Stil. Zeige Lucky8 als größtes Casino und gegenüber eine freie Fläche. Nutze den Bauvertrag mit Beispieldaten. Verwende die Verträge aus ARCHITECTURE.md. Bei fehlendem Gegenstück verwende isolierte Beispieldaten. Keine fremden Dateien ändern.

Abnahme: Weg, Kollision, Bauhinweis, sichtbares Gebäude und Eingang stimmen überein. Nach Tischbesuch stimmt die Position. Keine zweite Spielwelt. Gemeinsamer Integrationstest: Aus dem großen Casino zur leeren Fläche gehen, bauen, eintreten, Lucky 7 spielen und nach Neuladen zurückkehren.

Führe die relevanten Tests aus AGENTS.md aus und prüfe den betroffenen PC-Spielweg. Aktualisiere das Issue, eröffne einen PR gegen main mit Ergebnissen und Lücken und bitte Devin um Review. Kein eigenständiger Merge.
~~~

### M2 • Mehrere Betriebe

**Director vor Start** – Ladentypen, Rollen, Getränkeerlöse, Löhne und Freischaltungen.

**[M2D Betriebswirtschaft je Gebäude](https://github.com/maximislamov/Casinomania/issues/6)** · Devin · Start nach M1D

Trenne Personal, Stellplätze, Besucher, Getränkeumsatz und Tresor pro ID. Nutze einen gemeinsamen Schichttakt. Prüfe lange Folgen reproduzierbar. Gebäude A verändert beim Abholen weder B noch das Duellkonto. Einnahmen und Kosten sind nachvollziehbar. Neuladen erhält beide Teams.

**[M2O Gebäude und Personalansicht](https://github.com/maximislamov/Casinomania/issues/7)** · OpenCode · Start nach M1O

Verwende die Innenraumansicht für mehrere Betriebs-IDs. Zeige Personal, Getränkeverkauf und Büro nach freigegebenem Umfang. Zwei Standorte sind einzeln betretbar. Auswahl, Personal und Kasse folgen der richtigen ID. Der Rückweg führt zur jeweiligen Tür.

**Gemeinsame Abnahme** – In zwei Betrieben unterschiedliche Teams einsetzen und nach mehreren Schichten nur einen Tresor abholen.

**Prompt für OpenCode**

~~~text
Du bist OpenCode in maximislamov/Casinomania. Übernimm M2O – Gebäude und Personalansicht. Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Prüfe das zugehörige GitHub-Issue und die Freigabe des Game Directors. Ohne Freigabe oder bei offenen Regeln bitte stoppen und nachfragen.

Vorbedingungen: M1O. Director-Entscheidung: Ladentypen, Rollen, Getränkeerlöse, Löhne und Freischaltungen. Nutze nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m2o ab origin/main. Reserviere im Issue nur world.js, world.css, views/venues.js (Codepfade relativ zu prototypes/lucky8-web/, docs/ ab Repo-Wurzel).

Verwende die Innenraumansicht für mehrere Betriebs-IDs. Zeige Personal, Getränkeverkauf und Büro nach freigegebenem Umfang. Verwende die Verträge aus ARCHITECTURE.md. Bei fehlendem Gegenstück verwende isolierte Beispieldaten. Keine fremden Dateien ändern.

Abnahme: Zwei Standorte sind einzeln betretbar. Auswahl, Personal und Kasse folgen der richtigen ID. Der Rückweg führt zur jeweiligen Tür. Gemeinsamer Integrationstest: In zwei Betrieben unterschiedliche Teams einsetzen und nach mehreren Schichten nur einen Tresor abholen.

Führe die relevanten Tests aus AGENTS.md aus und prüfe den betroffenen PC-Spielweg. Aktualisiere das Issue, eröffne einen PR gegen main mit Ergebnissen und Lücken und bitte Devin um Review. Kein eigenständiger Merge.
~~~

### M3 • Tagesablauf und Schlaf

**Director vor Start** – Zeitregeln, Bettstandort und Schlafbedingung.

**[M3D Spieluhr und Nachtwechsel](https://github.com/maximislamov/Casinomania/issues/8)** · Devin · Start nach M0D

Entwickle advance und sleep isoliert mit Testuhr. Kopple den bestehenden Schichttakt erst beim integrierten Test an die Betriebe. Etwa 20 aktive Minuten je Tag gemäß Freigabe. Fokuswechsel und Laden verdoppeln keine Schicht. Ruhige Nacht überspringt genau einen Nachtabschnitt.

**[M3O Bett, Tagesanzeige und Morgen](https://github.com/maximislamov/Casinomania/issues/9)** · OpenCode · Start nach M0O

Erstelle eine eigenständige Ansicht für Bett, Zeitanzeige und Schlafinteraktion gegen Beispieldaten. Melde die benötigte Einbindung an den Eigentümer der Welt. Schlafen ist nur in erlaubter Phase möglich. Ruhige Nacht zeigt keine Überfallszene. Kamera und Eingabe kehren beim Aufwachen zurück.

**Gemeinsame Abnahme** – Mit beschleunigter Testuhr einen Tag durchlaufen, schlafen und ohne Überfall direkt am nächsten Morgen spielen.

**Prompt für OpenCode**

~~~text
Du bist OpenCode in maximislamov/Casinomania. Übernimm M3O – Bett, Tagesanzeige und Morgen. Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Prüfe das zugehörige GitHub-Issue und die Freigabe des Game Directors. Ohne Freigabe oder bei offenen Regeln bitte stoppen und nachfragen.

Vorbedingungen: M0O. Director-Entscheidung: Zeitregeln, Bettstandort und Schlafbedingung. Nutze nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m3o ab origin/main. Reserviere im Issue nur views/sleep.js, views/sleep.css (Codepfade relativ zu prototypes/lucky8-web/, docs/ ab Repo-Wurzel).

Erstelle eine eigenständige Ansicht für Bett, Zeitanzeige und Schlafinteraktion gegen Beispieldaten. Melde die benötigte Einbindung an den Eigentümer der Welt. Verwende die Verträge aus ARCHITECTURE.md. Bei fehlendem Gegenstück verwende isolierte Beispieldaten. Keine fremden Dateien ändern.

Abnahme: Schlafen ist nur in erlaubter Phase möglich. Ruhige Nacht zeigt keine Überfallszene. Kamera und Eingabe kehren beim Aufwachen zurück. Gemeinsamer Integrationstest: Mit beschleunigter Testuhr einen Tag durchlaufen, schlafen und ohne Überfall direkt am nächsten Morgen spielen.

Führe die relevanten Tests aus AGENTS.md aus und prüfe den betroffenen PC-Spielweg. Aktualisiere das Issue, eröffne einen PR gegen main mit Ergebnissen und Lücken und bitte Devin um Review. Kein eigenständiger Merge.
~~~

### M4 • Überfälle und Beobachterkamera

**Director vor Start** – Vorbereitung, abstrakte Schutzwerte, mögliche Verluste und Grenzen.

**[M4D Nachtmodell und Abrechnung](https://github.com/maximislamov/Casinomania/issues/10)** · Devin · Start nach M2D, M3D

Plane den nächsten Angriff nach fünf bis sieben Nächten. Verarbeite die freigegebenen Schutzoptionen je Betrieb. Speichere Ablauf und Bilanz vor der Wiedergabe. Testfolgen enthalten Abstände 5, 6 und 7. Gleicher Spielstand ergibt denselben Verlauf. Wiederholtes finishNight belastet keinen Tresor doppelt.

**[M4O Vorbereitung und Kamerafahrt](https://github.com/maximislamov/Casinomania/issues/11)** · OpenCode · Start nach M3O, M1O

Zeige die freigegebenen Vorbereitungen im Betrieb. Spiele die vorgegebenen beats vom Bett zur Gang und zu den betroffenen Gebäuden ab. Spieler beobachtet ohne direkte Steuerung. Die Kamera folgt den IDs. Bei Abschluss und erneutem Laden stimmen Morgenansicht und Eingabe.

**Gemeinsame Abnahme** – Ruhige und betroffene Nacht vergleichen, mitten in der Szene laden und genau eine Bilanz am Morgen prüfen.

**Prompt für OpenCode**

~~~text
Du bist OpenCode in maximislamov/Casinomania. Übernimm M4O – Vorbereitung und Kamerafahrt. Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Prüfe das zugehörige GitHub-Issue und die Freigabe des Game Directors. Ohne Freigabe oder bei offenen Regeln bitte stoppen und nachfragen.

Vorbedingungen: M3O M1O. Director-Entscheidung: Vorbereitung, abstrakte Schutzwerte, mögliche Verluste und Grenzen. Nutze nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m4o ab origin/main. Reserviere im Issue nur world.js, views/raid.js, views/raid.css (Codepfade relativ zu prototypes/lucky8-web/, docs/ ab Repo-Wurzel).

Zeige die freigegebenen Vorbereitungen im Betrieb. Spiele die vorgegebenen beats vom Bett zur Gang und zu den betroffenen Gebäuden ab. Verwende die Verträge aus ARCHITECTURE.md. Bei fehlendem Gegenstück verwende isolierte Beispieldaten. Keine fremden Dateien ändern.

Abnahme: Spieler beobachtet ohne direkte Steuerung. Die Kamera folgt den IDs. Bei Abschluss und erneutem Laden stimmen Morgenansicht und Eingabe. Gemeinsamer Integrationstest: Ruhige und betroffene Nacht vergleichen, mitten in der Szene laden und genau eine Bilanz am Morgen prüfen.

Führe die relevanten Tests aus AGENTS.md aus und prüfe den betroffenen PC-Spielweg. Aktualisiere das Issue, eröffne einen PR gegen main mit Ergebnissen und Lücken und bitte Devin um Review. Kein eigenständiger Merge.
~~~

### M5 • Startcasino übernehmen

**Director vor Start** – Kaufpreis, Voraussetzungen, Weltumfang und Zielanzeige.

**[M5D Übernahme und Langzeitziele](https://github.com/maximislamov/Casinomania/issues/12)** · Devin · Start nach M2D

Bilde Kaufbedingungen, Eigentümerwechsel und beide Ziele aus dem gespeicherten Bestand ab. Unzulässiger und wiederholter Kauf bleiben ohne Belastung. Tische bleiben zugänglich. Nach beiden Zielen laufen weitere Tage.

**[M5O Kaufansicht und sichtbarer Besitz](https://github.com/maximislamov/Casinomania/issues/13)** · OpenCode · Start nach M1O

Nutze die bestehende Lucky8-Halle. Zeige Kaufbedingungen, Eigentum und belegte Flächen aus readWorld. Gesperrter und erfolgreicher Kauf sind unterscheidbar. Lucky8 bleibt das größte Haus. Weiteres Spielen bleibt möglich.

**Gemeinsame Abnahme** – Lucky8 kaufen, alle freigegebenen Flächen belegen und danach weiter spielen, speichern und laden.

**Prompt für OpenCode**

~~~text
Du bist OpenCode in maximislamov/Casinomania. Übernimm M5O – Kaufansicht und sichtbarer Besitz. Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Prüfe das zugehörige GitHub-Issue und die Freigabe des Game Directors. Ohne Freigabe oder bei offenen Regeln bitte stoppen und nachfragen.

Vorbedingungen: M1O. Director-Entscheidung: Kaufpreis, Voraussetzungen, Weltumfang und Zielanzeige. Nutze nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m5o ab origin/main. Reserviere im Issue nur views/flagship.js, views/flagship.css (Codepfade relativ zu prototypes/lucky8-web/, docs/ ab Repo-Wurzel).

Nutze die bestehende Lucky8-Halle. Zeige Kaufbedingungen, Eigentum und belegte Flächen aus readWorld. Verwende die Verträge aus ARCHITECTURE.md. Bei fehlendem Gegenstück verwende isolierte Beispieldaten. Keine fremden Dateien ändern.

Abnahme: Gesperrter und erfolgreicher Kauf sind unterscheidbar. Lucky8 bleibt das größte Haus. Weiteres Spielen bleibt möglich. Gemeinsamer Integrationstest: Lucky8 kaufen, alle freigegebenen Flächen belegen und danach weiter spielen, speichern und laden.

Führe die relevanten Tests aus AGENTS.md aus und prüfe den betroffenen PC-Spielweg. Aktualisiere das Issue, eröffne einen PR gegen main mit Ergebnissen und Lücken und bitte Devin um Review. Kein eigenständiger Merge.
~~~

### M6 • PC-Abnahme

**Director vor Start** – Zielhardware und vereinbarte Auslieferungsform.

**[M6D Integration und Offline-Build](https://github.com/maximislamov/Casinomania/issues/14)** · Devin · Start nach M0D, M0O, M1D, M1O, M2D, M2O, M3D, M3O, M4D, M4O, M5D, M5O

Prüfe Build, Migration, Mehrfachbuchungen und lange Spielverläufe über mehrere Nächte bis nach der Übernahme. Reproduzierbare Testdaten und Ergebnisse liegen vor. Der PC-Einzelspieler startet offline. Kritische Fehler haben eigene Issues und erfolgreiche Nachtests.

**[M6O PC-Spieltest und Darstellung](https://github.com/maximislamov/Casinomania/issues/15)** · OpenCode · Start nach M0D, M0O, M1D, M1O, M2D, M2O, M3D, M3O, M4D, M4O, M5D, M5O

Prüfe den kompletten Laufweg, wiederholte Raumwechsel, Kamerafahrt und Bedienung auf vereinbarter PC-Hardware. Vergleiche mit M0. Build-ID, Hardware, Bildzeiten, Eingabe, Fehler und Nachtests dokumentiert. Fehlende Hardware ist ausdrücklich als ungeprüft markiert.

**Gemeinsame Abnahme** – Frischen und migrierten Spielstand vom Start bis nach der Übernahme prüfen. Alle kritischen Fehler vor Freigabe schließen.

**Prompt für OpenCode**

~~~text
Du bist OpenCode in maximislamov/Casinomania. Übernimm M6O – PC-Spieltest und Darstellung. Lies AGENTS.md, GAME_DESIGN.md, ARCHITECTURE.md, TASKS.md und docs/game-handoff.md. Prüfe das zugehörige GitHub-Issue und die Freigabe des Game Directors. Ohne Freigabe oder bei offenen Regeln bitte stoppen und nachfragen.

Vorbedingungen: M0D M0O M1D M1O M2D M2O M3D M3O M4D M4O M5D M5O. Director-Entscheidung: Zielhardware und vereinbarte Auslieferungsform. Nutze nach git fetch origin einen eigenen Worktree mit Branch opencode/lucky8-m6o ab origin/main. Reserviere im Issue nur tests/ui/release/, docs/qa/pc-release.md (Codepfade relativ zu prototypes/lucky8-web/, docs/ ab Repo-Wurzel).

Prüfe den kompletten Laufweg, wiederholte Raumwechsel, Kamerafahrt und Bedienung auf vereinbarter PC-Hardware. Vergleiche mit M0. Verwende die Verträge aus ARCHITECTURE.md. Bei fehlendem Gegenstück verwende isolierte Beispieldaten. Keine fremden Dateien ändern.

Abnahme: Build-ID, Hardware, Bildzeiten, Eingabe, Fehler und Nachtests dokumentiert. Fehlende Hardware ist ausdrücklich als ungeprüft markiert. Gemeinsamer Integrationstest: Frischen und migrierten Spielstand vom Start bis nach der Übernahme prüfen. Alle kritischen Fehler vor Freigabe schließen.

Führe die relevanten Tests aus AGENTS.md aus und prüfe den betroffenen PC-Spielweg. Aktualisiere das Issue, eröffne einen PR gegen main mit Ergebnissen und Lücken und bitte Devin um Review. Kein eigenständiger Merge.
~~~

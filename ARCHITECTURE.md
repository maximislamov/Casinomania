# Technischer Vorschlag zur Freigabe

## Engine und PC-Ziel

Three.js als vorhandene 3D-Laufzeit mit JavaScript, HTML und CSS weiterverwenden. Der vorhandene Browser-Host verbindet Figur, Kamera, Eingaben, Minispiele, Speicherung und Offline-Build bereits. Ein Port nach Godot oder Unity würde insbesondere die DOM-Minispiele, Eingabe und Speicherung neu benötigen. Für die kleine Welt reicht zunächst eine zusammenhängende Straße mit separat geladenen Innenräumen. Bei wachsender Bebauung messen wir Bildzeiten und Ressourcen beim Raumwechsel. Eine Desktop-Hülle wie Electron ist eine Option nach Klärung der Auslieferung. Für eine installierte Version müssen Speicherort, Übernahme der Browserdaten und Offline-Start separat geprüft werden.

## Geplante Verträge v2

Die nachfolgenden Namen sind Entwürfe. M0 liefert gemeinsam nutzbare Beispiele. Alle neuen Module liegen unter prototypes/lucky8-web/. Devin bindet sie über lokale Skripte in index.html ein, damit build.py sie auch offline einbettet. Bestehende Minispiele verwenden weiterhin die unten beschriebene API.

| Grenze | Eingabe und Ausgabe | Verbindliches Verhalten nach Freigabe |
| --- | --- | --- |
| Host → Ansicht | readWorld() → {revision, balance, plots, venues, clock, raid, goals} | Nur lesen. Plot {id, venueId}, Venue {id, plotId, kind, staff, vault, slots, protection}. Stabile IDs statt Arraypositionen. Freies Grundstück hat venueId null. |
| Ansicht → Host | dispatch({commandId, expectedRevision, type, payload}) → {ok, revision, events, error} | Host prüft Besitz, Phase, Geld und Revision. Bei Fehler bleiben Revision und Geld gleich. Wiederholung desselben Befehls darf keine zweite Buchung erzeugen. Nach Erfolg oder veralteter Revision neu lesen. |
| Bau und Personal | build(plotId, kind), hire(venueId, role), place(venueId, index, machine), collect(venueId) | Klammern benennen die Felder in payload. Preise kommen aus dem Modell. Bestehendes act(action) bleibt für alte Aufrufer über einen Adapter verfügbar. |
| Uhr und Schutz | advance(elapsedMs), sleep(), prepare(venueId, optionId), finishNight(nightId) | advance ist hostintern. Ein Zeitgeber für alle Betriebe. Tageszustand, Nachtindex und nächster Überfall sind gespeichert. UI-Timer buchen kein Geld. |
| Nacht → Kamera | raid = null oder {nightId, targetIds, beats, deltas, status} | beats enthält geordnete {kind, venueId} für die Szene. deltas enthält {venueId, vaultDelta} für die Bilanz. Modell erzeugt einmalig den Verlauf. Die Kamera liest ihn und meldet das Ende. |
| Übernahme | acquire(venueId), goals = {ownsLucky8, allPlotsBuilt} | Eigentumswechsel erhält die ID des Startcasinos und den Zugang zu seinen Spielen. Die Zielanzeige liest beide Werte unabhängig. |

**Beispiel Bau.** Bei freiem p1 sendet die Ansicht {commandId:'c1', expectedRevision:7, type:'build', payload:{plotId:'p1',kind:'casino'}}. Erfolg liefert {ok:true,revision:8,events:[{kind:'built',venueId:'v1'}],error:null}. Ein neuer Bau auf dem belegten Platz liefert {ok:false,revision:8,events:[],error:'PLOT_OCCUPIED'}. Weitere Fehlerbeispiele sind STALE_REVISION und INSUFFICIENT_FUNDS. Beträge sind ganzzahlige Hundertstel, Zeiten Millisekunden. Beim Wechsel ins Minispiel bleibt die Herkunft aus Ort, Betriebs-ID und Position erhalten.

## Übergabe zwischen den beiden Agenten

**M0D liefert die Referenzdaten.** Unter tests/contracts/ stehen versionierte Beispielsnapshots mit schemaVersion 2 für Gast, Altbesitzer, zwei Betriebe, ruhige Nacht, Überfall und Übernahme. Jedes Beispiel enthält Ausgangszustand, Befehl, erwartete Antwort und Folgezustand. OpenCode liest dieselben Beispiele. Bis zur Bereitstellung dienen die folgenden Formen als lokale Testdaten. Testdaten bleiben außerhalb des ausgelieferten Builds.

| Bereich | Genaue Daten für die Ansicht |
| --- | --- |
| M1 | plots und venues sind Listen. IDs sind Strings. Die ID des gewählten Grundstücks bleibt beim Kauf erhalten. built liefert die neue Betriebs-ID. |
| M2 | staff ist eine Liste aus {role, count}. slots enthält Maschinen-IDs oder null. lastShift enthält je Betrieb {venueId, served, net}, mit Stellplatzindizes in served. |
| M3 | clock = {day, phase, elapsedMs, canSleep}. phase ist day, bedtime oder raid. Die Ansicht sendet sleep mit leerem payload. Bei ruhiger Nacht folgt direkt day, sonst raid. |
| M4 | protection enthält die ausgewählten optionIds. raid.beats ist die Abspielreihenfolge. finishNight verwendet {nightId}. Ist der Ablauf bereits verbucht, bleibt der Zustand unverändert. |
| M5 | offers enthält {type, targetId, price, enabled, reason} für Bau und Übernahme. Preise und Sperrgründe stammen aus dem Host. Ziele leiten sich aus dem gespeicherten Besitz ab. |
| M6 | Prüfprotokolle nennen Commit, SHA-256 des Builds, Testfall, Ausgangsstand, Eingaben, Soll, Ist und offene Fehler. |

Die Ansicht erhält readWorld und dispatch als Optionen beim Mounten. M3O und M5O stellen jeweils window.Lucky8Views.sleep bzw. window.Lucky8Views.flagship mit mount(root, options) bereit. Rückgabe ist {refresh, dispose}. Devin verdrahtet diese nur bei vorhandener Registrierung. OpenCode übergibt den relativen Skript- und CSS-Pfad im Issue. Ein einzeln integrierter Anbieter muss den bisherigen Spielweg weiterhin unterstützen.

## Daten und Integration

- Devin verantwortet den Host und domain/. Ein Befehl erzeugt einen neuen Zustand. Erst nach erfolgreicher Speicherung wird der Zustand veröffentlicht. Bei Schreibfehler bleibt der alte Stand nutzbar. Eingespeiste Uhr und Zufallsquelle erlauben reproduzierbare Tests.
- Migration als eigener Schritt. lucky8.v1 lesen, Eigentum von Objekt 08 genau einer Fläche zuordnen, Guthaben, Duellkonten, Automaten, Personal, Tresor, Besuche und Verlauf erhalten. Validierten Stand unter lucky8.v2 speichern und v1 als Rückfall erhalten. Ein vorhandener gültiger v2-Stand hat Vorrang. Beschädigte Daten und doppelte Imports testen.
- Die bestehende Schicht alle 3,5 Sekunden und die Tagesuhr brauchen eine gemeinsame Zeitbasis. Nacht und Tag dürfen keine überlappenden Buchungen auslösen. Für ruhige Nächte direkt zum Morgen wechseln. Überfälle und Ergebnis vor Wiedergabe speichern. Bei Laden denselben Ablauf fortsetzen. finishNight verbucht die Folgen zusammen mit der abgeschlossenen Nacht-ID genau einmal.
- OpenCode verantwortet Darstellung und Eingabe. world.js bleibt Einstiegspunkt. Getrennte Ansichten unter views/ nutzen die Beispieldaten aus tests/contracts/ und später denselben Host. Darstellung kennt weder Preise noch Wahrscheinlichkeiten. Der Host kennt keine Three.js-Objekte.
- Bei inkompatiblen Änderungen liefert Devin zunächst einen kompatiblen Adapter mit Beispielen. Nach Verbrauchertest und Migration wird die alte Signatur separat entfernt. Offene Parameter aus dem [Spielentwurf](GAME_DESIGN.md) bleiben ungesetzt.

---

# Lucky8 browser architecture

All paths below are relative to [the web prototype](prototypes/lucky8-web/). The [game design](GAME_DESIGN.md) describes player-facing behavior. [Agent responsibilities](AGENTS.md) define who changes each boundary.

## Runtime and ownership

| Component | Responsibility | Default maintainer |
| --- | --- | --- |
| `index.html`, `main.js` | Page lifecycle, catalog, wallet selection, round settlement, saves and shift timer | Devin |
| `tycoon.js`, `tests/tycoon.test.cjs` | Ownership, progression, prices, visitor simulation and model tests | Devin |
| `world.js`, `world.css` | Three.js scenes, navigation, interactions, panels and text fallback | OpenCode |
| `games/` | Minigame views and local round logic, including PeerJS duel transport | OpenCode for assigned modules |
| `style.css`, `assets/` | Shared presentation and local art | OpenCode |
| `build.py`, `vendor/`, `peerjs.min.js` | Packaging and bundled dependencies | Devin |

The host owns persistent state. Views request changes through callbacks. Treat objects returned by reads as read-only. Keep display formatting at the view boundary.

## World to host

`main.js` calls `window.Lucky8World.mount(root, options)` with `games` (id, name, type), `tycoon`, `read`, `act`, `play` and `format`.

- `read()` returns `{ balance, tycoon }`. `format(amount)` accepts hundredths of a chip. `play(id)` delegates navigation to the host.
- `act(action)` returns `null` on success or an error string on rejection. Supported actions are `{ type: 'buy' }`, `{ type: 'place', index, machine }`, `{ type: 'hire' }` and `{ type: 'collect' }`. Pad indices start at zero. Machine IDs are `slots`, `dice` and `plinko`.
- Example for an owner with an empty second pad and enough funds: `act({ type: 'place', index: 1, machine: 'dice' })`. After success, read the new state. A repeated request must leave the balance unchanged and surface the occupied-pad error.
- The returned view supports `refresh(round)` for shifts, `refresh()` for other updates and `dispose()` when leaving. Release input handlers and rendering resources on teardown.

## Economy and persistence

`window.Lucky8Tycoon.normalize(raw)` restores `{ owned, slots, staff, guests, vault, lastNet }` and sanitizes incomplete saves. `tier(state)` derives rank and capacity from visits. `transact(state, balance, action)` returns `{ state, balance, error }`. The host commits both values together on success and preserves both on failure.

The host skips shifts while hidden or before purchase. `shift(state, rng)` returns `{ state, served, net }`. The host saves the new state and passes the round to the view. Visitor economics live in `MACHINES`. Player odds live in the individual games.

`main.js` stores progress in `localStorage` under `lucky8.v1`. Wallets, vault and net amounts use integer hundredths. Keep existing saves readable. Any schema proposal must include old-save handling and a reload check.

## Minigame to host

1. Register a game by catalog ID in `window.games`. The host calls `game.mount(board, api)` and retains its optional cleanup function.
2. Use `api.bet()` for the selected stake in chips. `api.start(localDuel)` reserves the wager and returns its value in chips. Stop if it returns zero. Pass `true` for a same-device duel.
3. Settle once with `api.finish(multiplier, message)`. The host rounds the gross payout to hundredths, updates history and unlocks controls. `api.refund()` returns the reserved wager. On abandonment the host refunds multiplayer rounds and settles solo rounds at zero.
4. Use `api.room` for an invitation and `api.guestChips()` for the local guest balance. Release timers, listeners and live connections in cleanup. Route wallet changes through the host.

## Packaging and changes

`build.py` embeds scripts, styles and local resources in `dist/Lucky8-3D.html`. Edit source files and keep offline paths free of network dependencies. Coordinate new catalog IDs, asset inclusion and script order with Devin before integrating a new view. Follow the [parallel work protocol](AGENTS.md) for contract changes.

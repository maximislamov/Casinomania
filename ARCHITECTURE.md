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

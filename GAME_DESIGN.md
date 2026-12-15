# Casinomania | Lucky8 3D

This document describes the playable [browser prototype](prototypes/lucky8-web/). The [handoff](docs/game-handoff.md) records the verification history. Future design decisions belong in the [development plan](TASKS.md) until the user approves them.

## From guest to owner

1. Start on Mitternachtsmeile with 10,000 fictional chips. Enter the public Lucky8 hall and play to reach 15,000 chips. A guest with fewer than one chip can restart with the opening bankroll.
2. Buy the one-time license at Objekt 08. Buying at exactly 15,000 leaves zero spendable chips and opens Club 08 with a Lucky 7 machine already installed.
3. Play installed machines, build on empty pads and hire up to three employees in the office. Collect a positive vault balance to fund further purchases.
4. Visitor counts unlock more space. Rank depends on visits, independently of profit.

| Rank | Visits required | Available pads | Machines available to build |
| --- | ---: | ---: | --- |
| Betreiber | 0 | 3 | Lucky 7, Dice |
| Direktor | 20 | 5 | Lucky 7, Dice, Plinko |
| CEO | 60 | 8 | Lucky 7, Dice, Plinko |

Additional Lucky 7, Dice and Plinko machines cost 2,200, 3,300 and 5,400 chips respectively. The three hires cost 1,300, 2,000 and 2,700 chips in order.

## Three separate flows of chips

- **Player bankroll.** Lucky 7, Roulette, Blackjack, Crash, Plinko, Mines, Dice and Hi-Lo use the bankroll that funds the license, machines and staff.
- **Duels.** Coin Clash, Dice Duel, 21 Blitz and Gold Rush use separate duel funds. Local play also tracks the second player's chips. Duel winnings cannot finance Club 08. Online matches use PeerJS.
- **House vault.** Every 3.5 seconds a visible game tab simulates up to one visitor plus one per employee, capped by installed machines. Visitors rotate across machines. The house can gain or lose chips. A collection transfers the entire positive vault once. Losses carry forward.

All chips are fictional. Preserve existing odds, payouts and rules unless the user explicitly changes them. Visitor simulation and player rounds have separate implementations. See [architecture](ARCHITECTURE.md).

## Interaction and continuity

Move with WASD, arrow keys or touch controls. Use E or the touch action to interact. Text navigation covers unavailable WebGL. Minigames open in their own views and returning restores the player's position. Progress persists in browser storage. A hosted preview and the downloaded offline file have separate saves. Solo and same-device play work offline.

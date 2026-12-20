# Casino Mania

Casino Mania is a standalone Windows PC game. You start on the 3D street
with 10,000 fictional chips and can play Lucky 7, Dice, Plinko, and Roulette
in the public Lucky8 hall before owning a casino; Roulette is a public table
only and cannot be installed in Club 08. Coin Clash is a public offline duel
against the computer; it uses separate duel chips that cannot fund a casino.
Once you have 15,000 chips,
build Club 08 across the street; it starts with a Lucky 7 machine and the
remaining pads can be fitted with Dice, or with Plinko from Director
rank onward. Leaving the game board takes you back to the same spot.
The city view and game rules are reused from the Lucky8 browser prototype
at build time; the app does not
load the prototype or its saves. Every round is saved before its animation,
so restarting does not charge it twice. NPC shifts run in the visible app at
the browser prototype's cadence; each casino has its own vault, and Club 08
profits are collected at its office. There is no night cycle, raid system,
second business, or installer yet. If the active save cannot be read, the
city warns at startup, disables construction and betting, and does not
overwrite the existing save.

Before owning a business, a player with less than one chip can restore the
original 10,000-chip bankroll from any game station.

From `apps/phantos` on Windows with Node.js and npm:

```powershell
npm ci
npm start
npm run package:win
```

The portable build starts from `dist/CasinoMania-win32-x64/CasinoMania.exe`;
keep the whole packaged folder. The current build is unsigned, has no
installer, and opens its own native window without a browser or web server.
The build needs Internet to fetch dependencies; running the packaged game
does not.

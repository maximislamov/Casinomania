# Casino Mania

Casino Mania is a standalone Windows PC game. You start on the 3D street
with 10,000 fictional chips and can play Lucky 7 in the public Lucky8 hall
before owning a casino. Once you have 15,000 chips, build Club 08 across
the street and play at your own Lucky 7 station. Leaving the game board
takes you back to the same spot. The city view and game rules are
reused from the Lucky8 browser prototype at build time; the app does not
load the prototype or its saves. Every round is saved before its animation,
so restarting does not charge it twice. Known scope: no live NPC shifts, no
night cycle, no raids, no second business, and no installer yet. If the
active save cannot be read, the city warns at startup, disables
construction and betting, and does not overwrite the existing save.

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

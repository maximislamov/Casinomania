# Casino Mania

Casino Mania is a standalone Windows PC game: walk the 3D street, build
Club 08 for 15,000 fictional chips, enter your casino and play Lucky 7 at
a station, then return to the same spot. The city view and game rules are
reused from the Lucky8 browser prototype at build time; the app does not
load the prototype or its saves. Every round is saved before its animation,
so restarting does not charge it twice. Known scope: no live NPC shifts, no
night cycle, no raids, no second business, and no installer yet.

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

# Casino Mania

Casino Mania is a standalone Windows PC game. You start on the 3D street
with 10,000 fictional chips and can play Lucky 7, Dice, Plinko, and Roulette
in the public Lucky8 hall before owning a casino; Roulette is a public table
only and cannot be installed in Club 08. Coin Clash, Dice Duel, Gold Rush, and
21 Blitz are public offline duels against the computer. They use separate
duel chips that cannot fund a casino.
Once you have 15,000 chips,
build Club 08 across the street; it starts with a Lucky 7 machine and the
remaining pads can be fitted with Dice, or with Plinko from Director
rank onward. Leaving the game board takes you back to the same spot.
The city view and game rules are reused from the Lucky8 browser prototype
at build time; the app does not
load the prototype or its saves. Every round is saved before its animation,
so restarting does not charge it twice. NPC shifts run in the visible app at
the browser prototype's cadence; each casino has its own vault, and Club 08
profits are collected at its office. A day lasts 15 active minutes; at night you
sleep in one of two street corners and wake up the next morning. Time stands
still while the window is minimized. Club 08's office offers a one-time bed purchase for 5,000 fictional chips.
Once bought, you can sleep there at night instead. On Grundstueck 09 west of
Club 08's plot, Bar 09 costs 30,000 chips once: guests order drinks at the
counter, choosing costs nothing and a correct order pays 50 chips into the bar
vault; the till collects it or hires a barkeeper for 5,000 chips who keeps
serving while you are away. There is no raid system or installer yet. If the active save cannot be read, the
city warns at startup, disables construction and betting, and does not
overwrite the existing save.

The running city fills the whole window; only the time, the chips and the
prompt for a target in reach are shown on top. The controls are explained at
every start and again with H.

Before owning a business, a player with less than one chip can restore the
original 10,000-chip bankroll from any game station.

## Build and run on Windows

The tested Windows source is in [draft PR #48](https://github.com/maximislamov/Casinomania/pull/48),
not yet in `main`. Check out that PR before building (from a clone with
GitHub CLI: `gh pr checkout 48`). With Node.js 22.12 or later and npm installed,
run these commands from the repository root in PowerShell:

```powershell
Set-Location apps/phantos
npm.cmd ci
npm.cmd run package:win
```

The build creates `dist/CasinoMania-win32-x64/` under `apps/phantos`. Keep
that folder together; the EXE needs the resources next to it. The unsigned
package is portable, not an installer. A first build needs Internet access
for dependencies. The packaged game needs no Internet, browser or web server.

From `apps/phantos`, start the package with a separate profile so it does not
load or overwrite your regular game save:

```powershell
$exe = (Resolve-Path 'dist/CasinoMania-win32-x64/CasinoMania.exe').Path
$profile = Join-Path $env:LOCALAPPDATA 'CasinoMania-QA\FromSource'
$env:ELECTRON_RUN_AS_NODE = $null
Start-Process -FilePath $exe -ArgumentList ('--user-data-dir="{0}"' -f $profile)
```

Use the same test profile path to keep test progress between launches. This
profile is separate from both the app's default profile and the browser save.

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
profits are collected at its office. There is no night cycle, raid system,
second business, or installer yet. If the active save cannot be read, the
city warns at startup, disables construction and betting, and does not
overwrite the existing save.

Before owning a business, a player with less than one chip can restore the
original 10,000-chip bankroll from any game station.

## Build and run on Windows

The tested Windows playtest is in [draft PR #81](https://github.com/maximislamov/Casinomania/pull/81),
not yet in `main`. To build that exact source, run the following from the
repository root in PowerShell with Node.js 22.12 or later and npm installed:

```powershell
git fetch origin refs/pull/81/head
git switch --detach 02a2d99287ce8e71015b1b4fa38747973f5f5a28
```

From the checkout of that commit, build the portable package:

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

## Quick keyboard playtest

In the 3D view, walk to the Lucky8 entrance with `W` or the arrow keys and
press `E` when the enter prompt appears. Walk to Dice and press `E` to open
it. The return button has focus and exposes the station name as its
accessible description. Press `Enter` to return to the same spot, then
use the movement keys without clicking the scene.

If the app starts in text navigation, use `Tab` and `Enter` to open Lucky8
and pick a station. On return, focus goes back to that station's button.
Holding `Enter` opens or leaves a station only once. Release it before
pressing it again to go the other way.
Neither check requires placing a bet.

To try the new card duel, open 21 Blitz in Lucky8. Choose a stake and
activate **Karten geben** to see both starting hands. Before choosing
**Halten** or **Ziehen**, activate **Zurück zur Stadt** to leave without
charging the stake. Duel chips are separate from the chips used to build
Club 08.

Once a 21 Blitz round is saved, **Letzte Runde** shows the final cards and
totals instead of the starting hands. If saving fails, the starting hands
stay visible so you can retry.

Both **Halten** and **Ziehen** expose the current starting hands as their
accessible description. This was verified in Chromium's accessibility tree,
not with spoken screen-reader output.

At the four offline duels, holding `Enter` on a game button does not start
extra rounds. Press and release `Enter` separately for each action. In 21
Blitz, dealing still costs nothing until you choose **Halten** or **Ziehen**.

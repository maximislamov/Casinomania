# Casinomania project instructions

- Read [the game handoff](docs/game-handoff.md) for the current behavior,
  architecture, and known verification gaps.
- `prototypes/lucky8-web` is the playable reference. Keep it separate from any
  future engine-specific implementation. The repository does not have a Godot
  game yet; do not treat the Godot ignore rules as an engine decision.
- Use fictional chips only. Preserve the existing minigame rules, chances,
  payouts and duel wallet isolation unless a task explicitly changes them.
- Change the browser source, not generated `dist/` files. Keep the single-file
  offline build working; only the existing online duels need connectivity.
- For gameplay changes verify the relevant path in a browser. These commands
  run from the repository root and need no package install:

  ```sh
  python3 prototypes/lucky8-web/build.py
  node --test prototypes/lucky8-web/tests/tycoon.test.cjs
  ```

- GitHub `origin/main` is the shared accepted baseline. Before starting a new
  task, run `git fetch origin` and branch from `origin/main`, not from an old task
  branch. Use separate checkouts or worktrees if both agents work locally.
- The user assigns tasks. Push each task on its own branch and open a pull
  request against `main`. Record which checks ran and what remains. Do not merge
  or push directly to `main` unless the user asks. Once a change is merged, fetch
  again before starting the next task. Uncommitted work is not shared.

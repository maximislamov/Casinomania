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

- If Devin and OpenCode are active at the same time, use separate branches for
  unrelated changes and avoid editing the same files concurrently. Share work
  via GitHub commits and pull requests; record which checks ran and what remains.

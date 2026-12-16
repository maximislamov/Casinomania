# Zusammenarbeit für die Ausbauplanung

Der Nutzer ist Game Director und entscheidet über Spielregeln, Gestaltung und Freigabe. Der [Plan](TASKS.md) ist bis zu seiner Zustimmung gesperrt. Vor jedem größeren Feature den konkreten Abschnitt besprechen und offene Entscheidungen klären. Kein Agent interpretiert ein offenes Issue als Auftrag zur Umsetzung.

- GitHub Issues sind die Statusquelle. Jedes Paket trägt genau einen Agentennamen im Titel und im Text. Der jeweilige Agent dokumentiert Statuswechsel im Issue mit Branch, Blocker, PR und Prüfergebnis. Reihenfolge: Geplant → Bereit → In Arbeit → Review → Integration → Geschlossen. Bei Blockade Grund und Freigabebedingung nennen. Erst nach Merge schließen.
- Vor Beginn GitHub abgleichen und den Schreibbereich im Issue reservieren. Nur die dort genannten Dateien ändern. Jeder Agent nutzt seinen eigenen Worktree und frischen Branch von origin/main. Für gemeinsam benötigte Dateien einen Änderungswunsch an den Eigentümer im Issue dokumentieren.
- Devin prüft OpenCode-PRs. OpenCode prüft Devin-PRs. Devin verantwortet den gemeinsamen Integrationstest. Nur nach erfolgreicher Prüfung, erfüllten Kriterien und grünen Tests per PR zusammenführen. Änderungen am geprüften Stand erfordern erneute Prüfung der betroffenen Pfade. Keine direkte Änderung an main.
- Die bisherigen Multiplayer- und Touchfunktionen sind Bestand. Die neue Zielversion ist PC-Einzelspieler. Über Sichtbarkeit und Auslieferung entscheidet der Director vor M0.

# Casinomania project instructions

## Assignment and decision rights

The user sets priorities and decides gameplay requirements. Before implementing a major feature, Devin presents the [development plan](TASKS.md), discusses it with the user and records the agreed scope. Both agents ask about missing requirements before implementing dependent behavior.

| Owner | Responsibilities | Review focus |
| --- | --- | --- |
| Devin, lead developer | Architecture, core systems, persistence, build, technical documentation, planning and code quality | Contracts, save compatibility, economy, tests and integration |
| OpenCode | Assigned world, UI, controls, art and minigame modules, plus their verification | User flows, rendering, input, cleanup and offline behavior |

Use the [architecture map](ARCHITECTURE.md) for file ownership and API shapes. Check the [game design](GAME_DESIGN.md) before changing behavior. Ownership identifies a reviewer and default editor. The user assigns actual work.

## Parallel work protocol

1. Check open PRs and assignments. Use a separate worktree and feature branch per agent and task, named `devin/<task>` or `opencode/<task>`. Publish the task ID, owner, paths and dependencies in a GitHub issue or draft PR before concurrent edits.
2. Keep one writer per file. Devin maintains shared planning documents. OpenCode posts progress and documentation changes for shared files in its PR. If a path overlaps, agree on one editor or sequence the changes. Preserve local edits and stop for substantive conflicts. Never reset, force-push or overwrite another agent's work.
3. For a shared interface change, Devin documents the caller, inputs, units, success and failure examples, compatibility and merge order. OpenCode can develop against those examples with a local test double. Land a compatible provider first, then verify the consumer against it. Keep the old contract until all callers migrate.
4. Request review from the other agent through the PR. Include the user decision, scope, actual check results, gaps and dependent PRs. Address review findings on your own branch. Recheck integration after dependencies land.

## Prototype constraints and checks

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

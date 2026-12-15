# Development plan

The user selects the next feature. No major feature is approved here. Start with the [current design](GAME_DESIGN.md), [interfaces](ARCHITECTURE.md) and [working agreement](AGENTS.md).

## Proposed verification work

These independent checks come from the [handoff](docs/game-handoff.md). Each is available for assignment. The IDs identify scope across branches and PRs.

| ID | Proposed owner | Scope and output | Completion evidence |
| --- | --- | --- | --- |
| QA-01 | Devin | Assess long-run visitor economics against the existing model. Keep any harness under `tests/` in the prototype. | Record RNG inputs, machine layout, staff, shifts, visits and vault results. Report observations and ask the user about balance targets. |
| QA-02 | OpenCode | Check a real PeerJS duel with two independent browser clients. Record results in `docs/qa/peer-duel.md`. | Record connection, round outcome, duel balances, unchanged personal bankrolls and disconnect behavior. Identify any untested steps. |
| QA-03 | OpenCode | Verify movement, interaction, entering a game and returning on a physical touch device. Record results in `docs/qa/touch.md`. | Include device, browser, viewport, observed position on return and reproducible issues. Mark unavailable hardware as untested. |

QA-01 can run alongside either OpenCode check. Each check uses the existing interfaces. File findings separately from proposed gameplay changes. Track active assignments in the linked GitHub issue or draft PR. Devin reconciles this index after accepted changes.

## Before a major feature

1. Devin asks the user for the desired player outcome and any missing rules. Identify unresolved decisions explicitly.
2. Present a plan with scope, alternatives where relevant, save compatibility, interface changes, affected paths, dependencies, acceptance examples and checks. Split the work into independently reviewable branches with one owner per path.
3. Discuss the plan with the user and record the agreed scope and acceptance criteria before implementation. If the plan changes materially, return to the user.
4. Agree on the contract first. Develop independent parts in parallel. Integrate through reviewed PRs and verify the combined behavior against the agreed examples.

## Task record for a GitHub issue or draft PR

- ID, owner, branch and base commit
- User decision and scope, including open questions
- Owned paths, dependencies and interface examples
- Acceptance criteria and verification steps
- Results, remaining gaps and related PR links

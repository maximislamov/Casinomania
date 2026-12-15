# M0 save contract

`m0-v1.json` contains reproducible legacy guest and Club 08 owner saves. `legacy`
is the value to serialize into `lucky8.v1`; `world` is the expected `readWorld()`
result after import into schema version 2. Balances, vaults, and net winnings
are integer hundredths of a chip. Legacy history stakes are whole chips.

The imported plot keeps `plot-08` whether or not it has an owner. The existing
business gets `club-08` only once. `legacy` staff retains the old headcount
without assigning roles that do not yet exist. Existing duel and guest balances
are preserved separately from the main balance and are not exposed to the
world view. Clock fields are initial display values, not a running clock; raid
and takeover behavior are not implemented by this contract.

The module currently runs in isolation: the live browser still uses v1 and
does not yet expose `readWorld()`. `loadOrMigrate()` reports `v2`, `migrated`,
`empty`, `blocked`, `unavailable`, or `write-failed`. On a failed write, `state`
is the read-only fallback projection for callers, not a committed v2 save.

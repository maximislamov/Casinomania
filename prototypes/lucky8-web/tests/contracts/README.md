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

The browser host supplies `readWorld()` alongside the old `read()` interface.
It keeps the old world view and its rules, but writes only v2. `loadOrMigrate()`
reports `v2`, `migrated`, `empty`, `blocked`, `unavailable`, or `write-failed`.
On a failed migration write, `state` is a fallback projection, not a committed
v2 save. Browser and offline-file saves are still separate storage areas.

## v2 view examples

`m0-v2-world.json` supplies four synthetic `readWorld()` cases to complement
the guest and owner imports: two businesses with an empty plot, the morning
after a quiet night, a saved raid scene, and Lucky8 owned with a plot still free.
Each `world` is both the input's world fields and the expected response; a read
does not change the state or revision. The tests add separate player data and
verify that saving a player preference does not drop another venue, replay a
night, apply a planned vault delta, or change the takeover goals.

Views resolve venues by ID, not by position in either list. The raid beats
retain their given order. Values and `example-*` IDs in these scenarios are
illustrative only: they set no timing, eligibility, prices, attack rules,
protection effects, or camera vocabulary. They are not executable examples of
`dispatch`, `sleep`, `finishNight`, or `acquire`; those transitions belong to
the corresponding milestones.

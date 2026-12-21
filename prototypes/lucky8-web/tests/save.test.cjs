'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')
const fixtures = require('./contracts/m0-v1.json')
const worldFixtures = require('./contracts/m0-v2-world.json')

const sandbox = vm.createContext({ window: {} })
for (const path of ['tycoon.js', 'domain/save.js']) {
  const filename = join(__dirname, '..', path)
  vm.runInContext(readFileSync(filename, 'utf8'), sandbox, { filename })
}
const { loadOrMigrate, readWorld, toRuntime, saveRuntime } = sandbox.window.Lucky8Save
const { transact } = sandbox.window.Lucky8Tycoon
const v1Key = 'lucky8.v1'
const v2Key = 'lucky8.v2'
const isGame = (id) => ['coin', 'dice', 'plinko', 'slots'].includes(id)
const json = (value) => JSON.parse(JSON.stringify(value))

function storage(legacy, v2 = null) {
  const values = new Map([[v1Key, JSON.stringify(legacy)], [v2Key, v2]])
  const writes = []
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      writes.push(key)
      values.set(key, value)
    },
    writes,
  }
}

test('runtime history skips structurally broken rows without changing the saved history', () => {
  const { legacy } = fixtures[0]
  const browserRound = legacy.history[0]
  const windowsRound = { id: 'slots', wager: 10000, payout: 250000, label: '3x7' }
  const raw = JSON.stringify({ ...loadOrMigrate(storage(legacy), isGame).state,
    history: [null, browserRound, { id: 4 }, windowsRound, 'broken'],
  })
  const disk = storage(legacy, raw)
  const loaded = loadOrMigrate(disk, isGame)
  assert.equal(loaded.status, 'v2')
  assert.deepEqual(json(toRuntime(loaded.state).history), [browserRound, windowsRound])
  assert.equal(disk.getItem(v2Key), raw)
  assert.deepEqual(disk.writes, [])
})

for (const { name, legacy, world } of fixtures) {
  test(`imports the ${name} once, preserving progress and the v1 backup`, () => {
    const disk = storage(legacy)
    const backup = disk.getItem(v1Key)
    const first = loadOrMigrate(disk, isGame)
    assert.equal(first.status, 'migrated')
    assert.equal(first.state.schemaVersion, 2)
    assert.deepEqual(json(readWorld(first.state)), world)
    for (const key of ['duelBalance', 'guestBalance', 'history', 'favorites', 'bet', 'sound', 'count', 'wins', 'best']) {
      assert.deepEqual(json(first.state[key]), legacy[key], key)
    }
    const second = loadOrMigrate(disk, isGame)
    assert.equal(second.status, 'v2')
    assert.deepEqual(json(second.state), json(first.state))
    assert.equal(disk.getItem(v1Key), backup)
    assert.deepEqual(disk.writes, [v2Key])
  })
}

test('a failed write leaves v1 intact and permits a retry', () => {
  const { legacy, world } = fixtures[1]
  const disk = storage(legacy)
  const backup = disk.getItem(v1Key)
  const result = loadOrMigrate({
    getItem: disk.getItem,
    setItem() { throw new Error('Quota exceeded') },
  }, isGame)
  assert.equal(result.status, 'write-failed')
  assert.deepEqual(json(readWorld(result.state)), world)
  assert.equal(disk.getItem(v1Key), backup)
  assert.equal(disk.getItem(v2Key), null)
  assert.equal(loadOrMigrate(disk, isGame).status, 'migrated')
})

test('corrupt legacy data blocks loading instead of starting a fresh game', () => {
  for (const raw of ['{', '{"balance":-1}']) {
    const disk = storage(undefined)
    disk.setItem(v1Key, raw)
    disk.writes.length = 0
    const result = loadOrMigrate(disk, isGame)
    assert.equal(result.status, 'blocked')
    assert.equal(result.state, null)
    assert.equal(disk.getItem(v1Key), raw)
    assert.equal(disk.getItem(v2Key), null)
    assert.deepEqual(disk.writes, [])
  }
})

test('no legacy or v2 save is an empty profile', () => {
  const disk = storage(undefined)
  const result = loadOrMigrate(disk, isGame)
  assert.equal(result.status, 'empty')
  assert.equal(result.state, null)
  assert.deepEqual(disk.writes, [])
})

test('existing v2 history survives a save by a build without that station', () => {
  const olderCatalog = (id) => id === 'slots'
  const known = { id: 'slots', wager: 10000, payout: 0, label: 'Lucky 7' }
  const newer = { id: 'coin', wager: 10000, payout: 20000, label: 'Coin Clash', extra: { mode: 'bot' } }
  const legacy = { balance: 1000000, history: [newer, known] }
  const disk = storage(legacy)
  const base = loadOrMigrate(disk, olderCatalog).state
  assert.deepEqual(json(base.history), [known])

  const existing = { ...base, history: [newer, known, null] }
  const existingDisk = storage(legacy, JSON.stringify(existing))
  const changed = saveRuntime(existingDisk, existing, existing.revision,
    { ...toRuntime(existing), sound: !existing.sound }, olderCatalog)
  assert.deepEqual(json(changed.history), [newer, known])
  assert.equal(changed.revision, existing.revision + 1)
  assert.deepEqual(json(loadOrMigrate(existingDisk, olderCatalog).state), json(changed))
  assert.deepEqual(existingDisk.writes, [v2Key])
  assert.equal(existingDisk.getItem(v1Key), JSON.stringify(legacy))
})

test('corrupt or newer v2 data is not overwritten with a legacy backup', () => {
  for (const previous of ['{', '{"schemaVersion":3}']) {
    const disk = storage(fixtures[1].legacy, previous)
    const result = loadOrMigrate(disk, isGame)
    assert.equal(result.status, 'blocked')
    assert.deepEqual(json(readWorld(result.state)), fixtures[1].world)
    assert.equal(disk.getItem(v2Key), previous)
    assert.deepEqual(disk.writes, [])
  }
})

test('a world view cannot modify the saved state', () => {
  const { state } = loadOrMigrate(storage(fixtures[1].legacy), isGame)
  const view = readWorld(state)
  view.plots[0].venueId = null
  view.venues[0].slots[0] = null
  view.venues[0].staff[0].count = 0
  assert.deepEqual(json(readWorld(state)), fixtures[1].world)
})

test('buying Club 08 after import updates v2 only and survives reload', () => {
  const disk = storage({ ...fixtures[0].legacy, balance: 1500000 })
  const backup = disk.getItem(v1Key)
  const { state } = loadOrMigrate(disk, isGame)
  state.plots[0].label = 'sentinel'
  const player = toRuntime(state)
  const bought = transact(player.tycoon, player.balance, { type: 'buy' })
  assert.equal(bought.error, null)
  const committed = saveRuntime(disk, state, state.revision,
    { ...player, balance: bought.balance, tycoon: bought.state }, isGame)
  const reloaded = loadOrMigrate(disk, isGame).state
  assert.equal(committed.revision, 1)
  assert.equal(reloaded.balance, 0)
  assert.equal(reloaded.plots[0].venueId, 'club-08')
  assert.equal(reloaded.plots[0].label, 'sentinel')
  assert.equal(toRuntime(reloaded).tycoon.slots[0], 'slots')
  assert.equal(reloaded.duelBalance, player.duelBalance)
  assert.equal(disk.getItem(v1Key), backup)
})

test('saving with a stale revision or a failed write leaves the last v2 intact', () => {
  const disk = storage(fixtures[1].legacy)
  const { state } = loadOrMigrate(disk, isGame)
  const player = toRuntime(state)
  const next = saveRuntime(disk, state, state.revision, { ...player, balance: 15000 }, isGame)
  const backup = disk.getItem(v2Key)
  assert.equal(saveRuntime(disk, state, state.revision, player, isGame), null)
  const broken = { getItem: disk.getItem, setItem() { throw new Error('Quota exceeded') } }
  assert.equal(saveRuntime(broken, next, next.revision, toRuntime(next), isGame), null)
  assert.equal(disk.getItem(v2Key), backup)
  assert.equal(loadOrMigrate(disk, isGame).state.balance, 15000)
})

const { world: twoVenues } = worldFixtures.cases.find(({ name }) => name === 'two-venues')
const moveClub08 = (world) => ({
  ...world,
  plots: [{ id: 'plot-08', venueId: 'venue-example-2' }, { id: 'plot-example-2', venueId: 'club-08' }],
  venues: world.venues.map((venue) => ({
    ...venue, plotId: venue.id === 'club-08' ? 'plot-example-2' : 'plot-08',
  })),
})

for (const hasClub08 of [false, true]) {
  test(`a player-only save preserves a different plot-08 occupant (Club 08 owned: ${hasClub08})`, () => {
    const legacy = fixtures[0].legacy
    const { tycoon, ...playerData } = legacy
    const world = moveClub08(twoVenues)
    if (!hasClub08) {
      world.plots[1].venueId = null
      world.venues = world.venues.filter(({ id }) => id !== 'club-08')
    }
    const disk = storage(legacy, JSON.stringify({ ...playerData, ...world, schemaVersion: 2 }))
    const { state } = loadOrMigrate(disk, isGame)
    const player = toRuntime(state)
    const changed = saveRuntime(disk, state, state.revision, { ...player, sound: !player.sound }, isGame)
    assert.ok(changed)
    const reloaded = loadOrMigrate(disk, isGame).state
    assert.deepEqual(json(readWorld(reloaded)), { ...world, revision: world.revision + 1 })
    assert.equal(reloaded.sound, !player.sound)
    assert.equal(reloaded.duelBalance, player.duelBalance)
    assert.deepEqual(disk.writes, [v2Key])
  })
}

test('a legacy purchase cannot replace an occupied plot', () => {
  const legacy = fixtures[0].legacy
  const { tycoon, ...playerData } = legacy
  const initial = JSON.stringify({ ...playerData, ...twoVenues, schemaVersion: 2,
    balance: 1500000, plots: [{ id: 'plot-08', venueId: 'venue-example-2' }],
    venues: [{ ...twoVenues.venues.find(({ id }) => id === 'venue-example-2'), plotId: 'plot-08' }],
  })
  const disk = storage(legacy, initial)
  const { state } = loadOrMigrate(disk, isGame)
  const player = toRuntime(state)
  const bought = transact(player.tycoon, player.balance, { type: 'buy' })
  assert.equal(bought.error, null)
  assert.equal(saveRuntime(disk, state, state.revision,
    { ...player, balance: bought.balance, tycoon: bought.state }, isGame), null)
  assert.equal(disk.getItem(v2Key), initial)
  assert.deepEqual(disk.writes, [])
})

for (const { name, world } of worldFixtures.cases) {
  test(`v2 ${name}: loads without reimport and preserves the world on a player-only save`, () => {
    const legacy = fixtures[0].legacy
    const { tycoon, ...playerData } = legacy
    const initial = { ...playerData, ...world, schemaVersion: worldFixtures.schemaVersion }
    const disk = storage(legacy, JSON.stringify(initial))
    const loaded = loadOrMigrate(disk, isGame)
    assert.equal(loaded.status, 'v2')
    assert.deepEqual(disk.writes, [])
    assert.deepEqual(json(readWorld(loaded.state)), world)

    const player = toRuntime(loaded.state)
    const changed = saveRuntime(disk, loaded.state, world.revision, { ...player, sound: !player.sound }, isGame)
    assert.ok(changed)
    const reloaded = loadOrMigrate(disk, isGame).state
    assert.equal(reloaded.sound, !player.sound)
    assert.equal(reloaded.duelBalance, legacy.duelBalance)
    assert.deepEqual(json(readWorld(reloaded)), { ...world, revision: world.revision + 1 })
    assert.equal(disk.getItem(v1Key), JSON.stringify(legacy))
    assert.deepEqual(disk.writes, [v2Key])
  })
}

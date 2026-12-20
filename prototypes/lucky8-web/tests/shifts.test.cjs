'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')
const [{ legacy }] = require('./contracts/m0-v1.json')
const { cases } = require('./contracts/m0-v2-world.json')

const sandbox = vm.createContext({ window: {} })
for (const path of ['tycoon.js', 'domain/save.js', 'domain/shifts.js']) {
  const filename = join(__dirname, '..', path)
  vm.runInContext(readFileSync(filename, 'utf8'), sandbox, { filename })
}
const { V2_KEY, loadOrMigrate, toRuntime, saveRuntime } = sandbox.window.Lucky8Save
const { step } = sandbox.window.Lucky8Shifts
const { world: fixture } = cases.find(({ name }) => name === 'two-venues')
const json = (value) => JSON.parse(JSON.stringify(value))
const isGame = (id) => ['dice', 'coin', 'slots'].includes(id)

function sequence(values) {
  let calls = 0
  return {
    rng: () => {
      assert.ok(calls < values.length, 'RNG drawn more times than scripted')
      return values[calls++]
    },
    calls: () => calls,
  }
}

function disk(changes = {}) {
  const { tycoon, ...player } = legacy
  let onDisk = JSON.stringify({ ...player, ...fixture, ...changes, schemaVersion: 2 })
  let failing = false
  const storage = {
    getItem: (key) => key === V2_KEY ? onDisk : null,
    setItem(key, value) {
      assert.equal(key, V2_KEY)
      if (failing) throw new Error('quota exceeded')
      onDisk = value
    },
  }
  return {
    storage,
    failWrites() { failing = true },
    restoreWrites() { failing = false },
    snapshot: () => JSON.parse(onDisk),
  }
}

const clubSlots = ['slots', 'dice', null, null, null, null, null, null]
const shiftedVenues = () => [fixture.venues[0], { ...fixture.venues[1], slots: [...clubSlots] }]

test('each casino shifts once per tick with its own guests, vault and pads', () => {
  const world = { ...fixture, venues: shiftedVenues() }
  const before = json(world)
  const scripted = sequence([0.9, 0.1, 0.9])
  const { world: next, rounds } = step(world, scripted.rng)
  assert.equal(scripted.calls(), 3)
  assert.notEqual(next, world)
  assert.deepEqual(json(rounds), [
    { venueId: 'venue-example-2', served: [0], net: 15000 },
    { venueId: 'club-08', served: [1, 0], net: -5900 },
  ])
  const [second, club] = next.venues
  assert.equal(second.guests, 1)
  assert.equal(second.vault, 34000)
  assert.equal(second.lastNet, 15000)
  assert.deepEqual(json(second.lastShift), { venueId: 'venue-example-2', served: [0], net: 15000 })
  assert.deepEqual(json(second.slots), ['dice', null, null])
  assert.deepEqual(json(second.staff), [])
  assert.equal(club.guests, 5)
  assert.equal(club.vault, -17900)
  assert.equal(club.lastNet, -5900)
  assert.deepEqual(json(club.lastShift), { venueId: 'club-08', served: [1, 0], net: -5900 })
  assert.deepEqual(json(club.slots), clubSlots)
  assert.deepEqual(json(club.staff), [{ role: 'legacy', count: 2 }])
  assert.equal(next.balance, world.balance)
  assert.deepEqual(json(world), before)
})

test('empty casinos and non-casino venues never draw random numbers or shift', () => {
  const emptyCasino = {
    id: 'venue-empty', plotId: 'plot-empty', kind: 'casino', staff: [],
    slots: [null, null, null], guests: 0, vault: 0, lastNet: 0, protection: [],
  }
  const shop = {
    id: 'shop-1', plotId: 'plot-shop', kind: 'shop', staff: [],
    slots: ['slots'], guests: 10, vault: 5000, lastNet: 0, protection: [],
  }
  const world = { ...fixture, venues: [emptyCasino, shop] }
  const { world: next, rounds } = step(world, () => { throw new Error('unexpected RNG draw') })
  assert.equal(next, world)
  assert.deepEqual(json(rounds), [])
  assert.equal(next.venues[0], emptyCasino)
  assert.equal(next.venues[1], shop)
})

test('a shift candidate persists both vaults and last shifts across a failed write', () => {
  const player = disk({ venues: shiftedVenues() })
  const loaded = loadOrMigrate(player.storage, isGame)
  assert.equal(loaded.status, 'v2')
  const world = loaded.state
  const original = player.snapshot()
  const scripted = sequence([0.9, 0.1, 0.9])
  const candidate = step(world, scripted.rng).world
  const runtime = toRuntime(candidate)

  player.failWrites()
  assert.equal(saveRuntime(player.storage, candidate, world.revision, runtime, isGame), null)
  assert.deepEqual(player.snapshot(), original)
  player.restoreWrites()
  const saved = saveRuntime(player.storage, candidate, world.revision, runtime, isGame)
  assert.ok(saved)
  assert.equal(saved.revision, 9)
  assert.equal(player.snapshot().revision, 9)

  const reloaded = loadOrMigrate(player.storage, isGame)
  assert.equal(reloaded.status, 'v2')
  const after = reloaded.state
  const second = after.venues.find(({ id }) => id === 'venue-example-2')
  const club = after.venues.find(({ id }) => id === 'club-08')
  assert.equal(second.vault, 34000)
  assert.equal(second.guests, 1)
  assert.deepEqual(json(second.lastShift), { venueId: 'venue-example-2', served: [0], net: 15000 })
  assert.equal(club.vault, -17900)
  assert.equal(club.guests, 5)
  assert.deepEqual(json(club.lastShift), { venueId: 'club-08', served: [1, 0], net: -5900 })
  const snap = player.snapshot()
  assert.equal(snap.balance, original.balance)
  assert.equal(snap.duelBalance, original.duelBalance)
  assert.equal(snap.guestBalance, original.guestBalance)
})

'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')
const [{ legacy }] = require('./contracts/m0-v1.json')
const { cases } = require('./contracts/m0-v2-world.json')

const sandbox = vm.createContext({ window: {} })
for (const path of ['tycoon.js', 'domain/save.js', 'domain/operations.js']) {
  const filename = join(__dirname, '..', path)
  vm.runInContext(readFileSync(filename, 'utf8'), sandbox, { filename })
}
const { V2_KEY, loadOrMigrate, toRuntime, saveRuntime, readWorld } = sandbox.window.Lucky8Save
const { collect } = sandbox.window.Lucky8Operations
const { world: fixture } = cases.find(({ name }) => name === 'two-venues')
const json = (value) => JSON.parse(JSON.stringify(value))
const isGame = (id) => ['dice', 'coin', 'slots'].includes(id)
const request = (venueId, expectedRevision = fixture.revision, commandId = 'collect-1') =>
  ({ type: 'collect', commandId, expectedRevision, payload: { venueId } })

function host(changes = {}) {
  const { tycoon, ...player } = legacy
  let onDisk = JSON.stringify({ ...player, ...fixture, ...changes, schemaVersion: 2 })
  let world
  let failing = false
  const storage = {
    getItem: (key) => key === V2_KEY ? onDisk : null,
    setItem(key, value) {
      assert.equal(key, V2_KEY)
      if (failing) throw new Error('quota exceeded')
      onDisk = value
    },
  }
  const reload = () => {
    const loaded = loadOrMigrate(storage, isGame)
    assert.equal(loaded.status, 'v2')
    world = loaded.state
  }
  reload()
  return {
    reload,
    stopWrites() { failing = true },
    startWrites() { failing = false },
    snapshot: () => JSON.parse(onDisk),
    view: () => json(readWorld(world)),
    dispatch(command) {
      return json(collect(world, command, (candidate) => {
        const saved = saveRuntime(storage, candidate, world.revision, toRuntime(candidate), isGame)
        if (!saved) return false
        world = saved
        return true
      }))
    },
  }
}

test('collects only the named venue and retains both teams, the other vault and duel funds', () => {
  const player = host()
  const original = player.snapshot()
  const command = request('venue-example-2')
  const result = player.dispatch(command)
  assert.deepEqual(result, {
    ok: true, revision: 9, events: [{ kind: 'collected', venueId: 'venue-example-2', amount: 19000 }], error: null,
  })
  player.reload()
  const after = player.snapshot()
  assert.equal(after.balance, original.balance + 19000)
  assert.equal(after.duelBalance, original.duelBalance)
  assert.equal(after.guestBalance, original.guestBalance)
  assert.deepEqual(after.venues, [
    { ...original.venues[0], vault: 0 },
    original.venues[1],
  ])
  assert.equal(Object.hasOwn(player.view(), 'collectReceipts'), false)
  assert.deepEqual(player.dispatch(command), result)
  assert.equal(player.dispatch(request('club-08', 9)).error, 'COMMAND_ID_REUSED')
  assert.deepEqual(player.snapshot(), after)
})

test('legacy Club 08 collection persists in the v2 venue instead of only in the old view', () => {
  const venue = fixture.venues.find(({ id }) => id === 'club-08')
  const player = host({ venues: [fixture.venues[0], { ...venue, vault: 31000 }] })
  const original = player.snapshot()
  assert.equal(player.dispatch(request('club-08')).ok, true)
  player.reload()
  const after = player.snapshot()
  assert.equal(after.balance, fixture.balance + 31000)
  assert.equal(after.venues[1].vault, 0)
  assert.deepEqual(after.venues[0], original.venues[0])
})

test('failed writes, negative vaults, stale requests and unknown IDs do not change the save', () => {
  const player = host()
  const original = player.snapshot()
  assert.equal(player.dispatch(request('unknown')).error, 'INVALID_VENUE')
  assert.equal(player.dispatch(request('club-08')).error, 'EMPTY_VAULT')
  assert.equal(player.dispatch(request('venue-example-2', 7)).error, 'STALE_REVISION')
  player.stopWrites()
  assert.equal(player.dispatch(request('venue-example-2')).error, 'SAVE_FAILED')
  assert.deepEqual(player.snapshot(), original)
  assert.deepEqual(player.view(), fixture)
  player.startWrites()
  assert.equal(player.dispatch(request('venue-example-2')).ok, true)
})

test('a collection that would overflow the wallet leaves both funds untouched', () => {
  const player = host({ balance: Number.MAX_SAFE_INTEGER })
  const original = player.snapshot()
  assert.equal(player.dispatch(request('venue-example-2')).error, 'BALANCE_LIMIT')
  assert.deepEqual(player.snapshot(), original)
})

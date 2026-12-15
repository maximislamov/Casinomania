'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')
const [, owner] = require('./contracts/m0-v1.json')

const sandbox = vm.createContext({ window: {} })
for (const path of ['tycoon.js', 'domain/save.js', 'domain/property.js']) {
  const filename = join(__dirname, '..', path)
  vm.runInContext(readFileSync(filename, 'utf8'), sandbox, { filename })
}
const { V2_KEY, loadOrMigrate, toRuntime, saveRuntime, readWorld } = sandbox.window.Lucky8Save
const property = sandbox.window.Lucky8Property
const PRICE = 1500000
const isGame = (id) => ['dice', 'slots', 'plinko'].includes(id)
const json = (value) => JSON.parse(JSON.stringify(value))
const command = (commandId = 'build-1', expectedRevision = 0, payload = { plotId: 'plot-08', kind: 'casino' }) =>
  ({ type: 'build', commandId, expectedRevision, payload })

function host(legacy) {
  const v1 = 'lucky8.v1'
  const disk = new Map([[v1, JSON.stringify(legacy)]])
  const storage = {
    getItem: (key) => disk.get(key) ?? null,
    setItem(key, value) {
      if (hostState.blocked) throw new Error('quota exceeded')
      disk.set(key, value)
    },
  }
  let world
  const hostState = {
    blocked: false,
    get world() { return world },
    snapshot: () => JSON.parse(disk.get(V2_KEY)),
    backup: () => disk.get(v1),
    reload() { world = loadOrMigrate(storage, isGame).state },
    dispatch(request) {
      return json(property.dispatch(world, request, (updates, receipt) => {
        const next = saveRuntime(storage, { ...world, buildReceipt: receipt }, world.revision,
          { ...toRuntime(world), ...updates }, isGame)
        if (!next) return false
        world = next
        return true
      }))
    },
    laterSave() {
      world = saveRuntime(storage, world, world.revision, { ...toRuntime(world), sound: false }, isGame)
      assert.ok(world)
    },
  }
  hostState.reload()
  return hostState
}

test('the fixed plot exposes the approved price and marks an unaffordable offer', () => {
  const player = host({ balance: PRICE - 1 })
  assert.deepEqual(json(property.offers(player.world)), [
    { type: 'build', targetId: 'plot-08', kind: 'casino', price: PRICE, enabled: false, reason: 'INSUFFICIENT_FUNDS' },
  ])
  const original = player.snapshot()
  assert.deepEqual(player.dispatch(command()), { ok: false, revision: 0, events: [], error: 'INSUFFICIENT_FUNDS' })
  assert.deepEqual(player.snapshot(), original)
})

test('build charges the host price once and hands over one Lucky 7', () => {
  const legacy = { balance: PRICE, duelBalance: 820000, guestBalance: 900000 }
  const player = host(legacy)
  const requested = command('build-1', 0, { plotId: 'plot-08', kind: 'casino', price: 0 })
  assert.equal(property.offers(player.world)[0].enabled, true)
  assert.deepEqual(player.dispatch(requested), {
    ok: true, revision: 1, events: [{ kind: 'built', venueId: 'club-08' }], error: null,
  })
  player.laterSave()
  player.reload()
  const original = player.snapshot()
  assert.equal(original.balance, 0)
  assert.equal(original.duelBalance, legacy.duelBalance)
  assert.equal(original.guestBalance, legacy.guestBalance)
  assert.deepEqual(original.plots, [{ id: 'plot-08', venueId: 'club-08' }])
  assert.equal(original.venues.length, 1)
  assert.equal(original.venues[0].slots[0], 'slots')
  assert.equal(original.venues[0].slots.filter(Boolean).length, 1)
  assert.equal(Object.hasOwn(readWorld(player.world), 'buildReceipt'), false)
  assert.deepEqual(player.dispatch(requested), {
    ok: true, revision: 2, events: [{ kind: 'built', venueId: 'club-08' }], error: null,
  })
  assert.equal(player.dispatch(command('build-1', 2, { plotId: 'plot-other', kind: 'casino' })).error, 'COMMAND_ID_REUSED')
  assert.equal(player.dispatch(command('different-build', 2)).error, 'PLOT_OCCUPIED')
  assert.deepEqual(player.snapshot(), original)
  assert.equal(player.backup(), JSON.stringify(legacy))
})

test('stale, invalid and unsupported builds leave the save unchanged', () => {
  const player = host({ balance: PRICE })
  const original = player.snapshot()
  assert.equal(player.dispatch(command('stale', 1)).error, 'STALE_REVISION')
  assert.equal(player.dispatch(command('', 0)).error, 'INVALID_COMMAND')
  assert.equal(player.dispatch(command('unsupported', 0, { plotId: 'plot-other', kind: 'casino' })).error, 'INVALID_BUILD')
  assert.deepEqual(player.snapshot(), original)
})

test('failed storage does not spend chips or reserve the command ID', () => {
  const player = host({ balance: PRICE })
  const original = player.snapshot()
  player.blocked = true
  assert.deepEqual(player.dispatch(command()), { ok: false, revision: 0, events: [], error: 'SAVE_FAILED' })
  assert.deepEqual(json(player.world), original)
  assert.deepEqual(player.snapshot(), original)
  player.blocked = false
  assert.equal(player.dispatch(command()).ok, true)
  assert.equal(player.snapshot().balance, 0)
})

test('a migrated Club 08 owner does not buy the business a second time', () => {
  const player = host({ ...owner.legacy, balance: PRICE })
  const original = player.snapshot()
  assert.equal(property.offers(player.world)[0].reason, 'PLOT_OCCUPIED')
  assert.equal(player.dispatch(command()).error, 'PLOT_OCCUPIED')
  assert.equal(original.venues[0].id, 'club-08')
  assert.deepEqual(original.venues[0].slots, owner.legacy.tycoon.slots)
  assert.deepEqual(player.snapshot(), original)
})

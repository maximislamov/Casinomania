'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const sandbox = { window: {} }
vm.createContext(sandbox)
for (const file of ['tycoon.js', 'domain/save.js', 'domain/operations.js', 'domain/bar.js', 'domain/shifts.js']) {
  vm.runInContext(readFileSync(join(__dirname, '..', file), 'utf8'), sandbox, { filename: file })
}
const { Lucky8Bar: bar, Lucky8Save: saves, Lucky8Operations: operations, Lucky8Shifts: shifts } = sandbox.window
const plain = (value) => JSON.parse(JSON.stringify(value))
const world = (balance) => plain(saves.migrateV1({ balance }, () => true))
let id = 0
function run(state, type, payload, commit = true) {
  let next = state
  const result = bar.dispatch(state, { commandId: `c${++id}`, expectedRevision: state.revision, type, payload },
    (value) => { if (commit) next = { ...value, revision: value.revision + 1 }; return commit })
  return { result: plain(result), next }
}
const build = (state, commit) => run(state, 'build', { plotId: 'plot-09', kind: 'bar' }, commit)
const venue = (state) => state.venues.find(({ id: key }) => key === 'bar-09')

test('builds the bar once for exactly 30,000 chips on a save without its plot', () => {
  const poor = world(2999999)
  assert.equal(build(poor).result.error, 'INSUFFICIENT_FUNDS')
  const start = world(3000000)
  assert.equal(start.plots.some(({ id: key }) => key === 'plot-09'), false)
  const failed = build(start, false)
  assert.equal(failed.result.error, 'SAVE_FAILED')
  assert.equal(failed.next, start)
  const { result, next } = build(start)
  assert.equal(result.ok, true)
  assert.equal(next.balance, 0)
  assert.equal(next.duelBalance, start.duelBalance)
  assert.deepEqual(plain(next.plots), [{ id: 'plot-08', venueId: null }, { id: 'plot-09', venueId: 'bar-09' }])
  assert.equal(build({ ...next, balance: 9000000 }).result.error, 'PLOT_OCCUPIED')
})

test('pays 50 chips only for the ordered drink and only once per guest', () => {
  let state = build(world(3000000)).next
  assert.equal(run(state, 'serve', { venueId: 'bar-09', drink: 'beer' }).result.error, 'NO_ORDER')
  state = shifts.step(state, () => 0.4).world
  assert.equal(venue(state).order, 'wine')
  assert.equal(shifts.step(state, () => 0).world, state)
  const wrong = run(state, 'serve', { venueId: 'bar-09', drink: 'beer' })
  assert.equal(wrong.result.events[0].correct, false)
  assert.equal(venue(wrong.next).vault, 0)
  assert.equal(venue(wrong.next).order, null)
  const right = run(state, 'serve', { venueId: 'bar-09', drink: 'wine' })
  assert.equal(venue(right.next).vault, 5000)
  assert.equal(venue(right.next).guests, 1)
  assert.equal(right.next.balance, state.balance)
  assert.equal(run(right.next, 'serve', { venueId: 'bar-09', drink: 'wine' }).result.error, 'NO_ORDER')
  assert.equal(run(state, 'serve', { venueId: 'bar-09', drink: 'toString' }).result.error, 'INVALID_COMMAND')
})

test('hires one bartender for 5,000 chips who earns 40 chips every second shift', () => {
  const built = build(world(3499999)).next
  assert.equal(run(built, 'bartender', { venueId: 'bar-09' }).result.error, 'INSUFFICIENT_FUNDS')
  let state = run({ ...built, balance: 500000 }, 'bartender', { venueId: 'bar-09' }).next
  assert.equal(state.balance, 0)
  assert.equal(run({ ...state, balance: 500000 }, 'bartender', { venueId: 'bar-09' }).result.error, 'ALREADY_HIRED')
  const vaults = []
  for (let i = 0; i < 4; i++) {
    state = shifts.step(state, () => 0).world
    vaults.push(venue(state).vault)
  }
  assert.deepEqual(vaults, [0, 4000, 4000, 8000])
  assert.equal(venue(state).order, null)
})

test('settles every order once when the bartender and the player share the counter', () => {
  const hired = run({ ...build(world(3000000)).next, balance: 500000 }, 'bartender', { venueId: 'bar-09' }).next
  const waiting = shifts.step(hired, () => 0).world
  assert.equal(venue(waiting).order, 'beer')

  const byBartender = shifts.step(waiting, () => 0).world
  assert.deepEqual([venue(byBartender).vault, venue(byBartender).guests, venue(byBartender).order], [4000, 1, null])
  const again = run(byBartender, 'serve', { venueId: 'bar-09', drink: 'beer' })
  assert.equal(again.result.error, 'NO_ORDER')
  assert.equal(again.next, byBartender)

  let state = hired
  for (let shift = 1; shift <= 6; shift++) {
    state = shifts.step(state, () => 0).world
    const served = run(state, 'serve', { venueId: 'bar-09', drink: 'beer' })
    assert.equal(served.result.error, shift % 2 ? null : 'NO_ORDER')
    state = served.next
    assert.equal(venue(state).guests, shift)
  }
  assert.equal(venue(state).vault, 3 * 5000 + 3 * 4000)
})

test('collects the bar vault without touching Club 08 and refuses foreign venues', () => {
  const state = build(world(3000000)).next
  venue(state).vault = 9000
  let next
  const command = { commandId: 'collect', expectedRevision: state.revision, type: 'collect', payload: { venueId: 'bar-09' } }
  assert.equal(operations.collect(state, command, (value) => { next = value; return true }).ok, true)
  assert.equal(next.balance, 9000)
  assert.equal(venue(next).vault, 0)
  assert.equal(run(state, 'bartender', { venueId: 'club-08' }).result.error, 'INVALID_VENUE')
  assert.equal(run(world(9000000), 'serve', { venueId: 'bar-09', drink: 'beer' }).result.error, 'INVALID_VENUE')
})

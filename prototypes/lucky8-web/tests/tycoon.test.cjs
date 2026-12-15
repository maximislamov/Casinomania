'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')

const filename = join(__dirname, '..', 'tycoon.js')
const sandbox = { window: {} }
vm.runInNewContext(readFileSync(filename, 'utf8'), sandbox, { filename })
assert.ok(sandbox.window.Lucky8Tycoon, 'tycoon.js must expose window.Lucky8Tycoon')
const { COST, SHIFT_MS, STAFF_LIMIT, MACHINES, normalize, tier, hireCost, transact, shift } =
  sandbox.window.Lucky8Tycoon

const owner = (fields = {}) => normalize({ owned: true, ...fields })
// Use host-realm array and object prototypes with strict deep equality.
const snapshot = (state) => ({ ...state, slots: Array.from(state.slots) })
const layout = (state) => Array.from(state.slots, (machine) => machine ?? null)

function unchanged(state, balance, action) {
  const before = snapshot(state)
  const result = transact(state, balance, action)
  const context = JSON.stringify(action)
  assert.equal(result.balance, balance, `Wallet changed on ${context}`)
  assert.deepEqual(snapshot(result.state), before, `Returned state changed on ${context}`)
  assert.deepEqual(snapshot(state), before, `Input state mutated on ${context}`)
  return result.error
}

function rejected(state, balance, action) {
  assert.equal(typeof unchanged(state, balance, action), 'string', JSON.stringify(action))
}

function assertShift(result, served, net, guests, vault) {
  assert.deepEqual(Array.from(result.served), served, 'ordered pads served this shift')
  assert.equal(result.net, net, 'house net this shift')
  assert.equal(result.state.guests, guests, 'cumulative guests')
  assert.equal(result.state.vault, vault, 'cumulative vault')
  assert.equal(result.state.lastNet, net, 'persisted last shift net')
}

// Only tests inject a deterministic RNG; the VM gets no mocked globals.
function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0
    return seed / 0x1_0000_0000
  }
}

test('public constants and machine records match the economy contract', () => {
  assert.equal(COST, 1_500_000)
  assert.equal(SHIFT_MS, 3_500)
  assert.equal(STAFF_LIMIT, 3)
  for (const [key, expected] of Object.entries({
    slots: [220_000, 10_000, 0.25, 3, 0],
    dice: [330_000, 15_000, 0.42, 2, 0],
    plinko: [540_000, 25_000, 0.25, 3, 1],
  })) {
    const { name, price, stake, winRate, multiplier, minLevel } = MACHINES[key]
    assert.equal(typeof name, 'string', key)
    assert.ok(name.trim().length > 0, key)
    assert.deepEqual([price, stake, winRate, multiplier, minLevel], expected, key)
  }
})

test('10,000 chips cannot buy the hall; exactly 15,000 buys it and charges only once', () => {
  const state = normalize()
  const buy = { type: 'buy' }
  rejected(state, 1_000_000, buy)
  const result = transact(state, 1_500_000, buy)
  assert.equal(result.error, null)
  assert.equal(result.balance, 0)
  assert.equal(result.state.owned, true)
  assert.deepEqual(layout(result.state), ['slots', null, null, null, null, null, null, null])
  for (const field of ['staff', 'guests', 'vault', 'lastNet']) assert.equal(result.state[field], 0, field)
  // Give it enough funds again so a second charge is rejected for ownership, not affordability.
  rejected(result.state, 1_500_000, buy)
})

test('non-owners cannot install, hire, or collect', () => {
  const state = normalize()
  for (const action of [
    { type: 'place', index: 1, machine: 'dice' },
    { type: 'hire' },
    { type: 'collect' },
  ]) rejected(state, 2_000_000, action)
})

test('placement has independent index, occupancy, pad, machine and affordability checks', () => {
  const state = owner()
  const cases = [
    { index: -1, machine: 'dice' },
    { index: 8, machine: 'dice' },
    { index: 1.5, machine: 'dice' },
    { index: 0, machine: 'dice' }, // Occupied by the starter.
    { index: 3, machine: 'dice' }, // Pad locked at level 0.
    { index: 1, machine: 'plinko' }, // Machine locked even on an open pad.
    { index: 1, machine: 'unknown-machine' },
  ]
  for (const action of cases) rejected(state, 2_000_000, { type: 'place', ...action })
  const install = { type: 'place', index: 2, machine: 'dice' }
  rejected(state, 329_999, install)
  const expected = snapshot(state)
  expected.slots[2] = 'dice'
  const result = transact(state, 330_000, install)
  assert.equal(result.error, null)
  assert.equal(result.balance, 0)
  assert.deepEqual(snapshot(result.state), expected)
})

test('tiers change at exactly 20 and 60 visits, with capacities 3, 5 and 8', () => {
  for (const [visits, level, guests, capacity] of [
    [0, 0, 0, 3], [19, 0, 0, 3],
    [20, 1, 20, 5], [59, 1, 20, 5],
    [60, 2, 60, 8], [900, 2, 60, 8],
  ]) {
    const info = tier(owner({ guests: visits }))
    assert.deepEqual([info.level, info.guests, info.capacity], [level, guests, capacity], `${visits} visits`)
    assert.equal(typeof info.name, 'string')
    assert.ok(info.name.trim().length > 0)
  }
})

test('visits from shifts unlock Plinko and the last pad of each higher tier', () => {
  const reached20 = shift(owner({ guests: 19 }), () => 0.9).state
  assert.equal(reached20.guests, 20)
  rejected(reached20, 540_000, { type: 'place', index: 5, machine: 'plinko' })
  const tier1 = transact(reached20, 540_000, { type: 'place', index: 4, machine: 'plinko' })
  assert.equal(tier1.error, null)
  assert.equal(tier1.balance, 0)
  assert.equal(tier1.state.slots[4], 'plinko')

  const reached60 = shift(owner({ guests: 59 }), () => 0.9).state
  assert.equal(reached60.guests, 60)
  const tier2 = transact(reached60, 220_000, { type: 'place', index: 7, machine: 'slots' })
  assert.equal(tier2.error, null)
  assert.equal(tier2.balance, 0)
  assert.equal(tier2.state.slots[7], 'slots')
})

test('hiring charges rising costs, rejects insufficient funds, and caps staff at 3', () => {
  const hire = { type: 'hire' }
  let state = owner()
  let balance = 600_000
  for (const cost of [130_000, 200_000, 270_000]) {
    assert.equal(hireCost(state), cost)
    rejected(state, cost - 1, hire)
    const expected = snapshot(state)
    expected.staff++
    const result = transact(state, balance, hire)
    assert.equal(result.error, null)
    assert.equal(result.balance, balance - cost)
    assert.deepEqual(snapshot(result.state), expected)
    state = result.state
    balance = result.balance
  }
  assert.equal(state.staff, 3)
  assert.equal(balance, 0)
  rejected(state, 2_000_000, hire)
})

test('successive seeded shifts can earn a stake and then lose more than that stake', () => {
  // The first two samples for seed 42 are about 0.252 and 0.088.
  const rng = seededRandom(42)
  const gain = shift(owner(), rng)
  assertShift(gain, [0], 10_000, 1, 10_000)
  const loss = shift(gain.state, rng)
  assertShift(loss, [0], -20_000, 2, -10_000)
})

test('shifts apply each machine type’s own probability and payout', () => {
  const slots = ['slots', 'dice', 'plinko']
  const mixed = shift(owner({ guests: 61, staff: 1, slots }), () => 0.3)
  // Guest wins Dice (-15,000); the house keeps the Plinko stake (+25,000), less 900 wage.
  assertShift(mixed, [1, 2], 9_100, 63, 9_100)
  const plinkoWin = shift(owner({ guests: 62, slots }), () => 0.2)
  assertShift(plinkoWin, [2], -50_000, 63, -50_000)
})

test('shifts rotate over distinct occupied pads by visits, skipping empty pads', () => {
  let state = owner({
    guests: 60,
    staff: 1,
    slots: ['slots', null, 'dice', null, null, null, null, 'plinko'],
  })
  const initialLayout = layout(state)
  for (const [served, guests, net, vault] of [
    [[0, 2], 62, 24_100, 24_100], // Slots + Dice, minus one wage.
    [[7, 0], 64, 34_100, 58_200], // Plinko + Slots, wrapping the occupied list.
    [[2, 7], 66, 39_100, 97_300], // Dice + Plinko.
  ]) {
    const result = shift(state, () => 0.9)
    assertShift(result, served, net, guests, vault)
    assert.deepEqual(layout(result.state), initialLayout)
    state = result.state
  }
})

test('wages apply only to extra active staff; a roll equal to winRate is a house gain', () => {
  assertShift(shift(normalize(), () => assert.fail('an empty hall does not draw RNG')), [], 0, 0, 0)
  for (const [occupied, served, net] of [[1, [0], 10_000], [2, [0, 1], 19_100], [5, [0, 1, 2, 3], 37_300]]) {
    const state = owner({ guests: 60, staff: 3, slots: Array(occupied).fill('slots') })
    assertShift(shift(state, () => 0.25), served, net, 60 + served.length, net)
  }
})

test('collect transfers a positive vault exactly once and cannot withdraw debt', () => {
  const collect = { type: 'collect' }
  const state = owner({ guests: 22, staff: 1, slots: ['slots', 'dice'], vault: 12_345, lastNet: 4_100 })
  const expected = { ...snapshot(state), vault: 0 }
  const result = transact(state, 1_000_000, collect)
  assert.equal(result.error, null)
  assert.equal(result.balance, 1_012_345)
  assert.deepEqual(snapshot(result.state), expected)
  unchanged(result.state, result.balance, collect)
  unchanged(owner({ vault: -10_000, lastNet: -20_000 }), result.balance, collect)
})

test('normalize restores defaults, retains valid owner state and sanitizes corrupt saves', () => {
  for (const raw of [undefined, null, 'corrupt save']) {
    const fresh = normalize(raw)
    assert.equal(fresh.owned, false)
    assert.deepEqual(layout(fresh), Array(8).fill(null))
    for (const field of ['staff', 'guests', 'vault', 'lastNet']) assert.equal(fresh[field], 0, field)
  }
  assert.equal(normalize({ owned: 'true' }).owned, false)

  const valid = {
    owned: true,
    slots: ['slots', 'dice', null, null, 'plinko', null, null, 'dice'],
    staff: 2,
    guests: 73,
    vault: -12_345,
    lastNet: -900,
  }
  assert.deepEqual(snapshot(normalize(valid)), valid)

  const repaired = normalize({
    owned: true,
    slots: [null, 'dice', 'unknown-machine', 12, null, null, null, null, 'plinko'],
    staff: -2,
    guests: -10,
    vault: Infinity,
    lastNet: NaN,
  })
  assert.equal(repaired.owned, true)
  assert.deepEqual(layout(repaired), ['slots', 'dice', null, null, null, null, null, null])
  for (const field of ['staff', 'guests', 'vault', 'lastNet']) assert.equal(repaired[field], 0, field)

  const nonArray = owner({ slots: { 0: 'dice' }, staff: 99 })
  assert.deepEqual(layout(nonArray), ['slots', null, null, null, null, null, null, null])
  assert.ok(Number.isInteger(nonArray.staff) && nonArray.staff >= 0 && nonArray.staff <= 3)
})

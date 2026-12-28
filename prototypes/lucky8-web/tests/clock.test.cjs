'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')

const sandbox = vm.createContext({ window: { Lucky8Save: { LEGACY_VENUE: 'club-08' } } })
vm.runInContext(readFileSync(join(__dirname, '..', 'domain/clock.js'), 'utf8'), sandbox, { filename: 'domain/clock.js' })
const { DAY_MS, normalize, step, sleep, buyBed } = sandbox.window.Lucky8Clock
const TICK = 3500
const json = (value) => JSON.parse(JSON.stringify(value))

const world = (clock = { day: 1, elapsedMs: 0 }) => ({
  revision: 4,
  balance: 150000,
  duelBalance: 200000,
  venues: [{ id: 'club-08', staff: [{ role: 'legacy', count: 1 }] }],
  clock,
})

test('normalize restores defaults and never trusts derived fields', () => {
  assert.deepEqual(json(normalize(undefined)), { day: 1, elapsedMs: 0, phase: 'day', canSleep: false })
  const corrupt = normalize({ day: -4, elapsedMs: 'later', phase: 'night', canSleep: true, extra: 'kept' })
  assert.equal(corrupt.day, 1)
  assert.equal(corrupt.elapsedMs, 0)
  assert.equal(corrupt.phase, 'day')
  assert.equal(corrupt.canSleep, false)
  assert.equal(corrupt.extra, 'kept')
  assert.equal(normalize({ day: 7, elapsedMs: DAY_MS + 99 }).phase, 'night')
  assert.equal(normalize({ day: 7, elapsedMs: DAY_MS + 99 }).elapsedMs, DAY_MS)
})

test('the day lasts 257 ticks, the 258th caps at night', () => {
  let current = world()
  for (let i = 0; i < 257; i++) current = step(current, TICK)
  assert.equal(current.clock.elapsedMs, 257 * TICK)
  assert.equal(current.clock.phase, 'day')
  assert.equal(current.clock.canSleep, false)
  const before = json(current)
  current = step(current, TICK)
  assert.equal(current.clock.elapsedMs, DAY_MS)
  assert.equal(current.clock.phase, 'night')
  assert.equal(current.clock.canSleep, true)
  assert.equal(current.clock.day, 1)
  assert.notDeepEqual(json(current), before)
  assert.equal(step(current, TICK), current, 'a full night never advances further')
  const mid = world({ day: 2, elapsedMs: 400 })
  assert.equal(step(mid, 200).clock.elapsedMs, 600)
})

test('invalid or non-positive ticks return the same world reference', () => {
  const current = world()
  for (const ms of [0, -1, Number.NaN, 'later', undefined]) assert.equal(step(current, ms), current)
})

test('sleeping by day is rejected and never writes', () => {
  const current = world()
  const command = { commandId: 'sleep-1', expectedRevision: 4, type: 'sleep', payload: { placeId: 'corner-west' } }
  const result = sleep(current, command, () => { throw new Error('unexpected commit') })
  assert.deepEqual(json(result), { ok: false, revision: 4, events: [], error: 'NOT_NIGHT' })
  assert.equal(json(current.clock.elapsedMs), 0)
})

test('a night sleep commits the next morning exactly once', () => {
  const current = world({ day: 1, elapsedMs: DAY_MS })
  const before = json(current)
  let committed = null
  const result = sleep(current, { commandId: 'sleep-1', expectedRevision: 4, type: 'sleep', payload: { placeId: 'corner-south' } },
    (next) => { committed = next; return true })
  assert.equal(result.ok, true)
  assert.equal(result.revision, 5)
  assert.deepEqual(json(result.events), [{ kind: 'morning', day: 2 }])
  assert.equal(committed.clock.day, 2)
  assert.equal(committed.clock.elapsedMs, 0)
  assert.equal(committed.clock.phase, 'day')
  assert.equal(committed.clock.canSleep, false)
  assert.equal(committed.balance, current.balance)
  assert.equal(committed.duelBalance, current.duelBalance)
  assert.deepEqual(json(committed.venues), json(current.venues))
  assert.deepEqual(json(current), before)

  const reloaded = { ...committed, revision: result.revision }
  const again = sleep(reloaded, { commandId: 'sleep-1', expectedRevision: 4, type: 'sleep', payload: { placeId: 'corner-south' } },
    () => { throw new Error('unexpected commit') })
  assert.deepEqual(json(again), { ok: false, revision: 5, events: [], error: 'STALE_REVISION' })
})

test('sleep accepts only the two street corners', () => {
  const current = world({ day: 1, elapsedMs: DAY_MS })
  for (const placeId of ['office', 'plot-08', 'corner-north', 'toString']) {
    const result = sleep(current, { commandId: 'sleep-3', expectedRevision: 4, type: 'sleep', payload: { placeId } },
      () => { throw new Error('unexpected commit') })
    assert.deepEqual(json(result), { ok: false, revision: 4, events: [], error: 'INVALID_PLACE' })
  }
  for (const placeId of ['corner-west', 'corner-south']) {
    const result = sleep(current, { commandId: 'sleep-3', expectedRevision: 4, type: 'sleep', payload: { placeId } }, () => true)
    assert.equal(result.ok, true)
  }
})

test('sleep validates the command and keeps the world on a failed write', () => {
  const current = world({ day: 3, elapsedMs: DAY_MS })
  for (const command of [
    { commandId: '', expectedRevision: 4, payload: { placeId: 'corner-west' } },
    { commandId: 'sleep-2', expectedRevision: 4, payload: {} },
    { commandId: 'sleep-2', expectedRevision: 4, payload: { placeId: 7 } },
  ]) {
    const result = sleep(current, { ...command, type: 'sleep' }, () => { throw new Error('unexpected commit') })
    assert.deepEqual(json(result), { ok: false, revision: 4, events: [], error: 'INVALID_COMMAND' })
  }
  const result = sleep(current, { commandId: 'sleep-2', expectedRevision: 4, type: 'sleep', payload: { placeId: 'corner-west' } },
    () => false)
  assert.deepEqual(json(result), { ok: false, revision: 4, events: [], error: 'SAVE_FAILED' })
  assert.equal(normalize(current.clock).phase, 'night')
})

test('the Club 08 bed sells once for its full price and sleeps to the next morning', () => {
  const current = { ...world({ day: 1, elapsedMs: DAY_MS }), balance: 500000,
    plots: [{ id: 'plot-08', venueId: 'club-08' }],
    venues: [{ id: 'club-08', plotId: 'plot-08' }] }
  const purchase = { commandId: 'buy-bed', expectedRevision: 4, type: 'bed', payload: { venueId: 'club-08' } }
  const rest = { commandId: 'sleep-bed', expectedRevision: 4, type: 'sleep', payload: { placeId: 'bed:club-08' } }

  const short = { ...current, balance: 499999 }
  assert.deepEqual(json(buyBed(short, purchase, () => { throw new Error('unexpected commit') })),
    { ok: false, revision: 4, events: [], error: 'INSUFFICIENT_FUNDS' })
  assert.deepEqual(json(sleep(current, rest, () => { throw new Error('unexpected commit') })),
    { ok: false, revision: 4, events: [], error: 'INVALID_PLACE' })
  assert.deepEqual(json(buyBed(current, purchase, () => false)),
    { ok: false, revision: 4, events: [], error: 'SAVE_FAILED' })

  const before = json(current)
  let committed = null
  const result = buyBed(current, purchase, (next) => { committed = next; return true })
  assert.equal(result.ok, true)
  assert.equal(result.revision, 5)
  assert.deepEqual(json(result.events), [{ kind: 'bed', venueId: 'club-08' }])
  assert.equal(committed.balance, 0)
  assert.equal(committed.venues[0].bed, true)
  assert.equal(committed.duelBalance, current.duelBalance)
  assert.deepEqual(json(committed.plots), json(current.plots))
  assert.deepEqual(json(current), before)

  const updated = { ...committed, revision: result.revision }
  assert.deepEqual(json(buyBed(updated, { ...purchase, expectedRevision: result.revision },
    () => { throw new Error('unexpected commit') })),
    { ok: false, revision: 5, events: [], error: 'ALREADY_OWNED' })

  let slept = null
  const morning = sleep(updated, { ...rest, expectedRevision: result.revision },
    (next) => { slept = next; return true })
  assert.equal(morning.ok, true)
  assert.equal(morning.revision, 6)
  assert.deepEqual(json(morning.events), [{ kind: 'morning', day: 2 }])
  assert.deepEqual(json(slept.clock), { day: 2, elapsedMs: 0, phase: 'day', canSleep: false })
  assert.equal(slept.balance, 0)
  assert.equal(slept.duelBalance, current.duelBalance)
  assert.equal(slept.venues[0].bed, true)
})

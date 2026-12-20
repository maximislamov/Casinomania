'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')

const sandbox = vm.createContext({ window: {} })
const filename = join(__dirname, '..', 'renderer', 'wallet.js')
vm.runInContext(readFileSync(filename, 'utf8'), sandbox, { filename })
const { open } = sandbox.window.PhantosWallet
const KEY = 'phantos.wallet.v1'
const json = (value) => JSON.parse(JSON.stringify(value))

function storage(initial = null) {
  const values = new Map()
  if (initial !== null) values.set(KEY, initial)
  const writes = []
  return {
    values,
    writes,
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      writes.push(key)
      values.set(key, value)
    },
  }
}

test('a fresh wallet holds 1,000,000 and settles a round once', () => {
  const disk = storage()
  const wallet = open(disk)
  assert.deepEqual(json(wallet.read()), { version: 1, balance: 1000000, lastRound: null })
  assert.deepEqual(json(wallet.play(10000, 25, '3x7')), { ok: true })
  assert.deepEqual(json(wallet.read()), {
    version: 1,
    balance: 1240000,
    lastRound: { wager: 10000, payout: 250000, label: '3x7' },
  })
  assert.deepEqual(disk.writes, [KEY])
  const reopened = open(disk)
  assert.deepEqual(json(reopened.read()), json(wallet.read()))
  assert.deepEqual(disk.writes, [KEY])
})

test('a failed write reports SAVE_FAILED and changes nothing', () => {
  const disk = storage()
  let fail = true
  const store = {
    getItem: disk.getItem,
    setItem(key, value) {
      if (fail) throw new Error('QuotaExceededError')
      disk.setItem(key, value)
    },
  }
  const wallet = open(store)
  assert.deepEqual(json(wallet.play(10000, 25, '3x7')), { ok: false, error: 'SAVE_FAILED' })
  assert.deepEqual(json(wallet.read()), { version: 1, balance: 1000000, lastRound: null })
  assert.equal(disk.getItem(KEY), null)
  assert.deepEqual(disk.writes, [])
  fail = false
  assert.deepEqual(json(wallet.play(10000, 25, '3x7')), { ok: true })
  assert.equal(JSON.parse(disk.getItem(KEY)).balance, 1240000)
})

test('malformed and newer saves stay unreadable and are never overwritten', () => {
  for (const raw of ['{broken', JSON.stringify({ version: 2, balance: 1000000, lastRound: null })]) {
    const disk = storage(raw)
    const wallet = open(disk)
    assert.equal(wallet.read(), null)
    assert.deepEqual(json(wallet.play(10000, 25, '3x7')), { ok: false, error: 'UNAVAILABLE' })
    assert.equal(disk.getItem(KEY), raw)
    assert.deepEqual(disk.writes, [])
  }
})

test('invalid wagers and unsafe amounts are rejected without writes', () => {
  const disk = storage()
  const wallet = open(disk)
  assert.deepEqual(json(wallet.play(0, 25, 'x')), { ok: false, error: 'INVALID_WAGER' })
  assert.deepEqual(json(wallet.play(1.5, 25, 'x')), { ok: false, error: 'INVALID_WAGER' })
  assert.deepEqual(json(wallet.play(1000001, 25, 'x')), { ok: false, error: 'INVALID_WAGER' })
  assert.deepEqual(json(wallet.play(10000, -1, 'x')), { ok: false, error: 'INVALID_RESULT' })
  assert.deepEqual(disk.writes, [])
  const maxed = storage(JSON.stringify({ version: 1, balance: Number.MAX_SAFE_INTEGER, lastRound: null }))
  const rich = open(maxed)
  assert.deepEqual(json(rich.play(1, 2, 'x')), { ok: false, error: 'INVALID_RESULT' })
  assert.deepEqual(maxed.writes, [])
})

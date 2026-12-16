'use strict'

const assert = require('node:assert/strict')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { test } = require('node:test')
const { _electron } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const EXE = process.env.PHANTOS_EXE || resolve(__dirname, '../dist/CasinoMania-win32-x64/CasinoMania.exe')
const KEY = 'casino-mania.city.v2'

const area = (page, name, renderer = 'webgl') => page.locator(`[data-area="${name}"][data-renderer="${renderer}"]`)
const action = (page, name) => page.getByRole('button', { name, exact: true })
const buildButton = (page) => action(page, 'Club 08 bauen · 15.000 Chips')
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY)

async function walk(page, keys, caption) {
  for (const key of keys) await page.keyboard.down(key)
  try {
    await page.waitForFunction((text) => {
      const button = document.querySelector('[data-world-interact]')
      return button?.querySelector('span').textContent === text && button.getAttribute('aria-disabled') === 'false'
    }, caption)
  } finally {
    for (const key of keys) await page.keyboard.up(key)
  }
}

const watch = (page, remote, errors) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (/^(https?|wss?):/i.test(request.url())) remote.push(request.url())
  })
  page.on('websocket', (socket) => remote.push(`ws:${socket.url()}`))
}

test('Casino Mania builds Club 08, sells only Lucky 7, plays it and persists', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`]
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await page.waitForLoadState('domcontentloaded')
    await page.waitForSelector('#city')
    assert.equal(await page.title(), 'Casino Mania')
    assert.match(page.url(), /^file:\/\//)
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined')

    // Fresh world: 3D street with WebGL and a 10,000-chip wallet.
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.equal((await page.locator('.world-wallet strong').textContent()).trim(), '10.000')

    // Club 08 costs 15,000: the offer is visible but cannot be afforded.
    await walk(page, ['s'], 'Bauangebot ansehen')
    await page.keyboard.press('e')
    assert.equal(await buildButton(page).isDisabled(), true)
    assert.match(await page.locator('.world-panel-hint').textContent(), /fehlen Spielchips/)

    // Fixture seed: a funded v2 world, then one reload (explicit test setup).
    await page.evaluate((key) => {
      const world = window.Lucky8Save.migrateV1({ balance: 1510000 }, (id) => id === 'slots')
      localStorage.setItem(key, JSON.stringify(world))
    }, KEY)
    await page.reload()
    await page.waitForLoadState('domcontentloaded')
    await area(page, 'street').waitFor({ timeout: 20000 })

    // Avatar sampling plus a save gate that fails only the city key on demand.
    await page.evaluate((key) => {
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find((child) => child.isGroup)
        if (avatar) window.qaAvatar = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSave) {
          throw new DOMException('QA write failure', 'QuotaExceededError')
        }
        return setItem.call(this, name, value)
      }
    }, KEY)

    // Failed write: offer stays, nothing is booked, balance and plot unchanged.
    await walk(page, ['s'], 'Bauangebot ansehen')
    await page.keyboard.press('e')
    await page.evaluate(() => { window.qaFailSave = true })
    await buildButton(page).click()
    await page.getByText('Der Bau wurde nicht gespeichert. Bitte versuche es erneut.').waitFor()
    let state = await saved(page)
    assert.equal(state.balance, 1510000)
    assert.equal(state.plots.find(({ id }) => id === 'plot-08').venueId, null)

    // Retry books exactly once: 15,100 -> 100 chips, Club 08 with starter slots.
    await page.evaluate(() => { window.qaFailSave = false })
    await buildButton(page).click()
    await action(page, 'Privatcasino betreten').waitFor()
    state = await saved(page)
    assert.equal(state.balance, 10000)
    assert.equal(state.plots.find(({ id }) => id === 'plot-08').venueId, 'club-08')
    assert.equal(state.venues.find(({ id }) => id === 'club-08').slots[0], 'slots')

    // Enter the 3D Club 08. Casino Mania wires only Lucky 7: the host rejects
    // other machine purchases and the pad menu enumerates only the slots game.
    await page.keyboard.press('e')
    await area(page, 'owner').waitFor()
    const denied = await page.evaluate(() =>
      window.CasinoManiaCity.open().act({ type: 'place', machine: 'dice', index: 1 }))
    assert.equal(denied, 'Dieser Automat ist hier noch nicht verfügbar.')
    const pads = await page.evaluate(() => {
      const view = window.CasinoManiaCity.open().read()
      return { balance: view.balance, first: view.tycoon.slots[0], second: view.tycoon.slots[1] }
    })
    assert.deepEqual(pads, { balance: 10000, first: 'slots', second: null })

    await walk(page, ['d', 'w'], 'Stellplatz 2 bebauen')
    await page.keyboard.press('e')
    await page.locator('.world-panel .world-offers').waitFor()
    const offers = await page.locator('.world-panel [data-world-machine]').evaluateAll(
      (buttons) => buttons.map((button) => ({ id: button.dataset.worldMachine, text: button.textContent })))
    assert.deepEqual(offers.map(({ id }) => id), ['slots'])
    assert.match(offers[0].text, /Lucky 7/)
    assert.doesNotMatch(offers[0].text, /Dice|Plinko/)
    await page.keyboard.press('Escape')
    await page.locator('.world-panel').waitFor({ state: 'hidden' })

    // Back to the corridor, then to the Lucky 7 machine on Stellplatz 1.
    await walk(page, ['a', 's'], 'Zur Straße')
    await walk(page, ['a', 'w'], 'Lucky 7 spielen')
    const before = await page.evaluate(() => window.qaAvatar)
    await page.keyboard.press('e')
    await page.locator('.lucky7-spin').waitFor()
    assert.equal(await page.evaluate(() => document.getElementById('city').hidden), true)
    assert.equal(await page.evaluate(() => document.getElementById('game').hidden), false)

    // Deterministic reels: 3x7 pays 25x on the default 100-chip stake.
    await page.evaluate(() => {
      window.qaRngSamples = [0, 0, 16.5 / 24, 0, 8.5 / 24, 0].map((s) => Math.round(s * 4294967296))
      window.qaRngIndex = 0
      const original = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = window.qaRngSamples[window.qaRngIndex++ % window.qaRngSamples.length]
          return array
        }
        return original.call(this, array)
      }
    })

    // A failed save must not charge the round: status explains, inputs stay live.
    await page.evaluate(() => { window.qaFailSave = true })
    await page.locator('.lucky7-spin').click()
    await page.waitForFunction(
      () => document.getElementById('wallet-status').textContent.includes('nicht gespeichert'))
    assert.equal(await page.locator('#wager').isEnabled(), true)
    assert.equal(await page.locator('.lucky7-spin').isEnabled(), true)
    state = await saved(page)
    assert.equal(state.balance, 10000)
    assert.equal(state.history.length, 0)

    // Real spin with the same samples: 25x win, persisted before animation ends.
    await page.evaluate(() => {
      window.qaFailSave = false
      window.qaRngIndex = 0
    })
    await page.locator('.lucky7-spin').click()
    await page.waitForFunction(
      () => document.getElementById('balance').textContent.trim() === '2.500',
      null, { timeout: 15000 })
    state = await saved(page)
    assert.equal(state.balance, 250000)
    assert.equal(state.history[0].id, 'slots')
    assert.equal(state.history[0].wager, 10000)
    assert.equal(state.history[0].payout, 250000)
    assert.equal(state.history[0].label, '3×7')
    assert.match(await page.locator('#last-round').textContent(), /3×7/)

    // Return button restores the 3D view at the exact same spot.
    await page.locator('#return').click()
    await area(page, 'owner').waitFor()
    await page.waitForFunction(([x, z]) => {
      const avatar = window.qaAvatar
      return document.querySelector('#city [data-area="owner"]')
        && avatar && Math.abs(avatar[0] - x) < 1e-6 && Math.abs(avatar[1] - z) < 1e-6
    }, before)
    assert.deepEqual(await page.evaluate(() => window.qaAvatar), before)

    // Back to the street, then a full reload keeps world, build and wallet.
    await walk(page, ['ArrowRight', 'ArrowDown'], 'Zur Straße')
    await page.keyboard.press('e')
    await area(page, 'street').waitFor()
    await page.reload()
    await page.waitForLoadState('domcontentloaded')
    await area(page, 'street').waitFor({ timeout: 20000 })
    await walk(page, ['s'], 'Privatcasino betreten')
    await page.keyboard.press('e')
    await area(page, 'owner').waitFor()
    state = await saved(page)
    assert.equal(state.balance, 250000)
    assert.equal(state.plots.find(({ id }) => id === 'plot-08').venueId, 'club-08')
    assert.equal(state.venues.length, 1)
    assert.equal(state.venues[0].id, 'club-08')
    assert.equal(state.venues[0].slots[0], 'slots')
  } finally {
    await app.close()
  }

  // A full process exit and relaunch on the same profile keeps the save.
  const reopened = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await reopened.firstWindow()
    watch(page, remote, errors)
    await page.waitForLoadState('domcontentloaded')
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.equal((await page.locator('.world-wallet strong').textContent()).trim(), '2.500')
    const state = await saved(page)
    assert.equal(state.balance, 250000)
    assert.equal(state.venues.length, 1)
    assert.equal(state.venues[0].id, 'club-08')
    assert.equal(state.venues[0].slots[0], 'slots')
  } finally {
    await reopened.close()
  }

  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

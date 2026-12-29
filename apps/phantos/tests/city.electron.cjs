'use strict'

const assert = require('node:assert/strict')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { test } = require('node:test')
const { inflateSync } = require('node:zlib')
const { _electron } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const EXE = process.env.PHANTOS_EXE || resolve(__dirname, '../dist/CasinoMania-win32-x64/CasinoMania.exe')
const KEY = 'casino-mania.city.v2'

const area = (page, name, renderer = 'webgl') => page.locator(`[data-area="${name}"][data-renderer="${renderer}"]`)
const action = (page, name) => page.getByRole('button', { name, exact: true })
const buildButton = (page) => action(page, 'Club 08 bauen · 15.000 Chips')
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY)

async function pressAndRepeatEnter(page, button) {
  await button.focus()
  await page.keyboard.down('Enter')
  try {
    await page.keyboard.down('Enter')
  } finally {
    await page.keyboard.up('Enter')
  }
}

async function verifyHeldEnterAfterRound(page, button, name) {
  await button.focus()
  await page.keyboard.down('Enter')
  try {
    await page.waitForFunction(() => !document.getElementById('return').disabled, null, { timeout: 15000 })
    assert.equal(await button.evaluate((node) => node === document.activeElement), true, `${name} restores focus after the round`)
    const settled = await saved(page)
    await page.keyboard.down('Enter')
    assert.deepEqual(await saved(page), settled, `Held Enter must not start another ${name} round after the animation`)
    return settled
  } finally {
    await page.keyboard.up('Enter')
  }
}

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

async function controlShiftTicks(page) {
  // The first window can still be on its initial document before loadFile.
  await page.waitForURL((url) => url.protocol === 'file:' && url.pathname.endsWith('/renderer/index.html'),
    { waitUntil: 'load', timeout: 20000 })
  await page.addInitScript(() => {
    const setInterval = window.setInterval
    window.setInterval = (callback, delay, ...args) => {
      if (delay === window.Lucky8Tycoon?.SHIFT_MS) {
        window.qaShiftTick = () => callback(...args)
        return 0
      }
      return setInterval.call(window, callback, delay, ...args)
    }
  })
  await page.reload()
  assert.equal(await page.evaluate(() => typeof window.qaShiftTick), 'function')
}

test('Casino Mania funds Club 08 by playing in Lucky8, then plays and persists at home', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`]
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await controlShiftTicks(page)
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
    assert.match(await page.locator('.world-panel-hint').textContent(), /Dir fehlen 5\.000 Chips/)

    // A new player can fund the build at the public station without editing the save.
    await page.keyboard.press('Escape')
    await page.locator('.world-panel').waitFor({ state: 'hidden' })
    await walk(page, ['w'], 'Lucky8 betreten')
    assert.equal(await page.locator('.world-prompt-copy p').textContent(), '4 Spiele mit Spielchips · 4 Duelle mit Duellchips')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    assert.equal(await page.locator('.world-guide').textContent(), 'Lucky 7 · Dice · Plinko · Roulette · Coin Clash · Dice Duel · Gold Rush · 21 Blitz')
    await walk(page, ['w'], 'Lucky 7 spielen')
    await page.keyboard.press('e')
    await page.locator('.lucky7-spin').waitFor()
    await page.locator('#wager').fill('250')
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
    await page.locator('.lucky7-spin').click()
    await page.waitForFunction(
      () => document.getElementById('balance').textContent.trim() === '16.000',
      null, { timeout: 15000 })
    const funded = await saved(page)
    assert.equal(funded.balance, 1600000)
    assert.equal(funded.plots.find(({ id }) => id === 'plot-08').venueId, null)
    assert.deepEqual(funded.history, [{ id: 'slots', wager: 25000, payout: 625000, label: '3×7' }])
    await page.locator('#return').click()
    await area(page, 'casino').waitFor()
    await walk(page, ['s'], 'Zur Straße')
    await page.keyboard.press('e')
    await area(page, 'street').waitFor()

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
    assert.deepEqual(state, funded)
    assert.equal(state.plots.find(({ id }) => id === 'plot-08').venueId, null)

    // Retry books exactly once: 16,000 -> 1,000 chips, Club 08 with starter slots.
    await page.evaluate(() => { window.qaFailSave = false })
    await buildButton(page).click()
    await action(page, 'Privatcasino betreten').waitFor()
    state = await saved(page)
    assert.equal(state.balance, 100000)
    assert.equal(state.plots.find(({ id }) => id === 'plot-08').venueId, 'club-08')
    assert.equal(state.venues.find(({ id }) => id === 'club-08').slots[0], 'slots')

    // Enter Club 08. Only games with a playable station can be purchased.
    await page.keyboard.press('e')
    await area(page, 'owner').waitFor()
    const denied = await page.evaluate(() =>
      window.CasinoManiaCity.open().act({ type: 'place', machine: 'roulette', index: 1 }))
    assert.equal(denied, 'Dieser Automat ist hier noch nicht verfügbar.')
    const pads = await page.evaluate(() => {
      const view = window.CasinoManiaCity.open().read()
      return { balance: view.balance, first: view.tycoon.slots[0], second: view.tycoon.slots[1] }
    })
    assert.deepEqual(pads, { balance: 100000, first: 'slots', second: null })

    await walk(page, ['d', 'w'], 'Stellplatz 2 bebauen')
    await page.keyboard.press('e')
    await page.locator('.world-panel .world-offers').waitFor()
    const offers = await page.locator('.world-panel [data-world-machine]').evaluateAll(
      (buttons) => buttons.map((button) => ({ id: button.dataset.worldMachine, text: button.textContent, disabled: button.disabled })))
    assert.deepEqual(offers.map(({ id }) => id), ['slots', 'dice', 'plinko'])
    assert.match(offers[0].text, /Lucky 7/)
    assert.match(offers[1].text, /Dice/)
    assert.match(offers[2].text, /Plinko/)
    assert.equal(offers[2].disabled, true)
    assert.match(offers[2].text, /Direktor/)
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

    // Deterministic reels: 3x7 pays 25x on a 100-chip stake.
    await page.locator('#wager').fill('100')
    const beforePrivateRound = await saved(page)

    // A failed save must not charge the round: status explains, inputs stay live.
    await page.evaluate(() => { window.qaFailSave = true })
    await page.locator('.lucky7-spin').click()
    await page.waitForFunction(
      () => document.getElementById('wallet-status').textContent.includes('nicht gespeichert'))
    assert.equal(await page.locator('#wager').isEnabled(), true)
    assert.equal(await page.locator('.lucky7-spin').isEnabled(), true)
    state = await saved(page)
    assert.deepEqual(state, beforePrivateRound)

    // Real spin with the same samples: 25x win, persisted before animation ends.
    await page.evaluate(() => {
      window.qaFailSave = false
      window.qaRngIndex = 0
    })
    await page.locator('.lucky7-spin').click()
    await page.waitForFunction(
      () => document.getElementById('balance').textContent.trim() === '3.400',
      null, { timeout: 15000 })
    state = await saved(page)
    assert.equal(state.balance, 340000)
    assert.equal(state.history.length, 2)
    assert.equal(state.history[0].id, 'slots')
    assert.equal(state.history[0].wager, 10000)
    assert.equal(state.history[0].payout, 250000)
    assert.equal(state.history[0].label, '3×7')
    assert.match(await page.locator('#last-round').textContent(), /3×7/)

    // Return button restores the 3D view at the exact same spot.
    await page.locator('#return').click()
    await area(page, 'owner').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('world-stage')), true)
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
    assert.equal(state.balance, 340000)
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
    await controlShiftTicks(page)
    await page.waitForLoadState('domcontentloaded')
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.equal((await page.locator('.world-wallet strong').textContent()).trim(), '3.400')
    const state = await saved(page)
    assert.equal(state.balance, 340000)
    assert.equal(state.venues.length, 1)
    assert.equal(state.venues[0].id, 'club-08')
    assert.equal(state.venues[0].slots[0], 'slots')
  } finally {
    await reopened.close()
  }

  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania warns on the street and blocks spending with a damaged save', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-blocked-'))
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.equal(await page.locator('#save-notice').isVisible(), false)
    const damage = '{damaged v2'
    const legacy = JSON.stringify({ version: 1, balance: 2000000, lastRound: null })
    const wallet = 'phantos.wallet.v1'
    await page.evaluate(([key, value, oldKey, oldValue]) => {
      localStorage.setItem(key, value)
      localStorage.setItem(oldKey, oldValue)
    }, [KEY, damage, wallet, legacy])
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    await page.getByRole('alert').filter({ hasText: 'wird nicht überschrieben' }).waitFor()
    assert.equal((await page.locator('.world-wallet strong').textContent()).trim(), '20.000')

    await walk(page, ['s'], 'Bauangebot ansehen')
    await page.keyboard.press('e')
    assert.equal(await buildButton(page).isDisabled(), true)
    assert.match(await page.locator('.world-panel-hint').textContent(), /Bauen ist gesperrt/)
    await page.keyboard.press('Escape')
    await page.locator('.world-panel').waitFor({ state: 'hidden' })
    await walk(page, ['w'], 'Lucky8 betreten')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    await walk(page, ['w'], 'Lucky 7 spielen')
    await page.keyboard.press('e')
    await page.locator('.lucky7-spin').waitFor()
    assert.equal(await page.locator('.lucky7-spin').isDisabled(), true)
    assert.equal(await page.locator('#wager').isDisabled(), true)
    assert.equal(await page.locator('#return').isEnabled(), true)
    assert.match(await page.locator('#wallet-status').textContent(), /wird nicht überschrieben/)
    assert.deepEqual(await page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)),
      [KEY, wallet]), [damage, legacy])
  } finally {
    await app.close()
  }
})

test('Casino Mania books casino shifts per venue and collects only the Club 08 vault', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-shifts-'))
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    await controlShiftTicks(page)
    await area(page, 'street').waitFor({ timeout: 20000 })
    await page.evaluate(() => window.qaShiftTick())
    const fresh = await saved(page)
    assert.equal(fresh.balance, 1000000)
    assert.deepEqual(fresh.clock, { day: 1, phase: 'day', elapsedMs: 3500, canSleep: false })

    const seeded = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 90000, duelBalance: 32100,
        guestBalance: 23400, tycoon: { owned: true } }, (id) => id === 'slots')
      state.plots.push({ id: 'test-plot', venueId: 'test-casino' })
      state.venues.push({ ...state.venues[0], id: 'test-casino', plotId: 'test-plot', vault: 5000, guests: 4 })
      localStorage.setItem(key, JSON.stringify(state))
      return state
    }, KEY)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    await page.evaluate((key) => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailShift) throw new DOMException('QA write failure', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array.length !== 1) return random.call(this, array)
        array[0] = 0xffffffff
        return array
      }
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.qaHidden })
      window.qaHidden = true
      return window.qaShiftTick()
    }, KEY)
    assert.deepEqual(await saved(page), seeded)
    await page.evaluate(() => {
      window.qaHidden = false
      window.qaFailShift = true
      return window.qaShiftTick()
    })
    assert.deepEqual(await saved(page), seeded)
    await page.evaluate(() => {
      window.qaFailShift = false
      return window.qaShiftTick()
    })
    const shifted = await saved(page)
    assert.deepEqual(shifted, { ...seeded, revision: seeded.revision + 1,
      clock: { ...seeded.clock, elapsedMs: 3500 }, venues: [
      { ...seeded.venues[0], guests: 1, vault: 10000, lastNet: 10000,
        lastShift: { venueId: 'club-08', served: [0], net: 10000 } },
      { ...seeded.venues[1], guests: 5, vault: 15000, lastNet: 10000,
        lastShift: { venueId: 'test-casino', served: [0], net: 10000 } },
    ] })

    // A newer external write must not be clobbered by the next shift tick.
    const external = { ...shifted, revision: shifted.revision + 1 }
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(external)])
    await page.evaluate(() => window.qaShiftTick())
    assert.deepEqual(await saved(page), external)
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(shifted)])

    await walk(page, ['s'], 'Privatcasino betreten')
    await page.keyboard.press('e')
    await area(page, 'owner').waitFor()
    await walk(page, ['w'], 'Büro öffnen')
    await page.keyboard.press('e')
    assert.equal(await page.locator('.world-office-stats dd').nth(3).textContent(), '100 Chips')
    const beforeCollect = await page.evaluate((key) => localStorage.getItem(key), KEY)
    await page.evaluate(() => { window.qaFailShift = true })
    await action(page, 'Chips abholen').click()
    assert.match(await page.locator('.world-panel-feedback').textContent(), /nicht gespeichert/)
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), beforeCollect)
    assert.equal(await page.locator('.world-office-stats dd').nth(3).textContent(), '100 Chips')
    await page.evaluate(() => { window.qaFailShift = false })
    await action(page, 'Chips abholen').click()
    const collected = await saved(page)
    assert.equal(collected.revision, shifted.revision + 1)
    assert.equal(collected.balance, 100000)
    assert.equal(collected.duelBalance, seeded.duelBalance)
    assert.equal(collected.guestBalance, seeded.guestBalance)
    assert.deepEqual(collected.venues[0], { ...shifted.venues[0], vault: 0 })
    assert.deepEqual(collected.venues[1], shifted.venues[1])
    assert.equal(collected.collectReceipts.length, 1)
    assert.equal(collected.collectReceipts[0].venueId, 'club-08')
    assert.equal(collected.collectReceipts[0].amount, 10000)
    assert.match(await page.locator('.world-panel-feedback').textContent(), /100 Chips.*abgeholt/)
    await action(page, 'Chips abholen').click()
    assert.match(await page.locator('.world-panel-feedback').textContent(), /Kein Guthaben im Tresor/)
    assert.deepEqual(await saved(page), collected)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.deepEqual(await saved(page), collected)
  } finally {
    await app.close()
  }
})

test('Casino Mania skips shifts while the native window is minimized', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-minimized-shifts-'))
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    await controlShiftTicks(page)
    await area(page, 'street').waitFor()
    const seeded = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 90000, duelBalance: 32100,
        guestBalance: 23400, tycoon: { owned: true } }, (id) => id === 'slots')
      const bytes = JSON.stringify(state)
      localStorage.setItem(key, bytes)
      return bytes
    }, KEY)
    await page.reload()
    await area(page, 'street').waitFor()
    // Some Windows sessions still report the page visible after native minimize.
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { value: false }))
    const window = await app.browserWindow(page)
    assert.equal(await window.evaluate((win) => { win.minimize(); return win.isMinimized() }), true)
    await page.evaluate(() => window.qaShiftTick())
    await page.evaluate(() => window.qaShiftTick())
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), seeded)

    assert.equal(await window.evaluate((win) => { win.restore(); return win.isVisible() && !win.isMinimized() }), true)
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), seeded)
    await page.evaluate(() => window.qaShiftTick())
    const before = JSON.parse(seeded)
    const after = await saved(page)
    assert.equal(after.venues[0].guests, before.venues[0].guests + 1)
    assert.deepEqual(after, { ...before, revision: before.revision + 1,
      clock: { ...before.clock, elapsedMs: 3500 }, venues: after.venues })
  } finally {
    await app.close()
  }
})

test('Casino Mania restores starting chips only for a guest with an exhausted wallet', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-guest-'))
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    await controlShiftTicks(page)
    await area(page, 'street').waitFor({ timeout: 20000 })
    const exhausted = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 99, duelBalance: 40000,
        guestBalance: 32000, history: [{ id: 'slots', label: 'Leer', wager: 100, payout: 0 }] },
      (id) => id === 'slots')
      localStorage.setItem(key, JSON.stringify(state))
      return state
    }, KEY)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    await walk(page, ['w'], 'Lucky8 betreten')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    await walk(page, ['w'], 'Lucky 7 spielen')
    await page.keyboard.press('e')
    const restart = page.locator('#restart-guest')
    await restart.waitFor()
    await page.evaluate((key) => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailRestart) throw new DOMException('QA write failure', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
      window.qaFailRestart = true
    }, KEY)
    await restart.click()
    assert.match(await page.locator('#wallet-status').textContent(), /nicht gespeichert/)
    assert.deepEqual(await saved(page), exhausted)
    await page.evaluate(() => { window.qaFailRestart = false })
    await restart.click()
    await restart.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('#balance').textContent(), '10.000')
    const funded = await saved(page)
    assert.deepEqual(funded, { ...exhausted, balance: 1000000, revision: exhausted.revision + 1 })
    assert.equal(await page.evaluate(() => window.CasinoManiaCity.open().restartGuest()), false)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.deepEqual(await saved(page), funded)

    const owner = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 0, tycoon: { owned: true } },
        (id) => id === 'slots')
      localStorage.setItem(key, JSON.stringify(state))
      return state
    }, KEY)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.equal(await page.evaluate(() => window.CasinoManiaCity.open().restartGuest()), false)
    assert.deepEqual(await saved(page), owner)
  } finally {
    await app.close()
  }
})

test('Casino Mania plays Dice at the public station and on a Club 08 machine', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-dice-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    // Init-script overrides survive every reload: deterministic single-value RNG
    // for Dice rolls and a save gate that fails only the city key on demand.
    await page.addInitScript((key) => {
      const original = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = window.qaDiceRng ?? 0
          return array
        }
        return original.call(this, array)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSave) {
          throw new DOMException('QA write failure', 'QuotaExceededError')
        }
        return setItem.call(this, name, value)
      }
    }, KEY)
    await controlShiftTicks(page)
    await area(page, 'street').waitFor({ timeout: 20000 })

    const seeded = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 2000000, duelBalance: 40000,
        guestBalance: 32000 }, (id) => id === 'slots' || id === 'dice')
      localStorage.setItem(key, JSON.stringify(state))
      return state
    }, KEY)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })

    // Public Dice station inside the 3D Lucky8 hall.
    await walk(page, ['w'], 'Lucky8 betreten')
    assert.equal(await page.locator('.world-prompt-copy p').textContent(), '4 Spiele mit Spielchips · 4 Duelle mit Duellchips')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    assert.equal(await page.locator('.world-guide').textContent(), 'Lucky 7 · Dice · Plinko · Roulette · Coin Clash · Dice Duel · Gold Rush · 21 Blitz')
    await walk(page, ['d', 'w'], 'Dice spielen')
    await page.keyboard.press('e')
    await page.locator('.bounce-dice').waitFor()
    assert.equal(await page.locator('.bounce-dice').getAttribute('aria-label'), 'Dice')
    assert.equal(await page.locator('#station-name').textContent(), 'Dice')
    assert.equal(await page.locator('.bounce-readout-target .bounce-readout-value').textContent(), '< 50')
    assert.equal(await page.locator('.bounce-readout .bounce-readout-value').nth(2).textContent(), 'x1,98')

    // A failed save explains itself and never starts the roll animation.
    await page.evaluate(() => { window.qaFailSave = true })
    await page.locator('.bounce-roll-button').click()
    await page.waitForFunction(
      () => document.getElementById('wallet-status').textContent.includes('nicht gespeichert'))
    assert.equal(await page.locator('.bounce-roll-button').isEnabled(), true)
    assert.deepEqual(await saved(page), seeded)

    // Retry with roll 1 at target 50: exact 1.9796x payout on a 100-chip stake.
    // The click, durable save and in-flight controls are captured synchronously,
    // then the page reloads while the roll animation is still running.
    await page.evaluate(() => { window.qaFailSave = false })
    const { won, inFlight } = await page.locator('.bounce-roll-button').evaluate((button, key) => {
      button.click()
      return {
        won: JSON.parse(localStorage.getItem(key)),
        inFlight: button.disabled && document.getElementById('return').disabled,
      }
    }, KEY)
    assert.equal(inFlight, true)
    assert.equal(won.balance, seeded.balance - 10000 + 19796)
    assert.equal(won.revision, seeded.revision + 1)
    assert.deepEqual(won.history[0], { id: 'dice', wager: 10000, payout: 19796, label: 'Dice unter 50: x1,98' })
    assert.equal(won.duelBalance, seeded.duelBalance)
    assert.equal(won.guestBalance, seeded.guestBalance)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.deepEqual(await saved(page), won)

    // Build Club 08 for exactly 15,000 chips, then install Dice on Stellplatz 2.
    await walk(page, ['s'], 'Bauangebot ansehen')
    await page.keyboard.press('e')
    await buildButton(page).click()
    await action(page, 'Privatcasino betreten').waitFor()
    await page.keyboard.press('e')
    await area(page, 'owner').waitFor()
    await walk(page, ['d', 'w'], 'Stellplatz 2 bebauen')
    await page.keyboard.press('e')
    await page.locator('.world-panel .world-offers').waitFor()
    const offers = await page.locator('.world-panel [data-world-machine]').evaluateAll(
      (buttons) => buttons.map((button) => ({ id: button.dataset.worldMachine, text: button.textContent })))
    assert.deepEqual(offers.map(({ id }) => id), ['slots', 'dice', 'plinko'])
    assert.match(offers[1].text, /Dice/)
    assert.match(offers[2].text, /Plinko/)
    const built = await saved(page)
    assert.equal(built.balance, won.balance - 1500000)
    await page.locator('[data-world-machine="dice"]').click()
    await action(page, 'Dice bauen · 3.300 Chips').click()
    const bought = await saved(page)
    assert.equal(bought.revision, built.revision + 1)
    assert.equal(bought.balance, built.balance - 330000)
    const club = bought.venues.find(({ id }) => id === 'club-08')
    assert.equal(club.slots[0], 'slots')
    assert.equal(club.slots[1], 'dice')

    // The installed Dice machine reuses the same host and shows Dice history.
    await walk(page, ['d', 'w'], 'Dice spielen')
    await page.keyboard.press('e')
    await page.locator('.bounce-dice').waitFor()
    assert.equal(await page.locator('#station-name').textContent(), 'Dice')
    assert.match(await page.locator('#last-round').textContent(), /Dice unter 50: x1,98/)

    // Strict boundary loss: roll 50 against target 50 pays nothing and is recorded.
    await page.evaluate(() => { window.qaDiceRng = Math.ceil(0.49 * 4294967296) })
    const lost = await verifyHeldEnterAfterRound(page, page.locator('.bounce-roll-button'), 'Dice')
    assert.equal(lost.balance, bought.balance - 10000)
    assert.deepEqual(lost.history[0], { id: 'dice', wager: 10000, payout: 0, label: 'Dice verloren bei 50' })
    assert.equal(await page.locator('#return').isEnabled(), true)
    await page.locator('#return').click()
    await area(page, 'owner').waitFor()
    assert.equal(await area(page, 'owner').getAttribute('data-venue-id'), 'club-08')
  } finally {
    await app.close()
  }

  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania plays public Plinko and unlocks the Club 08 machine at Director', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-plinko-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    // Init-script overrides survive every reload: WebGL is stubbed so the real
    // text fallback drives navigation, RNG is deterministic for Plinko paths,
    // and the save gate fails only the city key on demand.
    await page.addInitScript((key) => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return typeof kind === 'string' && kind.includes('webgl') ? null : getContext.call(this, kind, ...args)
      }
      const original = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          const seq = window.qaPlinkoSeq
          if (seq && window.qaPlinkoSeqIndex < seq.length) {
            array[0] = Math.round(seq[window.qaPlinkoSeqIndex++] * 4294967296)
          } else {
            array[0] = window.qaPlinkoRng ?? 0
          }
          return array
        }
        return original.call(this, array)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSave) {
          throw new DOMException('QA write failure', 'QuotaExceededError')
        }
        return setItem.call(this, name, value)
      }
    }, KEY)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor({ timeout: 20000 })

    const seeded = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 1000000, duelBalance: 40000,
        guestBalance: 32000, tycoon: { owned: true, guests: 19 } }, (id) => id === 'slots')
      localStorage.setItem(key, JSON.stringify(state))
      return state
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor({ timeout: 20000 })

    // Public Plinko station through the text fallback: high risk, RNG 0 drops
    // the ball into the outermost right bin for the x16 multiplier.
    await page.locator('[data-world-target="entrance"]').click()
    await area(page, 'casino', 'text').waitFor()
    await page.locator('[data-world-target="plinko"]').click()
    await page.locator('.bounce-plinko').waitFor()
    assert.equal(await page.locator('.bounce-plinko').getAttribute('aria-label'), 'Plinko')
    assert.equal(await page.locator('#station-name').textContent(), 'Plinko')
    await page.locator('[data-risk="hoch"]').click()
    assert.equal(await page.locator('.bounce-odds-pill').textContent(), 'bis zu x16')

    // A failed write explains itself and leaves play and the save untouched.
    await page.evaluate(() => { window.qaFailSave = true })
    await page.locator('.bounce-play-button').click()
    await page.waitForFunction(
      () => document.getElementById('wallet-status').textContent.includes('nicht gespeichert'))
    assert.equal(await page.locator('.bounce-play-button').isEnabled(), true)
    assert.equal(await page.locator('[data-risk="hoch"]').isEnabled(), true)
    assert.deepEqual(await saved(page), seeded)

    // Successful roll: click, durable save and disabled controls in one
    // synchronous snapshot, then reload while the ball animation runs.
    await page.evaluate(() => { window.qaFailSave = false })
    const { won, inFlight } = await page.locator('.bounce-play-button').evaluate((button, key) => {
      button.click()
      return {
        won: JSON.parse(localStorage.getItem(key)),
        inFlight: button.disabled && document.getElementById('return').disabled,
      }
    }, KEY)
    assert.equal(inFlight, true)
    assert.equal(won.balance, seeded.balance - 10000 + 160000)
    assert.equal(won.revision, seeded.revision + 1)
    assert.deepEqual(won.history[0], { id: 'plinko', wager: 10000, payout: 160000, label: 'Plinko-Treffer x16' })
    assert.equal(won.duelBalance, seeded.duelBalance)
    assert.equal(won.guestBalance, seeded.guestBalance)
    await page.reload()
    await area(page, 'street', 'text').waitFor({ timeout: 20000 })
    assert.deepEqual(await saved(page), won)

    // Club 08 is already owned at 19 guests: Plinko stays gated until Director.
    await page.locator('[data-world-target="plot-08"]').click()
    await area(page, 'owner', 'text').waitFor()
    await page.locator('[data-world-target="pad-2"]').click()
    await page.locator('.world-panel .world-offers').waitFor()
    const gated = await page.locator('[data-world-machine="plinko"]').evaluate(
      (button) => ({ disabled: button.disabled, text: button.textContent }))
    assert.equal(gated.disabled, true)
    assert.match(gated.text, /Direktor/)

    // One real shift tick advances the venue from 19 to 20 guests and unlocks it.
    await page.evaluate(() => window.qaShiftTick())
    const shifted = await saved(page)
    assert.equal(shifted.venues.find(({ id }) => id === 'club-08').guests, seeded.venues[0].guests + 1)
    const offer = page.locator('[data-world-machine="plinko"]')
    assert.equal(await offer.isEnabled(), true)
    assert.match(await offer.textContent(), /5\.400/)

    await offer.click()
    await action(page, 'Plinko bauen · 5.400 Chips').click()
    const bought = await saved(page)
    assert.equal(bought.revision, shifted.revision + 1)
    assert.equal(bought.balance, shifted.balance - 540000)
    const club = bought.venues.find(({ id }) => id === 'club-08')
    assert.equal(club.slots[0], 'slots')
    assert.equal(club.slots[1], 'plinko')
    assert.equal(bought.duelBalance, shifted.duelBalance)
    assert.equal(bought.guestBalance, shifted.guestBalance)

    // The installed machine reuses the same host and shows Plinko history.
    await page.locator('[data-world-target="pad-2"]').click()
    await page.locator('.bounce-plinko').waitFor()
    assert.equal(await page.locator('#station-name').textContent(), 'Plinko')
    assert.match(await page.locator('#last-round').textContent(), /Plinko-Treffer x16/)

    // Center-bin total loss at high risk: five right then five left turns
    // land in bin 5, the only x0 slot of the high table.
    await page.locator('[data-risk="hoch"]').click()
    await page.evaluate(() => {
      window.qaPlinkoSeq = [0, 0, 0, 0, 0, 0.75, 0.75, 0.75, 0.75, 0.75]
      window.qaPlinkoSeqIndex = 0
    })
    await page.locator('.bounce-play-button').click()
    await page.waitForFunction(
      () => document.querySelector('.bounce-play-button').textContent === 'Nochmal werfen',
      null, { timeout: 10000 })
    const lost = await saved(page)
    assert.equal(lost.balance, bought.balance - 10000)
    assert.deepEqual(lost.history[0], { id: 'plinko', wager: 10000, payout: 0, label: 'Plinko: Totalverlust' })
    assert.equal(await page.locator('#return').isEnabled(), true)
    await page.locator('#return').click()
    await area(page, 'owner', 'text').waitFor()
    assert.equal(await area(page, 'owner', 'text').getAttribute('data-venue-id'), 'club-08')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.worldTarget), 'pad-2')
  } finally {
    await app.close()
  }

  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania unlocks the last Club 08 pads at CEO and persists a machine on pad 8', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-ceo-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
    const seeded = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 1000000, duelBalance: 32100,
        guestBalance: 23400, tycoon: { owned: true, guests: 59 } }, (id) => id === 'slots')
      localStorage.setItem(key, JSON.stringify(state))
      return state
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    await target('plot-08').click()
    await area(page, 'owner', 'text').waitFor()
    assert.equal(await page.locator('.world-fallback').getByText(/Ab CEO.*60 Besuche/).count(), 3)
    assert.equal(await target('pad-8').count(), 0)
    assert.deepEqual(await saved(page), seeded)

    await page.evaluate(() => window.qaShiftTick())
    const shifted = await saved(page)
    assert.equal(shifted.revision, seeded.revision + 1)
    assert.equal(shifted.venues[0].guests, 60)
    assert.match(await page.locator('.world-progress').textContent(), /CEO.*60 Besuche/)
    for (const id of ['pad-6', 'pad-7', 'pad-8']) assert.ok(await target(id).isEnabled())
    await target('pad-8').click()
    await page.locator('[data-world-machine="dice"]').click()
    await page.getByRole('button', { name: /Dice bauen.*3\.300 Chips/ }).click()
    const bought = await saved(page)
    const slots = [...shifted.venues[0].slots]
    slots[7] = 'dice'
    assert.deepEqual(bought, { ...shifted, revision: shifted.revision + 1, balance: shifted.balance - 330000,
      venues: [{ ...shifted.venues[0], slots }] })

    await page.reload()
    await area(page, 'street', 'text').waitFor()
    await target('plot-08').click()
    await area(page, 'owner', 'text').waitFor()
    await target('pad-8').click()
    await page.locator('.bounce-dice').waitFor()
    await page.locator('#return').click()
    assert.equal(await page.evaluate(() => document.activeElement.dataset.worldTarget), 'pad-8')
    assert.deepEqual(await saved(page), bought)
  } finally {
    await app.close()
  }

  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania plays European Roulette at the public table without a Club 08 machine', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-roulette-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    // Init-script overrides survive every reload: deterministic RNG for the
    // wheel outcome and a save gate that fails only the city key on demand.
    await page.addInitScript((key) => {
      const original = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = window.qaRouletteRng ?? 0
          return array
        }
        return original.call(this, array)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSave) {
          throw new DOMException('QA write failure', 'QuotaExceededError')
        }
        return setItem.call(this, name, value)
      }
    }, KEY)
    await controlShiftTicks(page)
    await area(page, 'street').waitFor({ timeout: 20000 })

    const seeded = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 1000000, duelBalance: 40000,
        guestBalance: 32000, history: [{ id: 'slots', wager: 100, payout: 0, label: 'qa' }] },
      (id) => id === 'slots')
      localStorage.setItem(key, JSON.stringify(state))
      return state
    }, KEY)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.deepEqual(await saved(page), seeded)

    // Public European Roulette table inside the real 3D Lucky8 hall.
    await walk(page, ['w'], 'Lucky8 betreten')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    assert.equal(await page.locator('.world-guide').textContent(), 'Lucky 7 · Dice · Plinko · Roulette · Coin Clash · Dice Duel · Gold Rush · 21 Blitz')
    await walk(page, ['a', 'w'], 'Roulette spielen')
    await page.keyboard.press('e')
    await page.locator('.spin-roulette').waitFor()
    assert.equal(await page.locator('#station-name').textContent(), 'Roulette')
    assert.equal(await page.locator('.spin-wheel-canvas').getAttribute('aria-label'), 'Europäisches Roulette-Rad')
    assert.equal(await page.locator('.spin-number-select').isEnabled(), true)
    assert.equal(await page.locator('.spin-spin-button').isEnabled(), true)

    // Failed write on the default Rot bet: explained, controls live, save untouched.
    await page.evaluate(() => { window.qaFailSave = true })
    await page.locator('.spin-spin-button').click()
    await page.waitForFunction(
      () => document.getElementById('wallet-status').textContent.includes('nicht gespeichert'))
    assert.equal(await page.locator('.spin-spin-button').isEnabled(), true)
    assert.equal(await page.locator('#return').isEnabled(), true)
    assert.deepEqual(await saved(page), seeded)

    // Straight-up zero with RNG 0: 36x on a 100-chip stake, persisted before the
    // wheel animation ends; the reload lands mid-spin with the save already durable.
    await page.locator('.spin-number-select').selectOption('0')
    await page.evaluate(() => { window.qaFailSave = false })
    const { won, inFlight } = await page.locator('.spin-spin-button').evaluate((button, key) => {
      button.click()
      return {
        won: JSON.parse(localStorage.getItem(key)),
        inFlight: button.disabled && document.getElementById('return').disabled,
      }
    }, KEY)
    assert.equal(inFlight, true)
    assert.equal(won.balance, seeded.balance - 10000 + 360000)
    assert.equal(won.revision, seeded.revision + 1)
    assert.deepEqual(won.history[0], { id: 'roulette', wager: 10000, payout: 360000, label: '0 Grün' })
    assert.deepEqual(won.history[1], seeded.history[0])
    assert.equal(won.duelBalance, seeded.duelBalance)
    assert.equal(won.guestBalance, seeded.guestBalance)
    await page.reload()
    await area(page, 'street').waitFor({ timeout: 20000 })
    assert.deepEqual(await saved(page), won)

    // Avatar sampling for the final return check, installed after this reload.
    await page.evaluate(() => {
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find((child) => child.isGroup)
        if (avatar) window.qaAvatar = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
    })

    // Back into the hall for an even-money bet that loses to the zero.
    await walk(page, ['w'], 'Lucky8 betreten')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    await walk(page, ['a', 'w'], 'Roulette spielen')
    const beforeLoss = await page.evaluate(() => window.qaAvatar)
    await page.keyboard.press('e')
    await page.locator('.spin-roulette').waitFor()
    await page.locator('button[data-spin-value="even"]').click()
    const lost = await verifyHeldEnterAfterRound(page, page.locator('.spin-spin-button'), 'Roulette')
    assert.equal(await page.locator('.spin-result-badge').textContent(), '0 Grün')
    assert.equal(lost.balance, won.balance - 10000)
    assert.equal(lost.revision, won.revision + 1)
    assert.deepEqual(lost.history[0], { id: 'roulette', wager: 10000, payout: 0, label: '0 Grün' })
    assert.deepEqual(lost.history[1], won.history[0])
    assert.equal(lost.history[2].id, 'slots')
    assert.equal(lost.duelBalance, won.duelBalance)
    assert.equal(lost.guestBalance, won.guestBalance)
    assert.equal(await page.locator('#return').isEnabled(), true)
    await page.locator('#return').click()
    await area(page, 'casino').waitFor()
    await page.waitForFunction(([x, z]) => {
      const avatar = window.qaAvatar
      return avatar && Math.abs(avatar[0] - x) < 1e-6 && Math.abs(avatar[1] - z) < 1e-6
    }, beforeLoss)
    assert.deepEqual(await page.evaluate(() => window.qaAvatar), beforeLoss)
    assert.equal(await page.locator('.spin-roulette').count(), 0)
  } finally {
    await app.close()
  }

  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania keeps station controls in view at 150 percent zoom', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-narrow-controls-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    const window = await app.browserWindow(page)
    assert.deepEqual(await window.evaluate((win) => {
      win.setSize(360, 480)
      win.webContents.setZoomFactor(1.5)
      return [win.getSize(), win.webContents.getZoomFactor()]
    }), [[360, 480], 1.5])
    await area(page, 'street', 'text').waitFor()
    const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
    await target('entrance').press('Enter')
    await area(page, 'casino', 'text').waitFor()
    const stations = [
      ['slots', '.lucky7-spin'], ['dice', '.bounce-roll-button'],
      ['plinko', '.bounce-play-button'], ['roulette', '.spin-spin-button'],
      ['coin', '[data-coin-side="0"]'], ['duel', '[data-dice-move="0"]'],
      ['gold', '[data-gold-move="0"]'], ['blitz', '[data-blitz-deal]'],
    ]
    for (const [id, primary] of stations) {
      await target(id).press('Enter')
      await page.locator(primary).waitFor()
      if (id === 'plinko') {
        const fits = () => {
          const canvas = document.querySelector('.bounce-plinko-canvas')
          const board = canvas.parentElement
          const rect = canvas.getBoundingClientRect()
          const dpr = Math.min(2, devicePixelRatio || 1)
          return Math.abs(rect.width - board.clientWidth) < 1
            && Math.abs(rect.height - board.clientHeight) < 1
            && canvas.width === Math.round(board.clientWidth * dpr)
            && canvas.height === Math.round(board.clientHeight * dpr)
        }
        assert.ok(await page.evaluate(fits), 'Plinko canvas must fit the narrow board without clipping')
        const canvas = page.locator('.bounce-plinko-canvas')
        const narrow = await canvas.evaluate((node) => node.width)
        await window.evaluate((win) => win.setSize(800, 600))
        await page.waitForFunction((width) => document.querySelector('.bounce-plinko-canvas').width > width, narrow)
        assert.ok(await page.evaluate(fits), 'Plinko canvas must remain fitted after widening the window')
        await window.evaluate((win) => win.setSize(360, 480))
        await page.waitForFunction((width) => document.querySelector('.bounce-plinko-canvas').width === width, narrow)
        assert.ok(await page.evaluate(fits), 'Plinko canvas must fit again after narrowing the window')
      }
      if (id === 'roulette') {
        const wheelSize = () => {
          const canvas = document.querySelector('.spin-wheel-canvas')
          const { width, height } = canvas.getBoundingClientRect()
          const dpr = Math.min(2, devicePixelRatio || 1)
          return { width, height, bufferWidth: canvas.width, bufferHeight: canvas.height, dpr }
        }
        const fits = ({ width, height, bufferWidth, bufferHeight, dpr }) =>
          bufferWidth === Math.round(Math.round(width) * dpr)
          && bufferHeight === Math.round(Math.round(height) * dpr)
        const narrow = await page.evaluate(wheelSize)
        assert.ok(narrow.width < 260 && fits(narrow), `Roulette must not stretch its narrow wheel (${JSON.stringify(narrow)})`)
        await window.evaluate((win) => win.setSize(800, 600))
        await page.waitForFunction((width) => document.querySelector('.spin-wheel-canvas').width > width, narrow.bufferWidth)
        const wide = await page.evaluate(wheelSize)
        assert.ok(wide.width >= 260 && fits(wide), `Roulette wheel must fit after widening (${JSON.stringify(wide)})`)
        await window.evaluate((win) => win.setSize(360, 480))
        await page.waitForFunction((width) => document.querySelector('.spin-wheel-canvas').width === width, narrow.bufferWidth)
        assert.deepEqual(await page.evaluate(wheelSize), narrow)
      }
      assert.equal(await page.evaluate(() => document.activeElement.id), 'return')
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => document.activeElement.id), 'wager')
      const rouletteControls = []
      let reached = false
      for (let i = 0; i < 12 && !reached; i++) {
        await page.keyboard.press('Tab')
        reached = await page.evaluate((selector) => document.activeElement.matches(selector), primary)
        if (id === 'roulette' && !reached) {
          const focus = await page.evaluate(() => {
            const active = document.activeElement
            if (!active.matches('.spin-choice, .spin-number-select')) return null
            const style = getComputedStyle(active)
            return { name: active.dataset.spinValue || 'number', visible: active.matches(':focus-visible')
              && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 }
          })
          assert.ok(focus?.visible, `Roulette ${focus?.name || 'control'} must show a keyboard focus outline`)
          rouletteControls.push(focus.name)
        }
      }
      assert.ok(reached, `${id}: primary action is keyboard reachable`)
      if (id === 'roulette') assert.deepEqual(rouletteControls, ['red', 'black', 'even', 'odd', 'number'])
      const layout = await page.evaluate(() => {
        const width = document.documentElement.clientWidth
        const { left, right } = document.activeElement.getBoundingClientRect()
        return { width, scrollWidth: document.documentElement.scrollWidth, left, right }
      })
      assert.ok(layout.scrollWidth <= layout.width && layout.left >= 0 && layout.right <= layout.width,
        `${id}: controls must fit without horizontal scrolling (${JSON.stringify(layout)})`)
      await page.locator('#return').press('Enter')
      await area(page, 'casino', 'text').waitFor()
      assert.equal(await page.evaluate(() => document.activeElement.dataset.worldTarget), id)
    }
    assert.equal(await saved(page), null)
    await target('blitz').press('Enter')
    const deal = page.locator('[data-blitz-deal]')
    const hands = page.locator('[data-blitz-cards]')
    const hold = page.locator('[data-blitz-move="0"]')
    const draw = page.locator('[data-blitz-move="1"]')
    const result = page.locator('#last-round')
    const assertBlitzFits = async (locator, focused = false) => {
      assert.equal(await locator.isVisible(), true)
      const layout = await locator.evaluate((node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect()
        const { clientWidth, clientHeight, scrollWidth } = document.documentElement
        return { left, right, top, bottom, clientWidth, clientHeight, scrollWidth, focused: node === document.activeElement }
      })
      assert.ok(layout.scrollWidth <= layout.clientWidth && layout.left >= 0 && layout.right <= layout.clientWidth,
        `21 Blitz must fit without horizontal scrolling (${JSON.stringify(layout)})`)
      if (focused) {
        assert.ok(layout.focused && layout.top >= 0 && layout.bottom <= layout.clientHeight,
          `21 Blitz must scroll the focused button into view (${JSON.stringify(layout)})`)
      }
    }
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab')
    assert.equal(await deal.evaluate((button) => button === document.activeElement), true)
    await page.keyboard.press('Enter')
    await assertBlitzFits(hands)
    await assertBlitzFits(hold, true)
    assert.equal(await saved(page), null)
    await page.keyboard.press('Tab')
    await assertBlitzFits(draw, true)
    await page.keyboard.press('Enter')
    await assertBlitzFits(deal, true)
    await assertBlitzFits(result)
    assert.equal(await hands.isVisible(), false)
    const settled = await saved(page)
    assert.deepEqual([settled.revision, settled.balance, settled.history.length], [1, 1000000, 1])
    assert.equal(settled.history[0].id, 'blitz')
    assert.ok((await result.textContent()).includes(settled.history[0].label))
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania shows only the game and explains the controls at the start', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-game-view-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street').waitFor()
    const window = await app.browserWindow(page)
    const intro = page.locator('.world-intro')
    const prompt = page.locator('.world-prompt')
    const shot = async (name) => {
      if (!process.env.PHANTOS_SHOTS) return
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(process.env.PHANTOS_SHOTS, `${name}.png`) })
    }

    // The controls are explained first and fit every window; Enter starts the game.
    await intro.waitFor()
    assert.deepEqual(await intro.locator('div:visible dt').allInnerTexts().then((keys) => keys.map((key) => key.replace(/\s/g, ''))),
      ['WASD', 'E', 'Esc', 'H'])
    for (const [width, height] of [[360, 480], [1100, 760]]) {
      await window.evaluate((win, size) => win.setSize(...size), [width, height])
      await page.waitForFunction((limit) => Math.abs(innerWidth - limit) < 40, width)
      assert.ok(await intro.evaluate((node) => {
        const { left, top, right, bottom } = node.getBoundingClientRect()
        return left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight
      }), `The introduction fits ${width}x${height}`)
      await shot(`01-intro-${width}`)
    }
    await page.keyboard.press('Enter')
    assert.equal(await intro.isVisible(), false)
    assert.equal(await page.locator('.world-stage').evaluate((node) => node === document.activeElement), true)

    // Only the running world, the time and the chips remain on screen.
    const view = await page.evaluate(() => {
      const canvas = document.querySelector('.world-canvas').getBoundingClientRect()
      const shown = (selector) => {
        const node = document.querySelector(selector)
        const { width, height } = node.getBoundingClientRect()
        return width > 1 && height > 1 && getComputedStyle(node).visibility === 'visible'
      }
      return {
        full: canvas.left === 0 && canvas.top === 0 && canvas.width === innerWidth && canvas.height === innerHeight,
        scrolls: document.documentElement.scrollHeight > innerHeight,
        hud: ['.world-clock', '.world-wallet'].map(shown),
        rest: ['.world-kicker', '#lucky-world-title', '.world-guide', '.world-stage-badge', '.world-help',
          '.world-dpad', '.world-progress', '.world-prompt'].map(shown),
      }
    })
    assert.deepEqual(view, { full: true, scrolls: false, hud: [true, true], rest: Array(8).fill(false) })
    await shot('02-street')

    // H brings the controls back; Escape or walking closes them again.
    await page.keyboard.press('h')
    assert.equal(await intro.isVisible(), true)
    await page.keyboard.press('Escape')
    assert.equal(await intro.isVisible(), false)
    await page.keyboard.press('h')
    await walk(page, ['w'], 'Lucky8 betreten')
    assert.equal(await intro.isVisible(), false)
    assert.equal(await prompt.isVisible(), true)
    await shot('03-prompt')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    await shot('04-casino')

    // A game shows its own name, and returning to the city does not repeat the introduction.
    await walk(page, ['w'], 'Lucky 7 spielen')
    await page.keyboard.press('e')
    await page.locator('.lucky7-spin').waitFor()
    assert.equal(await page.locator('#game h1').textContent(), 'Lucky 7')
    await shot('05-lucky7')
    await page.locator('#return').click()
    await area(page, 'casino').waitFor()
    assert.equal(await intro.isVisible(), false)
    assert.equal(await saved(page), null, 'Reading the controls never writes a save')
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania keeps 3D interaction controls readable in a narrow window', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-narrow-world-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street').waitFor()
    const window = await app.browserWindow(page)
    assert.deepEqual(await window.evaluate((win) => {
      win.setSize(360, 480)
      win.webContents.setZoomFactor(1.5)
      return [win.getSize(), win.webContents.getZoomFactor()]
    }), [[360, 480], 1.5])
    const stage = page.locator('.world-stage')
    const interact = page.locator('[data-world-interact]')
    await stage.focus()
    await walk(page, ['w'], 'Lucky8 betreten')
    assert.equal(await page.locator('.world-prompt-copy p').textContent(), '4 Spiele mit Spielchips · 4 Duelle mit Duellchips')
    const layout = () => page.locator('.world-command').evaluate((command) => {
      const box = (selector) => {
        const rect = command.querySelector(selector).getBoundingClientRect()
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width }
      }
      return { width: innerWidth, height: innerHeight, page: document.documentElement.scrollWidth,
        prompt: box('.world-prompt'), copy: box('.world-prompt-copy'), button: box('.world-interact') }
    })
    const narrow = await layout()
    const fits = ({ width, height, page: scroll, prompt }) => prompt.left >= 0 && prompt.right <= width
      && prompt.top >= 0 && prompt.bottom <= height && scroll <= width
    assert.ok(fits(narrow) && narrow.button.top >= narrow.copy.bottom - 1 && narrow.button.width >= 100,
      `Narrow interaction must fit inside the game view (${JSON.stringify(narrow)})`)
    await window.evaluate((win) => win.setSize(800, 600))
    await page.waitForFunction(() => !matchMedia('(max-width: 320px)').matches)
    const wide = await layout()
    assert.ok(fits(wide) && wide.button.left >= wide.copy.right - 1,
      `Wide interaction must keep its button alongside the text (${JSON.stringify(wide)})`)
    await window.evaluate((win) => win.setSize(360, 480))
    await page.waitForFunction(() => matchMedia('(max-width: 320px)').matches)
    await interact.click()
    await area(page, 'casino').waitFor()
    assert.equal(await saved(page), null)
    await page.locator('.world-stage canvas').evaluate((canvas) => {
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      const extension = gl?.getExtension('WEBGL_lose_context')
      if (!extension) throw new Error('The WebGL context loss extension is required for this test')
      canvas.addEventListener('webglcontextlost', (event) => { window.qaTrustedContextLoss = event.isTrusted }, { once: true })
      extension.loseContext()
    })
    await page.waitForFunction(() => window.qaTrustedContextLoss === true, null, { timeout: 10000 })
    const fallback = area(page, 'casino', 'text')
    await fallback.waitFor()
    const heading = fallback.locator('.world-fallback h2')
    assert.equal(await heading.evaluate((node) => node === document.activeElement), true)
    assert.equal(await saved(page), null)

    const blitz = fallback.locator('[data-world-target="blitz"]')
    const blitzFocused = () => blitz.evaluate((node) => node === document.activeElement)
    for (let i = 0; i < 12 && !await blitzFocused(); i++) await page.keyboard.press('Tab')
    assert.equal(await blitzFocused(), true, 'Tab must reach 21 Blitz after losing WebGL')
    await page.keyboard.press('Enter')
    await action(page, 'Karten geben').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.id), 'return')
    await page.keyboard.press('Enter')
    const casino = page.locator('#city-world [data-area="casino"]')
    await casino.waitFor()
    const renderer = await casino.getAttribute('data-renderer')
    assert.ok(['webgl', 'text'].includes(renderer))
    const resumed = casino.locator(renderer === 'webgl' ? '.world-stage' : '[data-world-target="blitz"]')
    assert.equal(await resumed.evaluate((node) => node === document.activeElement), true)
    assert.equal(await saved(page), null)
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania keeps the text target focused after buying Club 08 and a machine', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-build-focus-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    const window = await app.browserWindow(page)
    assert.deepEqual(await window.evaluate((win) => {
      win.setSize(360, 480)
      win.webContents.setZoomFactor(1.5)
      return [win.getSize(), win.webContents.getZoomFactor()]
    }), [[360, 480], 1.5])
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 2000000 }, (id) => id === 'slots')
      localStorage.setItem(key, JSON.stringify(state))
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
    const focused = () => page.evaluate(() => document.activeElement.dataset.worldTarget)
    const dialog = page.locator('.world-panel[open]')
    async function assertPanelFits(name) {
      const layout = await dialog.evaluate((panel) => {
        const rect = panel.getBoundingClientRect()
        const left = rect.left + panel.clientLeft
        const right = left + panel.clientWidth
        const viewport = document.documentElement
        const clipped = [...panel.querySelectorAll('button')].filter((button) => {
          const bounds = button.getBoundingClientRect()
          return bounds.left < left - 1 || bounds.right > right + 1
            || button.scrollWidth > button.clientWidth + 1
        }).map((button) => button.textContent)
        return { viewport: viewport.clientWidth, document: viewport.scrollWidth,
          panel: panel.clientWidth, panelScroll: panel.scrollWidth, left: rect.left, right: rect.right, clipped }
      })
      assert.ok(layout.left >= 0 && layout.right <= layout.viewport
        && layout.document <= layout.viewport && layout.panelScroll <= layout.panel
        && layout.clipped.length === 0, `${name} must fit horizontally (${JSON.stringify(layout)})`)
    }
    async function tabTo(selector) {
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press('Tab')
        if (await page.evaluate((target) => document.activeElement.matches(target), selector)) return
      }
      assert.fail(`Could not tab to ${selector}`)
    }
    await target('plot-08').press('Enter')
    await assertPanelFits('Club purchase')
    await tabTo('.world-panel-actions button')
    await page.keyboard.press('Enter')
    assert.equal(await focused(), 'plot-08')
    await page.keyboard.press('Enter')
    await area(page, 'owner', 'text').waitFor()
    await target('pad-2').press('Enter')
    await assertPanelFits('Machine offers')
    await tabTo('[data-world-machine="dice"]')
    await page.keyboard.press('Enter')
    await assertPanelFits('Machine purchase')
    await tabTo('.world-panel-actions button')
    await page.keyboard.press('Enter')
    assert.equal(await focused(), 'pad-2')
    const bought = await saved(page)
    assert.equal(bought.balance, 170000)
    assert.deepEqual(bought.venues[0].slots.slice(0, 2), ['slots', 'dice'])
    await page.keyboard.press('Enter')
    await page.locator('.bounce-dice').waitFor()
    assert.deepEqual(await saved(page), bought)
    await page.locator('#return').press('Enter')
    await area(page, 'owner', 'text').waitFor()
    await target('office').press('Enter')
    await assertPanelFits('Office')
    await tabTo('.world-panel-actions button:nth-child(2)')
    await pressAndRepeatEnter(page, action(page, 'Mitarbeiter einstellen'))
    assert.equal(await dialog.locator('h2').textContent(), 'Mitarbeiter einstellen', 'Held Enter must not confirm hiring')
    assert.deepEqual(await saved(page), bought)
    await assertPanelFits('Staff offer')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await focused(), 'office')
    assert.deepEqual(await saved(page), bought)
    await target('office').press('Enter')
    await action(page, 'Mitarbeiter einstellen').press('Enter')
    await pressAndRepeatEnter(page, action(page, 'Mitarbeiter einstellen · 1.300 Chips'))
    assert.equal(await dialog.locator('h2').textContent(), 'Büro', 'Held Enter after hiring must not close the office')
    assert.equal(await dialog.locator('.world-close').evaluate((button) => button === document.activeElement), true)
    const hired = await saved(page)
    assert.deepEqual(hired, { ...bought, revision: bought.revision + 1, balance: bought.balance - 130000,
      venues: [{ ...bought.venues[0], staff: [{ role: 'legacy', count: 1 }] }] })
  } finally {
    await app.close()
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
})

test('Casino Mania shows the missing play chips for Club 08 offers in Windows', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-shortfall-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  const target = (page, id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  const dialog = (page) => page.locator('.world-panel[open]')
  const hint = (page) => dialog(page).locator('.world-panel-hint').textContent()
  async function assertPanelFits(page, name) {
    const layout = await dialog(page).evaluate((panel) => {
      const rect = panel.getBoundingClientRect()
      const left = rect.left + panel.clientLeft
      const right = left + panel.clientWidth
      const viewport = document.documentElement
      const clipped = [...panel.querySelectorAll('button')].filter((button) => {
        const bounds = button.getBoundingClientRect()
        return bounds.left < left - 1 || bounds.right > right + 1
          || button.scrollWidth > button.clientWidth + 1
      }).map((button) => button.textContent)
      return { viewport: viewport.clientWidth, document: viewport.scrollWidth,
        panel: panel.clientWidth, panelScroll: panel.scrollWidth, left: rect.left, right: rect.right, clipped }
    })
    assert.ok(layout.left >= 0 && layout.right <= layout.viewport
      && layout.document <= layout.viewport && layout.panelScroll <= layout.panel
      && layout.clipped.length === 0, `${name} must fit horizontally (${JSON.stringify(layout)})`)
  }
  async function seed(page, save) {
    await page.evaluate(({ key, save }) => {
      const state = window.Lucky8Save.migrateV1(save, () => true)
      localStorage.setItem(key, JSON.stringify(state))
    }, { key: KEY, save })
    await page.reload()
    await area(page, 'street', 'text').waitFor()
  }
  let hired
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    const window = await app.browserWindow(page)
    await window.evaluate((win) => {
      win.setSize(360, 480)
      win.webContents.setZoomFactor(1.5)
    })
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()

    await seed(page, { balance: 1499999, duelBalance: 2000000, guestBalance: 3000000 })
    const penniless = await saved(page)
    await target(page, 'plot-08').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Club 08 bauen')
    assert.equal(await buildButton(page).isDisabled(), true)
    assert.match(await hint(page), /Dir fehlen 0,01 Chips/)
    await assertPanelFits(page, 'Club offer')
    assert.deepEqual(await saved(page), penniless)
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'hidden' })

    await seed(page, { balance: 100000, duelBalance: 2000000, guestBalance: 3000000,
      tycoon: { owned: true, slots: ['slots'], guests: 0 } })
    const owned = await saved(page)
    await target(page, 'plot-08').press('Enter')
    await area(page, 'owner', 'text').waitFor()
    await target(page, 'pad-2').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Stellplatz 2 bebauen')
    await dialog(page).locator('[data-world-machine="dice"]').press('Enter')
    const purchase = dialog(page).locator('.world-panel-actions button').first()
    assert.match(await purchase.textContent(), /Dice bauen · 3\.300 Chips/)
    assert.equal(await purchase.isDisabled(), true)
    assert.match(await hint(page), /Dir fehlen 2\.300 Chips/)
    await assertPanelFits(page, 'Machine offer')
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'hidden' })
    assert.deepEqual(await saved(page), owned)
    await target(page, 'office').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Büro')
    await action(page, 'Mitarbeiter einstellen').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Mitarbeiter einstellen')
    const hire = dialog(page).locator('.world-panel-actions button').first()
    const back = action(page, 'Zurück zum Büro')
    assert.match(await hire.textContent(), /Mitarbeiter einstellen · 1\.300 Chips/)
    assert.equal(await hire.isDisabled(), true)
    assert.match(await hint(page), /Dir fehlen 300 Chips/)
    assert.equal(await back.evaluate((node) => node === document.activeElement), true)
    await assertPanelFits(page, 'Staff offer')
    assert.deepEqual(await saved(page), owned)
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'hidden' })

    await seed(page, { balance: 130000, duelBalance: 2000000, guestBalance: 3000000,
      tycoon: { owned: true, slots: ['slots'], guests: 0 } })
    const exact = await saved(page)
    await target(page, 'plot-08').press('Enter')
    await area(page, 'owner', 'text').waitFor()
    await target(page, 'office').press('Enter')
    await action(page, 'Mitarbeiter einstellen').press('Enter')
    await pressAndRepeatEnter(page, action(page, 'Mitarbeiter einstellen · 1.300 Chips'))
    assert.equal(await dialog(page).locator('h2').textContent(), 'Büro', 'Held Enter must not confirm hiring twice')
    hired = await saved(page)
    assert.deepEqual(hired, { ...exact, revision: exact.revision + 1, balance: 0,
      venues: [{ ...exact.venues[0], staff: [{ role: 'legacy', count: 1 }] }] })
  } finally {
    await app.close()
  }

  const relaunch = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await relaunch.firstWindow()
    watch(page, remote, errors)
    await relaunch.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    assert.deepEqual(await saved(page), hired)
    await target(page, 'plot-08').press('Enter')
    await area(page, 'owner', 'text').waitFor()
    await target(page, 'office').press('Enter')
    await action(page, 'Mitarbeiter einstellen').press('Enter')
    assert.match(await hint(page), /Dir fehlen 2\.000 Chips/)
  } finally {
    await relaunch.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania sells the Club 08 bed once and sleeps in it at night in Windows', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-bed-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  const target = (page, id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  const dialog = (page) => page.locator('.world-panel[open]')
  const hint = (page) => dialog(page).locator('.world-panel-hint').textContent()
  async function seed(page, save, clock) {
    await page.evaluate(({ key, save, clock }) => {
      const state = window.Lucky8Save.migrateV1(save, () => true)
      state.clock = clock
      localStorage.setItem(key, JSON.stringify(state))
    }, { key: KEY, save, clock })
    await page.reload()
    await area(page, 'street', 'text').waitFor()
  }
  let morning
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()

    // An owned Club 08 at night with 4,999.99 chips: the offer names the missing chip.
    await seed(page, { balance: 499999, duelBalance: 2000000, guestBalance: 3000000,
      tycoon: { owned: true, slots: ['slots'], guests: 0 },
      history: [{ id: 'slots', label: 'QA', wager: 100, payout: 0 }] },
      { day: 1, phase: 'night', elapsedMs: 900000, canSleep: true })
    const seeded = await saved(page)
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 1 · 22:00 Uhr · Nacht')
    await target(page, 'plot-08').press('Enter')
    await area(page, 'owner', 'text').waitFor()
    assert.equal(await target(page, 'bed').count(), 0)
    await target(page, 'office').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Büro')
    await action(page, 'Bett kaufen').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Bett kaufen')
    const buy = action(page, 'Bett kaufen · 5.000 Chips')
    assert.equal(await buy.isDisabled(), true)
    assert.match(await hint(page), /Dir fehlen 0,01 Chips/)
    assert.deepEqual(await saved(page), seeded)

    // Exactly 5,000 chips enables the confirmation; the first write is forced to fail.
    await page.evaluate((key) => {
      const state = JSON.parse(localStorage.getItem(key))
      state.balance = 500000
      localStorage.setItem(key, JSON.stringify(state))
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    await target(page, 'plot-08').press('Enter')
    await area(page, 'owner', 'text').waitFor()
    await target(page, 'office').press('Enter')
    await action(page, 'Bett kaufen').press('Enter')
    const funded = await saved(page)
    assert.equal(await buy.isEnabled(), true)
    await page.evaluate((key) => {
      window.qaRejectBed = true
      window.qaBedWrites = 0
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          window.qaBedWrites++
          if (window.qaRejectBed) throw new DOMException('QA write failure', 'QuotaExceededError')
        }
        return setItem.call(this, name, value)
      }
    }, KEY)
    await buy.press('Enter')
    assert.deepEqual(await saved(page), funded)
    assert.equal(await page.evaluate(() => window.qaBedWrites), 1)
    assert.match(await dialog(page).locator('.world-panel-feedback').textContent(), /nicht gespeichert/)
    await page.evaluate(() => { window.qaRejectBed = false })
    await pressAndRepeatEnter(page, buy)
    const purchased = await saved(page)
    assert.deepEqual(purchased, { ...funded, revision: funded.revision + 1, balance: 0,
      venues: funded.venues.map((venue) => venue.id === 'club-08' ? { ...venue, bed: true } : venue) })
    assert.equal(await page.evaluate(() => window.qaBedWrites), 2)
    assert.equal(purchased.duelBalance, seeded.duelBalance)
    assert.equal(purchased.guestBalance, seeded.guestBalance)
    assert.deepEqual(purchased.history, seeded.history)

    // The office now lists the owned bed and keeps doing so after a reopen.
    if (await dialog(page).count() === 0) await target(page, 'office').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Büro')
    const ownedButton = action(page, 'Bett vorhanden')
    assert.equal(await ownedButton.isDisabled(), true)
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'hidden' })
    await target(page, 'office').press('Enter')
    assert.equal(await ownedButton.isDisabled(), true)
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'hidden' })

    // Held Enter on the bed's text target sleeps exactly once until morning.
    const bed = target(page, 'bed')
    assert.equal(await bed.textContent(), 'Hier schlafen')
    await pressAndRepeatEnter(page, bed)
    morning = await saved(page)
    assert.deepEqual(morning, { ...purchased, revision: purchased.revision + 1,
      clock: { day: 2, phase: 'day', elapsedMs: 0, canSleep: false } })
    assert.equal(morning.duelBalance, purchased.duelBalance)
    assert.equal(morning.guestBalance, purchased.guestBalance)
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 2 · 06:00 Uhr')
    assert.equal(await page.locator('.world-feedback').textContent(), 'Guten Morgen! Tag 2 beginnt.')
    assert.equal(await target(page, 'bed').count(), 0, 'Sleeping is unavailable during the day')
  } finally {
    await app.close()
  }

  const relaunch = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await relaunch.firstWindow()
    watch(page, remote, errors)
    await relaunch.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    assert.deepEqual(await saved(page), morning)
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 2 · 06:00 Uhr')
    await target(page, 'plot-08').press('Enter')
    await area(page, 'owner', 'text').waitFor()
    assert.equal(await target(page, 'bed').count(), 0)
    await target(page, 'office').press('Enter')
    assert.equal(await action(page, 'Bett vorhanden').isDisabled(), true)
  } finally {
    await relaunch.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania runs a fifteen-minute day and sleeps in a street corner in Windows', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-day-night-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  const target = (page, id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  let day2
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    const clockLine = page.locator('.world-clock')

    // A fresh game starts on the morning of day 1 with locked sleep corners.
    assert.equal(await clockLine.textContent(), 'Tag 1 · 06:00 Uhr')
    assert.equal(await target(page, 'corner-west').count(), 0)
    assert.equal(await target(page, 'corner-south').count(), 0)

    // One shift tick writes exactly one revision carrying only the clock.
    await page.evaluate(() => window.qaShiftTick())
    const morning = await saved(page)
    assert.equal(morning.revision, 1)
    assert.equal(morning.balance, 1000000)
    assert.deepEqual(morning.history, [])
    assert.deepEqual(morning.clock, { day: 1, phase: 'day', elapsedMs: 3500, canSleep: false })

    await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 1000000 }, () => true)
      state.clock = { day: 1, phase: 'day', elapsedMs: 896500, canSleep: false }
      localStorage.setItem(key, JSON.stringify(state))
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    assert.equal(await clockLine.textContent(), 'Tag 1 · 21:50 Uhr')

    // The next tick caps the day at night and unlocks both corners.
    await page.evaluate(() => window.qaShiftTick())
    const night = await saved(page)
    assert.equal(night.clock.phase, 'night')
    assert.equal(night.clock.elapsedMs, 900000)
    assert.equal(night.clock.canSleep, true)
    assert.equal(await clockLine.textContent(), 'Tag 1 · 22:00 Uhr · Nacht')
    assert.equal(await target(page, 'corner-west').textContent(), 'Hier schlafen')
    assert.equal(await target(page, 'corner-south').textContent(), 'Hier schlafen')

    // A full night never advances further.
    await page.evaluate(() => window.qaShiftTick())
    assert.deepEqual(await saved(page), night)

    // The save host rejects invalid corners and a bed the player has not unlocked.
    const elsewhere = await page.evaluate((revision) => ['office', 'corner-north', 'bed:club-08'].map((placeId) =>
      window.CasinoManiaCity.open().dispatch({ type: 'sleep', commandId: `qa-${placeId}`,
        expectedRevision: revision, payload: { placeId } })), night.revision)
    assert.deepEqual(elsewhere.map(({ ok, error }) => [ok, error]), Array(3).fill([false, 'INVALID_PLACE']))
    assert.deepEqual(await saved(page), night)

    // Held Enter sleeps exactly once into the next morning.
    await pressAndRepeatEnter(page, target(page, 'corner-west'))
    day2 = await saved(page)
    assert.deepEqual(day2, { ...night, revision: night.revision + 1,
      clock: { day: 2, phase: 'day', elapsedMs: 0, canSleep: false } })
    assert.equal(await clockLine.textContent(), 'Tag 2 · 06:00 Uhr')
    assert.equal(await target(page, 'corner-west').count(), 0)
    assert.equal(await page.locator('.world-feedback').textContent(), 'Guten Morgen! Tag 2 beginnt.')
  } finally {
    await app.close()
  }

  const relaunch = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await relaunch.firstWindow()
    watch(page, remote, errors)
    await relaunch.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    assert.deepEqual(await saved(page), day2)
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 2 · 06:00 Uhr')
  } finally {
    await relaunch.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania keeps the Club 08 bed after a full Windows restart', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-club-bed-'))
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const remote = []
  const errors = []
  const target = (page, id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  const app = await _electron.launch({ executablePath: EXE, args })
  let purchased
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({
        balance: 500000, duelBalance: 2000000, guestBalance: 3000000, tycoon: { owned: true },
      }, () => true)
      state.clock = { day: 4, elapsedMs: 900000 }
      localStorage.setItem(key, JSON.stringify(state))
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    const before = await saved(page)
    await target(page, 'plot-08').press('Enter')
    assert.equal(await target(page, 'bed').count(), 0)
    await target(page, 'office').press('Enter')
    await action(page, 'Bett kaufen').press('Enter')
    await pressAndRepeatEnter(page, action(page, 'Bett kaufen · 5.000 Chips'))
    purchased = await saved(page)
    assert.deepEqual(purchased, {
      ...before, revision: before.revision + 1, balance: 0,
      venues: before.venues.map(venue => venue.id === 'club-08' ? { ...venue, bed: true } : venue),
    })
  } finally {
    await app.close()
  }

  const relaunch = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await relaunch.firstWindow()
    watch(page, remote, errors)
    await relaunch.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    assert.deepEqual(await saved(page), purchased)
    await target(page, 'plot-08').press('Enter')
    await pressAndRepeatEnter(page, target(page, 'bed'))
    assert.deepEqual(await saved(page), {
      ...purchased, revision: purchased.revision + 1,
      clock: { day: 5, elapsedMs: 0, phase: 'day', canSleep: false },
    })
  } finally {
    await relaunch.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania keeps the night when the sleep write fails in Windows', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-sleep-retry-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 1000000 }, () => true)
      state.clock = { day: 1, phase: 'night', elapsedMs: 900000, canSleep: true }
      localStorage.setItem(key, JSON.stringify(state))
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    const corner = page.locator('.world-fallback [data-world-target="corner-south"]')
    await corner.waitFor()
    const night = await saved(page)
    await page.evaluate((key) => {
      window.qaFailSleep = true
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSleep) throw new DOMException('QA write failure', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
    }, KEY)
    await corner.press('Enter')
    assert.deepEqual(await saved(page), night)
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 1 · 22:00 Uhr · Nacht')
    assert.equal(await page.locator('.world-feedback').textContent(), 'Schlafen wurde nicht gespeichert. Bitte versuche es erneut.')
    assert.equal(await corner.textContent(), 'Hier schlafen')
    await page.evaluate(() => { window.qaFailSleep = false })
    await corner.press('Enter')
    const day2 = await saved(page)
    assert.deepEqual(day2, { ...night, revision: night.revision + 1,
      clock: { day: 2, phase: 'day', elapsedMs: 0, canSleep: false } })
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania advances the day only while the window is active, even at a table', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-active-clock-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 90000,
        tycoon: { owned: true, slots: ['slots'], guests: 0 } }, () => true)
      localStorage.setItem(key, JSON.stringify(state))
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()

    // One tick carries the shift and the clock in a single revision.
    const before = await saved(page)
    await page.evaluate(() => window.qaShiftTick())
    const after = await saved(page)
    assert.equal(after.revision, before.revision + 1)
    assert.deepEqual(after.clock, { day: 1, phase: 'day', elapsedMs: 3500, canSleep: false })
    assert.notDeepEqual(after.venues, before.venues)
    assert.deepEqual({ ...after, revision: before.revision, clock: before.clock, venues: before.venues }, before)

    // While hidden, neither the shift nor the clock advances.
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.qaHidden })
      window.qaHidden = true
    })
    await page.evaluate(() => window.qaShiftTick())
    assert.deepEqual(await saved(page), after)
    await page.evaluate(() => { window.qaHidden = false })

    // Time keeps running at a station table.
    await page.locator('.world-fallback [data-world-target="entrance"]').press('Enter')
    await area(page, 'casino', 'text').waitFor()
    await page.locator('.world-fallback [data-world-target="coin"]').press('Enter')
    await action(page, 'Kopf').waitFor()
    await page.evaluate(() => window.qaShiftTick())
    const atTable = await saved(page)
    assert.equal(atTable.revision, after.revision + 1)
    assert.equal(atTable.clock.elapsedMs, 7000)
    await page.getByRole('button', { name: 'Zurück zur Stadt', exact: true }).press('Enter')
    await area(page, 'casino', 'text').waitFor()
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

function pngPixels(buffer) {
  let offset = 8
  let width = 0
  let height = 0
  let channels = 0
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('latin1', offset + 4, offset + 8)
    if (type === 'IHDR') {
      width = buffer.readUInt32BE(offset + 8)
      height = buffer.readUInt32BE(offset + 12)
      channels = buffer[offset + 17] === 6 ? 4 : 3
    } else if (type === 'IDAT') idat.push(buffer.subarray(offset + 8, offset + 8 + length))
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const prev = y ? pixels.subarray((y - 1) * stride, y * stride) : null
    const out = pixels.subarray(y * stride, (y + 1) * stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[x - channels] : 0
      const b = prev ? prev[x] : 0
      const c = prev && x >= channels ? prev[x - channels] : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      const back = filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1
        : filter === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0
      out[x] = (row[x] + back) & 255
    }
  }
  return { width, height, channels, pixels }
}

async function canvasPixels(page) {
  const box = await page.locator('.world-canvas').boundingBox()
  return pngPixels(await page.screenshot({ clip: box }))
}

function skyGap({ pixels, width, height, channels }) {
  const lumas = []
  for (let y = 0; y < height * 0.08; y++) {
    for (let x = Math.floor(width * 0.25); x < width * 0.75; x++) {
      const i = (y * width + x) * channels
      lumas.push(pixels[i] + pixels[i + 1] + pixels[i + 2])
    }
  }
  lumas.sort((a, b) => a - b)
  return lumas[lumas.length - 1] - lumas[Math.floor(lumas.length / 2)]
}

function groundMean({ pixels, width, height, channels }) {
  let sum = 0
  let n = 0
  for (let y = Math.floor(height * 0.62); y < height * 0.85; y++) {
    for (let x = Math.floor(width * 0.3); x < width * 0.7; x++) {
      const i = (y * width + x) * channels
      sum += pixels[i] + pixels[i + 1] + pixels[i + 2]
      n += 1
    }
  }
  return sum / n
}

test('Casino Mania lets the player sleep at a 3D street corner at night', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-corner-3d-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`]
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    const window = await app.browserWindow(page)
    await window.evaluate((win) => win.setSize(1100, 760))
    await controlShiftTicks(page)
    await area(page, 'street').waitFor()
    await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 1000000 }, () => true)
      state.clock = { day: 4, phase: 'night', elapsedMs: 900000, canSleep: true }
      localStorage.setItem(key, JSON.stringify(state))
    }, KEY)
    await page.reload()
    await area(page, 'street').waitFor()
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 4 · 22:00 Uhr · Nacht')

    await walk(page, ['a', 'w'], 'Hier schlafen')
    await page.waitForTimeout(500)
    const night = await canvasPixels(page)
    const nightGround = groundMean(night)
    await page.keyboard.press('e')
    const day5 = await saved(page)
    assert.deepEqual(day5.clock, { day: 5, phase: 'day', elapsedMs: 0, canSleep: false })
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 5 · 06:00 Uhr')
    assert.equal(await page.locator('.world-feedback').textContent(), 'Guten Morgen! Tag 5 beginnt.')
    await area(page, 'street').waitFor()
    await page.waitForTimeout(500)

    // The moon differs from its neighbouring sky at night and is gone by day.
    const morning = await canvasPixels(page)
    assert.ok(skyGap(night) > 200 && skyGap(morning) < 100,
      `sky gap night ${skyGap(night)} vs morning ${skyGap(morning)}`)
    assert.ok(groundMean(morning) > nightGround * 1.2,
      `night ground ${nightGround} vs morning ${groundMean(morning)}`)

    // Advancing to midday keeps them hidden and brightens the street further.
    for (let i = 0; i < 114; i++) await page.evaluate(() => window.qaShiftTick())
    assert.equal((await saved(page)).clock.elapsedMs, 399000)
    await page.waitForTimeout(500)
    const noon = await canvasPixels(page)
    assert.ok(skyGap(noon) < 100, `sky gap at noon ${skyGap(noon)}`)
    assert.ok(groundMean(noon) > groundMean(morning) * 1.2,
      `morning ground ${groundMean(morning)} vs noon ${groundMean(noon)}`)
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania restores keyboard focus to the public station on return', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-return-focus-'))
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  const remote = []
  const errors = []
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    await page.locator('.world-fallback [data-world-target="entrance"]').press('Enter')
    await area(page, 'casino', 'text').waitFor()
    const back = page.getByRole('button', { name: 'Zurück zur Stadt', exact: true })
    await pressAndRepeatEnter(page, page.locator('.world-fallback [data-world-target="coin"]'))
    assert.equal(await back.isVisible(), true, 'Holding Enter to open a station must not send focus back to the city')
    await action(page, 'Kopf').waitFor()
    assert.equal(await back.evaluate((button) => button === document.activeElement), true)
    const session = await app.context().newCDPSession(page)
    const { root } = await session.send('DOM.getDocument')
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#return' })
    const description = async () => {
      const { nodes } = await session.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
      return nodes[0].description?.value
    }
    assert.equal(await description(), 'Coin Clash', 'Focused return button must expose the active station')
    await pressAndRepeatEnter(page, back)
    assert.equal(await back.isVisible(), false, 'Holding Enter to return must not reopen the station')
    await area(page, 'casino', 'text').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.dataset.worldTarget), 'coin')
    await page.keyboard.press('Enter')
    await action(page, 'Kopf').waitFor()
    await page.keyboard.press('Enter')
    await area(page, 'casino', 'text').waitFor()
    await page.locator('.world-fallback [data-world-target="dice"]').press('Enter')
    await page.locator('.bounce-roll-button').waitFor()
    assert.equal(await back.evaluate((button) => button === document.activeElement), true)
    assert.equal(await description(), 'Dice', 'Description must change to the newly opened station')
    assert.equal(await saved(page), null)
    await session.detach()
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania shows the last complete station round without rewriting saved history', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-history-display-'))
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    const before = await page.evaluate((key) => {
      const state = window.Lucky8Save.migrateV1({ balance: 1000000 }, () => true)
      state.history = [
        { id: 'slots', label: 'Missing amounts' },
        { id: 'slots', label: 'Invalid amounts', wager: '10000', payout: -1 },
        { id: 'slots', label: 'No wager', wager: 0, payout: 10000 },
        { id: 'slots', wager: 10000, payout: 20000 },
        { id: 'slots', label: 'Gueltige Runde', wager: 10000, payout: 0, extra: { source: 'windows' } },
        { id: 'slots', label: 'Older round', wager: 20000, payout: 50000 },
      ]
      const raw = JSON.stringify(state, null, 2)
      localStorage.setItem(key, raw)
      return raw
    }, KEY)
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
    await target('entrance').click()
    await target('slots').click()
    assert.equal(await page.locator('#last-round').textContent(), 'Letzte Runde: Gueltige Runde. Einsatz 100, Auszahlung 0.')
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), before)
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania plays Coin Clash offline against the computer using only duel wallets', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-coin-clash-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    await page.evaluate((key) => {
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) { array[0] = 0; return array }
        return random.call(this, array)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSave) throw new DOMException('QA write failure', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
    }, KEY)
    const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
    await target('entrance').click()
    await area(page, 'casino', 'text').waitFor()
    await target('coin').click()
    assert.equal(await page.locator('#wallet-label').textContent(), 'Deine Duellchips:')
    const status = page.locator('#wallet-status')
    assert.equal(await status.textContent(), '')
    assert.equal(await page.getByRole('status').and(status).count(), 1, 'Empty wallet status must already be exposed')
    assert.deepEqual(await status.evaluate((node) => [node.getBoundingClientRect().height, getComputedStyle(node).marginTop]), [0, '0px'])
    await pressAndRepeatEnter(page, action(page, 'Kopf'))
    const won = await saved(page)
    assert.equal(won.revision, 1, 'Held Enter must book only one round')
    assert.equal(won.balance, 1000000)
    assert.equal(won.duelBalance, 1010000)
    assert.equal(won.guestBalance, 990000)
    assert.deepEqual(won.history[0], { id: 'coin', wager: 10000, payout: 20000, label: 'Wurf · Kopf · Du gewinnst!' })
    assert.match(await page.getByRole('status').and(status).textContent(), /Du gewinnst!/)
    await page.evaluate(() => { window.qaFailSave = true })
    await action(page, 'Zahl').click()
    assert.match(await page.getByRole('status').and(status).textContent(), /nicht gespeichert/)
    assert.deepEqual(await saved(page), won)
    await page.evaluate(() => { window.qaFailSave = false })
    await action(page, 'Zahl').click()
    const lost = await saved(page)
    assert.equal(lost.revision, 2)
    assert.equal(lost.balance, 1000000)
    assert.equal(lost.duelBalance, 1000000)
    assert.equal(lost.guestBalance, 1000000)
    assert.deepEqual(lost.history[0], { id: 'coin', wager: 10000, payout: 0, label: 'Wurf · Kopf · Computer gewinnt' })
    await action(page, '10.000 Duellchips holen').click()
    const toppedUp = await saved(page)
    assert.deepEqual(toppedUp, { ...lost, revision: 3, duelBalance: 2000000 })
    await page.locator('#return').click()
    await area(page, 'casino', 'text').waitFor()
    await page.reload()
    await area(page, 'street', 'text').waitFor()
    assert.deepEqual(await saved(page), toppedUp)
    await target('entrance').click()
    await target('slots').click()
    assert.equal(await page.locator('#wallet-label').textContent(), 'Deine Spielchips:')
    assert.equal((await page.locator('#balance').textContent()).trim(), '10.000')
    assert.equal(await page.locator('#top-up-duel').isVisible(), false)
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania plays Dice Duel at the offline 3D table with isolated duel wallets', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-dice-duel-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street').waitFor()
    await page.evaluate((key) => {
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = (window.qaDuelSamples?.shift() ?? 0) * 4294967296
          return array
        }
        return random.call(this, array)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSave) throw new DOMException('QA write failure', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find((child) => child.isGroup)
        if (avatar) window.qaDuelAvatar = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
    }, KEY)
    await walk(page, ['w'], 'Lucky8 betreten')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    const moveTo = async (key, predicate) => {
      await page.keyboard.down(key)
      try { await page.waitForFunction(predicate) } finally { await page.keyboard.up(key) }
    }
    await moveTo('d', () => window.qaDuelAvatar?.[0] >= 2.6)
    await moveTo('w', () => window.qaDuelAvatar?.[1] <= -3)
    await walk(page, ['a', 'w'], 'Dice Duel spielen')
    await page.keyboard.press('e')
    assert.equal(await page.locator('#station-name').textContent(), 'Dice Duel')
    assert.equal(await page.locator('#wallet-label').textContent(), 'Deine Duellchips:')
    assert.deepEqual(await page.locator('[data-dice-move]').allTextContents(), ['Sicher · 7–12', 'Duo · 2–16', 'Risiko · 1–18'])
    const status = page.locator('#wallet-status')
    const safe = page.locator('[data-dice-move="0"]')
    const risk = page.locator('[data-dice-move="2"]')
    await page.locator('#wager').fill('0')
    await risk.press('Enter')
    assert.match(await status.textContent(), /ganzen Einsatz/)
    assert.equal(await saved(page), null)
    await page.locator('#wager').fill('100')
    await page.evaluate(() => { window.qaDuelSamples = [0.5, 0.99] })
    await pressAndRepeatEnter(page, risk)
    const won = await saved(page)
    assert.deepEqual([won.revision, won.balance, won.duelBalance, won.guestBalance], [1, 1000000, 1010000, 990000], 'Held Enter must book only one round')
    assert.deepEqual(won.history[0], { id: 'duel', wager: 10000, payout: 20000,
      label: 'Du: Risiko (Risiko · W18 = 18) · Computer: Duo (1 + 1 = 2) · Du gewinnst!' })
    const raw = () => page.evaluate((key) => localStorage.getItem(key), KEY)
    const beforeFailure = await raw()
    await page.evaluate(() => { window.qaFailSave = true })
    await safe.press('Enter')
    assert.match(await status.textContent(), /nicht gespeichert/)
    assert.equal(await raw(), beforeFailure)
    assert.equal((await page.locator('#balance').textContent()).trim(), '10.100')
    await page.evaluate(() => { window.qaFailSave = false })
    await safe.press('Enter')
    const tied = await saved(page)
    assert.deepEqual(tied, { ...won, revision: 2, history: [{ id: 'duel', wager: 10000, payout: 10000,
      label: 'Du: Sicher (6 + 1 = 7) · Computer: Sicher (6 + 1 = 7) · Unentschieden' }, ...won.history] })
    await page.evaluate(() => { window.qaDuelSamples = [0.75, 0, 0, 0.75] })
    await safe.press('Enter')
    const lost = await saved(page)
    assert.deepEqual(lost, { ...tied, revision: 3, duelBalance: 1000000, guestBalance: 1000000,
      history: [{ id: 'duel', wager: 10000, payout: 0,
        label: 'Du: Sicher (6 + 1 = 7) · Computer: Risiko (Risiko · W18 = 14) · Computer gewinnt' }, ...tied.history] })
    await action(page, '10.000 Duellchips holen').press('Enter')
    const toppedUp = await saved(page)
    assert.deepEqual(toppedUp, { ...lost, revision: 4, duelBalance: 2000000 })
    await page.locator('#return').press('Enter')
    await area(page, 'casino').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.matches('.world-stage')), true)
    await page.keyboard.press('e')
    assert.match(await page.locator('#last-round').textContent(), /Computer gewinnt/)
    const beforeReload = await raw()
    await page.reload()
    await area(page, 'street').waitFor()
    assert.equal(await raw(), beforeReload)
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania plays Gold Rush at the offline 3D table without changing casino chips', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-gold-rush-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street').waitFor()
    await page.evaluate(() => {
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = (window.qaGoldSamples?.shift() ?? 0) * 4294967296
          return array
        }
        return random.call(this, array)
      }
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find((child) => child.isGroup)
        if (avatar) window.qaGoldAvatar = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
    })
    await walk(page, ['w'], 'Lucky8 betreten')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    const moveTo = async (key, predicate) => {
      await page.keyboard.down(key)
      try { await page.waitForFunction(predicate) } finally { await page.keyboard.up(key) }
    }
    await moveTo('d', () => window.qaGoldAvatar?.[0] >= 2.6)
    await moveTo('w', () => window.qaGoldAvatar?.[1] <= -2.8)
    await moveTo('d', () => window.qaGoldAvatar?.[0] >= 8.5)
    await walk(page, ['w'], 'Gold Rush spielen')
    await page.keyboard.press('e')
    assert.equal(await page.locator('#station-name').textContent(), 'Gold Rush')
    assert.equal(await page.locator('#wallet-label').textContent(), 'Deine Duellchips:')
    assert.deepEqual(await page.locator('[data-gold-move]').allTextContents(),
      ['1 Truhe', '2 Truhen', '3 Truhen', '4 Truhen', '5 Truhen'])
    await page.evaluate(() => { window.qaGoldSamples = [0.3, 0.5, 0.5, 0.5, 0, 0, 0.5, 0.5] })
    await pressAndRepeatEnter(page, action(page, '3 Truhen'))
    const won = await saved(page)
    assert.deepEqual([won.revision, won.balance, won.duelBalance, won.guestBalance], [1, 1000000, 1010000, 990000], 'Held Enter must book only one round')
    assert.deepEqual(won.history[0], { id: 'gold', wager: 10000, payout: 20000,
      label: 'Du: 3 (3 Gold, Alle sicher) · Computer: 2 (2 Gold, Alle sicher) · Du gewinnst!' })
    await action(page, '1 Truhe').press('Enter')
    const tied = await saved(page)
    assert.deepEqual(tied, { ...won, revision: 2, history: [{ id: 'gold', wager: 10000, payout: 10000,
      label: 'Du: 1 (0 Gold, Falle in Truhe 1) · Computer: 1 (0 Gold, Falle in Truhe 1) · Unentschieden' }, ...won.history] })
    await page.evaluate(() => { window.qaGoldSamples = [0.9, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5] })
    await action(page, '5 Truhen').press('Enter')
    const lost = await saved(page)
    assert.deepEqual(lost, { ...tied, revision: 3, duelBalance: 1000000, guestBalance: 1000000,
      history: [{ id: 'gold', wager: 10000, payout: 0,
        label: 'Du: 5 (0 Gold, Falle in Truhe 1) · Computer: 5 (5 Gold, Alle sicher) · Computer gewinnt' }, ...tied.history] })
    await page.locator('#return').press('Enter')
    await area(page, 'casino').waitFor()
    await page.keyboard.press('e')
    assert.match(await page.locator('#last-round').textContent(), /Computer gewinnt/)
    await page.reload()
    await area(page, 'street').waitFor()
    assert.deepEqual(await saved(page), lost)
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania deals and settles 21 Blitz offline at the 3D table', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-21-blitz-'))
  const remote = []
  const errors = []
  const app = await _electron.launch({ executablePath: EXE, args: [`--user-data-dir=${profile}`] })
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street').waitFor()
    await page.evaluate((key) => {
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = (window.qaBlitzSamples?.shift() ?? 0) * 4294967296
          return array
        }
        return random.call(this, array)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.qaFailSave) throw new DOMException('QA write failure', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find((child) => child.isGroup)
        if (avatar) window.qaBlitzAvatar = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
    }, KEY)
    await walk(page, ['w'], 'Lucky8 betreten')
    await page.keyboard.press('e')
    await area(page, 'casino').waitFor()
    const moveTo = async (key, predicate) => {
      await page.keyboard.down(key)
      try { await page.waitForFunction(predicate) } finally { await page.keyboard.up(key) }
    }
    await moveTo('d', () => window.qaBlitzAvatar?.[0] >= 2.6)
    await moveTo('w', () => window.qaBlitzAvatar?.[1] <= -2.8)
    await moveTo('d', () => window.qaBlitzAvatar?.[0] >= 4.4)
    await walk(page, ['w'], '21 Blitz spielen')
    await page.keyboard.press('e')
    assert.equal(await page.locator('#wallet-label').textContent(), 'Deine Duellchips:')
    const deal = action(page, 'Karten geben')
    const hold = action(page, 'Halten')
    const draw = action(page, 'Ziehen')
    const hands = page.locator('[data-blitz-cards]')
    const status = page.locator('#wallet-status')
    const session = await app.context().newCDPSession(page)
    const { root } = await session.send('DOM.getDocument')
    async function choiceDescriptions() {
      const descriptions = []
      for (const move of [0, 1]) {
        const { nodeId } = await session.send('DOM.querySelector', {
          nodeId: root.nodeId, selector: `[data-blitz-move="${move}"]`,
        })
        const { nodes } = await session.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
        descriptions.push(nodes[0].description?.value)
      }
      return descriptions
    }
    assert.equal(await hold.count(), 0)
    await page.locator('#wager').fill('0')
    await deal.press('Enter')
    assert.match(await status.textContent(), /ganzen Einsatz/)
    assert.equal(await hold.count(), 0)
    assert.equal(await saved(page), null)
    await page.locator('#wager').fill('100')
    await deal.press('Enter')
    assert.equal(await saved(page), null)
    await page.locator('#return').press('Enter')
    await area(page, 'casino').waitFor()
    assert.equal(await saved(page), null)
    await page.keyboard.press('e')
    assert.equal(await hold.count(), 0)
    assert.equal(await page.locator('#wager').isEnabled(), true)
    await page.evaluate(() => { window.qaBlitzSamples = [0.99, 0.8, 0.5, 0.5] })
    await deal.focus()
    await page.keyboard.down('Enter')
    try {
      await page.keyboard.down('Enter')
      assert.equal(await saved(page), null, 'Held Enter must not settle the offered hand')
    } finally {
      await page.keyboard.up('Enter')
    }
    assert.equal(await hands.textContent(), 'Du: 10 + 9 · Computer: 6 + 6')
    assert.equal(await hold.evaluate((button) => button === document.activeElement), true)
    assert.deepEqual(await choiceDescriptions(), ['Du: 10 + 9 · Computer: 6 + 6', 'Du: 10 + 9 · Computer: 6 + 6'],
      'Both action buttons must expose the current hands')
    assert.equal(await page.locator('#wager').isDisabled(), true)
    assert.equal(await action(page, '10.000 Duellchips holen').isDisabled(), true)
    assert.equal(await saved(page), null)
    await page.evaluate(() => { window.qaFailSave = true })
    await hold.press('Enter')
    assert.match(await status.textContent(), /nicht gespeichert/)
    assert.equal(await hands.isVisible(), true, 'Starting hands must stay visible after a failed save')
    assert.equal(await hands.textContent(), 'Du: 10 + 9 · Computer: 6 + 6')
    assert.equal(await saved(page), null)
    await page.evaluate(() => { window.qaFailSave = false; window.qaBlitzSamples = [0.99, 0.99] })
    await hold.focus()
    await page.keyboard.down('Enter')
    try {
      await page.keyboard.down('Enter')
      assert.equal(await hold.count(), 0, 'Held Enter must not deal another hand after settlement')
      assert.equal(await draw.count(), 0)
    } finally {
      await page.keyboard.up('Enter')
    }
    const won = await saved(page)
    assert.deepEqual([won.revision, won.balance, won.duelBalance, won.guestBalance], [1, 1000000, 1010000, 990000])
    assert.deepEqual(won.history[0], { id: 'blitz', wager: 10000, payout: 20000,
      label: 'Du: 10 + 9 = 19 · Computer: 6 + 6 + 2 = 14 · Du gewinnst!' })
    assert.equal(await hands.isVisible(), false, 'Starting hands must be hidden after settlement')
    assert.equal(await hands.textContent(), '')
    assert.equal(await deal.evaluate((button) => button === document.activeElement), true)
    assert.equal(await page.locator('#wager').isEnabled(), true)
    await page.evaluate(() => { window.qaBlitzSamples = [0.8, 0.7, 0.6, 0.6, 0.99, 0.99] })
    await deal.press('Enter')
    assert.deepEqual(await choiceDescriptions(), ['Du: 9 + 8 · Computer: 7 + 7', 'Du: 9 + 8 · Computer: 7 + 7'],
      'Both action descriptions must change on the next deal')
    await session.detach()
    await draw.press('Enter')
    const tied = await saved(page)
    assert.deepEqual(tied, { ...won, revision: 2, history: [{ id: 'blitz', wager: 10000, payout: 10000,
      label: 'Du: 9 + 8 + 10 = 27 (über 21) · Computer: 7 + 7 + 10 = 24 (über 21) · Unentschieden' }, ...won.history] })
    assert.equal(await hands.isVisible(), false, 'Starting hands must be hidden after drawing and settling')
    assert.match(await page.locator('#last-round').textContent(), /9 \+ 8 \+ 10 = 27.*7 \+ 7 \+ 10 = 24/)
    await page.evaluate(() => { window.qaBlitzSamples = [0, 0, 0.8, 0.8] })
    await deal.press('Enter')
    await hold.press('Enter')
    const lost = await saved(page)
    assert.deepEqual(lost, { ...tied, revision: 3, duelBalance: 1000000, guestBalance: 1000000,
      history: [{ id: 'blitz', wager: 10000, payout: 0, label: 'Du: 2 + 2 = 4 · Computer: 9 + 9 = 18 · Computer gewinnt' }, ...tied.history] })
    await page.locator('#return').press('Enter')
    await area(page, 'casino').waitFor()
    await page.keyboard.press('e')
    assert.match(await page.locator('#last-round').textContent(), /Computer gewinnt/)
    await page.reload()
    await area(page, 'street').waitFor()
    assert.deepEqual(await saved(page), lost)
  } finally {
    await app.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

test('Casino Mania builds Bar 09, serves drinks and hires a barkeeper in Windows', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'casino-mania-bar-'))
  const remote = []
  const errors = []
  const args = [`--user-data-dir=${profile}`, '--disable-gpu', '--disable-software-rasterizer']
  const app = await _electron.launch({ executablePath: EXE, args })
  const target = (page, id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  const dialog = (page) => page.locator('.world-panel[open]')
  const barOf = (state) => state.venues.find(({ id }) => id === 'bar-09')
  async function seed(page, save, clock) {
    await page.evaluate(({ key, save, clock }) => {
      const state = window.Lucky8Save.migrateV1(save, () => true)
      state.clock = clock
      localStorage.setItem(key, JSON.stringify(state))
    }, { key: KEY, save, clock })
    await page.reload()
    await area(page, 'street', 'text').waitFor()
  }
  let hired
  try {
    const page = await app.firstWindow()
    watch(page, remote, errors)
    await app.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()

    // 35,000 chips covers the 30,000 build and leaves the 5,000 barkeeper fee.
    await seed(page, { balance: 3500000, duelBalance: 2000000, guestBalance: 3000000,
      tycoon: { owned: true, slots: ['slots'], guests: 0 },
      history: [{ id: 'slots', label: 'QA', wager: 100, payout: 0 }] },
      { day: 1, phase: 'day', elapsedMs: 0, canSleep: false })
    const seeded = await saved(page)
    const plot = target(page, 'plot-09')
    assert.equal(await plot.textContent(), 'Bauangebot ansehen')
    await plot.press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Bar 09 bauen')
    await pressAndRepeatEnter(page, action(page, 'Bar 09 bauen · 30.000 Chips'))
    const built = await saved(page)
    assert.equal(built.balance, 500000)
    assert.equal(built.revision, seeded.revision + 1)
    assert.deepEqual(built.plots.find(({ id }) => id === 'plot-09'), { id: 'plot-09', venueId: 'bar-09' })
    assert.equal(barOf(built).kind, 'bar')
    assert.equal(await page.locator('.world-feedback').textContent(),
      'Bar 09 steht. Benutze den Eingang, um deine Bar zu betreten.')
    await area(page, 'street', 'text').waitFor()

    // Entering the bar lists counter, till and exit; the first shift opens one order.
    await target(page, 'plot-09').press('Enter')
    await area(page, 'bar', 'text').waitFor()
    for (const key of ['bar-counter', 'bar-till', 'exit']) assert.ok(await target(page, key).count() > 0, key)
    await page.evaluate(() => window.qaShiftTick())
    let state = await saved(page)
    assert.ok(['beer', 'wine', 'lemonade'].includes(barOf(state).order), 'A shift opens one drink order')

    // A wrong drink sends the guest away unpaid; the right one pays 50 chips to the vault.
    await target(page, 'bar-counter').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Theke')
    const wrong = barOf(state).order === 'beer' ? 'wine' : 'beer'
    await dialog(page).locator(`[data-world-drink="${wrong}"]`).press('Enter')
    state = await saved(page)
    assert.equal(barOf(state).order, null)
    assert.equal(barOf(state).vault, 0)
    assert.equal(barOf(state).guests, 0)
    await page.evaluate(() => window.qaShiftTick())
    state = await saved(page)
    assert.ok(barOf(state).order)
    await dialog(page).locator(`[data-world-drink="${barOf(state).order}"]`).press('Enter')
    state = await saved(page)
    assert.equal(barOf(state).vault, 5000)
    assert.equal(barOf(state).guests, 1)
    assert.equal(state.balance, 500000, 'Serving never touches the wallet')

    // The till collects the vault into the wallet and then reports it empty.
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'hidden' })
    await target(page, 'bar-till').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Kasse & Team')
    await action(page, 'Chips abholen').press('Enter')
    state = await saved(page)
    assert.equal(state.balance, 505000)
    assert.equal(barOf(state).vault, 0)
    await action(page, 'Chips abholen').press('Enter')
    assert.equal(await dialog(page).locator('.world-panel-feedback').textContent(), 'Kein Guthaben im Tresor.')

    // The barkeeper costs exactly the remaining 5,000 chips, once.
    await action(page, 'Barkeeper einstellen').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Barkeeper einstellen')
    await pressAndRepeatEnter(page, action(page, 'Barkeeper einstellen · 5.000 Chips'))
    hired = await saved(page)
    assert.equal(hired.balance, 5000)
    assert.equal(hired.venues.find(({ id }) => id === 'bar-09').staff.length, 1)
    assert.equal(hired.venues.find(({ id }) => id === 'bar-09').bartenderShifts, 0)
    assert.equal(await dialog(page).locator('h2').textContent(), 'Kasse & Team')
    assert.equal(await action(page, 'Barkeeper eingestellt').isDisabled(), true)
    assert.equal(hired.duelBalance, seeded.duelBalance)
    assert.equal(hired.guestBalance, seeded.guestBalance)
    assert.deepEqual(hired.history, seeded.history)

    // Two shifts on the street earn the bartender 40 chips into the vault.
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'hidden' })
    await target(page, 'exit').press('Enter')
    await area(page, 'street', 'text').waitFor()
    const before = barOf(hired)
    await page.evaluate(() => window.qaShiftTick())
    await page.evaluate(() => window.qaShiftTick())
    state = await saved(page)
    assert.equal(barOf(state).vault, before.vault + 4000)
    assert.equal(barOf(state).lastNet, 4000)
    assert.equal(barOf(state).guests, before.guests + 1)
    assert.equal(barOf(state).order, null)
  } finally {
    await app.close()
  }

  const relaunch = await _electron.launch({ executablePath: EXE, args })
  try {
    const page = await relaunch.firstWindow()
    watch(page, remote, errors)
    await relaunch.context().setOffline(true)
    await controlShiftTicks(page)
    await area(page, 'street', 'text').waitFor()
    const restored = await saved(page)
    assert.equal(restored.revision, hired.revision + 2)
    assert.equal(barOf(restored).staff.length, 1)
    assert.ok(restored.plots.some(({ id, venueId }) => id === 'plot-09' && venueId === 'bar-09'))
    assert.equal(restored.balance, hired.balance)
    await target(page, 'plot-09').press('Enter')
    await area(page, 'bar', 'text').waitFor()
    await target(page, 'bar-till').press('Enter')
    assert.equal(await dialog(page).locator('h2').textContent(), 'Kasse & Team')
    assert.equal(await action(page, 'Barkeeper eingestellt').isDisabled(), true)
  } finally {
    await relaunch.close()
  }
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
})

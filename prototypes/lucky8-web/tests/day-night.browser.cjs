'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href

async function offlineContext(browser, errors, remote, blockWebGL = true) {
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
  context.on('request', request => {
    if (/^https?:/.test(request.url())) remote.push(request.url())
  })
  await context.routeWebSocket(/^wss?:/, socket => {
    remote.push(socket.url())
    return socket.close()
  })
  if (blockWebGL) {
    await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
    })
  }
  return context
}

test('Club 08 unlocks an indoor bed once and remembers it after reload', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote)
    const city = await context.newPage()
    city.on('pageerror', error => errors.push(error.message))
    await city.clock.install()
    await city.clock.pauseAt(new Date(Date.now() + 10_000))
    await city.addInitScript(() => {
      if (!localStorage.getItem('lucky8.v2')) {
        localStorage.setItem('lucky8.v1', JSON.stringify({
          balance: 499999, duelBalance: 2000000, guestBalance: 3000000,
          tycoon: { owned: true },
        }))
      }
    })
    await city.goto(url)
    const raw = () => city.evaluate(() => localStorage.getItem('lucky8.v2'))
    const target = key => city.locator(`.world-fallback [data-world-target="${key}"]`)
    const button = name => city.getByRole('button', { name, exact: true })
    const panel = city.locator('.world-panel[open]')

    // An owned Club 08 at night: the office offers the bed, 4,999.99 cannot pay.
    await city.evaluate(() => {
      const key = 'lucky8.v2'
      const save = JSON.parse(localStorage.getItem(key))
      save.clock = { day: 1, elapsedMs: 900000 }
      save.revision++
      localStorage.setItem(key, JSON.stringify(save))
      window.dispatchEvent(new StorageEvent('storage', { key }))
    })
    assert.equal(await city.locator('.world-clock').textContent(), 'Tag 1 · 22:00 Uhr · Nacht')
    const seeded = await raw()
    await target('plot-08').press('Enter')
    assert.equal(await target('bed').count(), 0)
    await target('office').press('Enter')
    await button('Bett kaufen').press('Enter')
    const buy = button('Bett kaufen · 5.000 Chips')
    assert.equal(await buy.isDisabled(), true)
    assert.match(await city.locator('.world-panel-hint').textContent(), /0,01 Chips/)
    assert.equal(await raw(), seeded, 'A locked offer never writes')

    // Exactly 5,000 chips enables the confirmation; the first write is forced to fail.
    await city.evaluate(() => {
      const key = 'lucky8.v2'
      const save = JSON.parse(localStorage.getItem(key))
      save.balance = 500000
      save.revision++
      localStorage.setItem(key, JSON.stringify(save))
      window.dispatchEvent(new StorageEvent('storage', { key }))
      const setItem = Storage.prototype.setItem
      window.qaRejectBed = true
      window.qaBedWrites = 0
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          window.qaBedWrites++
          if (window.qaRejectBed) throw new DOMException('test quota', 'QuotaExceededError')
        }
        return setItem.call(this, name, value)
      }
    })
    assert.equal(await buy.isEnabled(), true)
    const before = await raw()
    await buy.press('Enter')
    assert.equal(await raw(), before)
    assert.equal(await city.evaluate(() => window.qaBedWrites), 1)
    assert.match(await city.locator('.world-panel-feedback').textContent(), /nicht gespeichert/)
    await city.evaluate(() => { window.qaRejectBed = false })
    await buy.focus()
    await city.keyboard.down('Enter')
    try {
      await city.keyboard.down('Enter')
    } finally {
      await city.keyboard.up('Enter')
    }
    const purchased = JSON.parse(await raw())
    const previous = JSON.parse(before)
    assert.deepEqual(purchased, {
      ...previous, revision: previous.revision + 1, balance: 0,
      venues: previous.venues.map(venue => venue.id === 'club-08' ? { ...venue, bed: true } : venue),
    })
    assert.equal(await city.evaluate(() => window.qaBedWrites), 2)

    // The office now lists the owned bed and keeps doing so after a reopen.
    if (await panel.count() === 0) await target('office').press('Enter')
    assert.equal(await panel.locator('h2').textContent(), 'Büro')
    const owned = button('Bett vorhanden')
    assert.equal(await owned.isDisabled(), true)
    await city.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await target('office').press('Enter')
    assert.equal(await owned.isDisabled(), true)
    await city.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })

    // Held Enter on the bed's text target sleeps exactly once until morning.
    const bed = target('bed')
    assert.equal(await bed.textContent(), 'Hier schlafen')
    await bed.focus()
    await city.keyboard.down('Enter')
    try {
      await city.keyboard.down('Enter')
    } finally {
      await city.keyboard.up('Enter')
    }
    const morning = JSON.parse(await raw())
    assert.deepEqual(morning, { ...purchased, revision: purchased.revision + 1,
      clock: { day: 2, phase: 'day', elapsedMs: 0, canSleep: false } })
    assert.equal(morning.duelBalance, purchased.duelBalance)
    assert.equal(morning.guestBalance, purchased.guestBalance)
    assert.deepEqual(morning.history, purchased.history)
    assert.equal(await city.locator('.world-clock').textContent(), 'Tag 2 · 06:00 Uhr')
    assert.equal(await city.locator('.world-feedback').textContent(), 'Guten Morgen! Tag 2 beginnt.')
    assert.equal(await target('bed').count(), 0, 'Sleeping is unavailable during the day')

    // A reload proves the saved bed and the new day.
    await city.reload()
    assert.deepEqual(JSON.parse(await raw()), morning)
    assert.equal(await city.locator('.world-clock').textContent(), 'Tag 2 · 06:00 Uhr')
    await target('plot-08').press('Enter')
    assert.equal(await target('bed').count(), 0, 'The saved bed stays locked while it is day')
    await target('office').press('Enter')
    assert.equal(await owned.isDisabled(), true)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

test('offline day and night run on the fifteen-minute clock in the browser', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote)
    const city = await context.newPage()
    city.on('pageerror', error => errors.push(error.message))
    await city.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await city.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await city.goto(url)
    const raw = () => city.evaluate(() => localStorage.getItem('lucky8.v2'))
    const clockLine = city.locator('.world-clock')
    const corner = key => city.locator(`.world-fallback [data-world-target="${key}"]`)
    const reseed = () => city.evaluate(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'lucky8.v2' }))
    })
    await city.locator('[data-area="street"][data-renderer="text"]').waitFor()

    assert.equal(await clockLine.textContent(), 'Tag 1 · 06:00 Uhr')
    assert.equal(await corner('corner-west').count(), 0)
    assert.equal(await corner('corner-south').count(), 0)

    await city.clock.runFor(3500)
    const morning = JSON.parse(await raw())
    assert.equal(morning.revision, 1)
    assert.equal(morning.balance, 1000000)
    assert.deepEqual(morning.history, [])
    assert.deepEqual(morning.clock, { day: 1, phase: 'day', elapsedMs: 3500, canSleep: false })

    await city.evaluate(() => {
      Object.defineProperty(Document.prototype, 'hidden', {
        get: () => window.qaHidden === true, configurable: true,
      })
      window.qaHidden = true
    })
    await city.clock.runFor(3500)
    assert.equal(await raw(), JSON.stringify(morning), 'A hidden page does not advance the clock')
    await city.evaluate(() => { window.qaHidden = false })

    await city.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('lucky8.v2'))
      save.clock.elapsedMs = 896500
      save.revision += 1
      localStorage.setItem('lucky8.v2', JSON.stringify(save))
    })
    await reseed()
    assert.equal(await clockLine.textContent(), 'Tag 1 · 21:50 Uhr')
    await city.clock.runFor(3500)
    const night = JSON.parse(await raw())
    assert.equal(night.revision, morning.revision + 2)
    assert.equal(night.clock.phase, 'night')
    assert.equal(night.clock.elapsedMs, 900000)
    assert.equal(night.clock.canSleep, true)
    assert.equal(await clockLine.textContent(), 'Tag 1 · 22:00 Uhr · Nacht')
    assert.equal(await corner('corner-west').textContent(), 'Hier schlafen')
    assert.equal(await corner('corner-south').textContent(), 'Hier schlafen')

    await city.clock.runFor(3500)
    assert.equal(await raw(), JSON.stringify(night), 'A full night never advances further')

    const second = await context.newPage()
    second.on('pageerror', error => errors.push(error.message))
    await second.addInitScript(() => {
      const setInterval = window.setInterval
      window.setInterval = (callback, delay, ...args) => {
        if (delay === window.Lucky8Tycoon?.SHIFT_MS) return 0
        return setInterval(callback, delay, ...args)
      }
    })
    await second.goto(url)
    await second.locator('[data-area="street"][data-renderer="text"]').waitFor()
    assert.equal(await second.locator('.world-clock').textContent(), 'Tag 1 · 22:00 Uhr · Nacht')

    await corner('corner-west').focus()
    await city.keyboard.down('Enter')
    try {
      await city.keyboard.down('Enter')
    } finally {
      await city.keyboard.up('Enter')
    }
    const day2 = JSON.parse(await raw())
    assert.deepEqual(day2, { ...night, revision: night.revision + 1,
      clock: { day: 2, phase: 'day', elapsedMs: 0, canSleep: false } })
    assert.equal(await clockLine.textContent(), 'Tag 2 · 06:00 Uhr')
    assert.equal(await corner('corner-west').count(), 0)
    assert.equal(await city.locator('.world-feedback').textContent(), 'Guten Morgen! Tag 2 beginnt.')
    await second.waitForFunction(() => document.querySelector('.world-clock')?.textContent === 'Tag 2 · 06:00 Uhr')
    assert.equal(await second.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')).revision), day2.revision)

    await city.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('lucky8.v2'))
      save.clock = { day: 2, phase: 'day', elapsedMs: 900000, canSleep: false }
      save.revision += 1
      localStorage.setItem('lucky8.v2', JSON.stringify(save))
    })
    await reseed()
    assert.equal(await clockLine.textContent(), 'Tag 2 · 22:00 Uhr · Nacht')
    const night2 = await raw()
    await city.evaluate(() => {
      const original = Storage.prototype.setItem
      window.qaAttempts = 0
      window.qaReject = true
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2') {
          window.qaAttempts++
          if (window.qaReject) throw new DOMException('test quota', 'QuotaExceededError')
        }
        return original.call(this, key, value)
      }
    })
    await corner('corner-west').press('Enter')
    assert.equal(await city.evaluate(() => window.qaAttempts), 1)
    assert.equal(await raw(), night2, 'A failed sleep write leaves the save untouched')
    assert.equal(await clockLine.textContent(), 'Tag 2 · 22:00 Uhr · Nacht')
    assert.equal(await city.locator('.world-feedback').textContent(),
      'Schlafen wurde nicht gespeichert. Bitte versuche es erneut.')
    await city.evaluate(() => { window.qaReject = false })
    await corner('corner-west').press('Enter')
    assert.equal(await city.evaluate(() => window.qaAttempts), 2)
    const day3 = JSON.parse(await raw())
    assert.deepEqual(day3, { ...JSON.parse(night2), revision: JSON.parse(night2).revision + 1,
      clock: { day: 3, phase: 'day', elapsedMs: 0, canSleep: false } })

    await city.evaluate(() => {
      window.games.crash = { mount(_root, api) { window.roundApi = api } }
      navigate('crash')
    })
    assert.equal(await city.evaluate(() => window.roundApi.start()), 100)
    const withStake = JSON.parse(await raw())
    assert.equal(withStake.balance, 990000)
    await city.clock.runFor(3500)
    const ticked = JSON.parse(await raw())
    assert.equal(ticked.revision, withStake.revision + 1)
    assert.equal(ticked.balance, withStake.balance, 'A running stake is untouched by a clock tick')
    assert.deepEqual(ticked.history, withStake.history)
    assert.equal(ticked.clock.elapsedMs, withStake.clock.elapsedMs + 3500)
    await city.evaluate(() => {
      window.roundApi.finish(2, 'Ausgestiegen')
      window.roundApi.finish(9, 'Doppelt')
    })
    const settled = JSON.parse(await raw())
    assert.equal(settled.revision, ticked.revision + 1, 'The stake settles exactly once')
    assert.equal(settled.balance, 1010000)
    assert.deepEqual([settled.history[0].id, settled.history[0].stake, settled.history[0].net], ['crash', 100, 10000])
    await city.evaluate(() => navigate('world'))

    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

test('offline 3D street shows the day and night clock', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote, false)
    const city = await context.newPage()
    city.on('pageerror', error => errors.push(error.message))
    await city.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await city.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await city.goto(url)
    await city.locator('[data-area="street"][data-renderer="webgl"]').waitFor()
    assert.equal(await city.locator('.world-clock').textContent(), 'Tag 1 · 06:00 Uhr')
    assert.equal(await city.locator('.world-canvas').evaluate(node => node instanceof HTMLCanvasElement && node.width > 0), true)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

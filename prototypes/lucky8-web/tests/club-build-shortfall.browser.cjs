'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
test('offline Club 08 shows the exact remaining cost from casino chips only', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const errors = []
    const remote = []
    context.on('request', request => {
      if (/^https?:/.test(request.url())) remote.push(request.url())
    })
    await context.routeWebSocket(/^wss?:/, socket => {
      remote.push(socket.url())
      return socket.close()
    })
    await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
      Object.defineProperty(Document.prototype, 'hidden', { get: () => true, configurable: true })
    })
    const city = await context.newPage()
    city.on('pageerror', error => errors.push(error.message))
    await city.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await city.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await city.goto(url)
    const raw = () => city.evaluate(() => localStorage.getItem('lucky8.v2'))
    const original = await raw()
    const parcel = city.locator('button[data-world-target="plot-08"]')
    const panel = city.getByRole('dialog', { name: 'Club 08 bauen' })
    const buy = panel.getByRole('button', { name: 'Club 08 bauen · 15.000 Chips', exact: true })
    const meter = city.locator('.world-meter-detail')
    const hint = panel.locator('.world-panel-hint')
    await parcel.press('Enter')
    assert.equal(await buy.isDisabled(), true)
    assert.match(await hint.textContent(), /Dir fehlen 5\.000 Chips/)
    assert.match(await meter.textContent(), /Dir fehlen 5\.000 Chips/)
    assert.equal(await raw(), original)

    const writer = await context.newPage()
    writer.on('pageerror', error => errors.push(error.message))
    await writer.goto(url)
    const seed = changes => writer.evaluate(changes => {
      const key = 'lucky8.v2'
      const save = JSON.parse(localStorage.getItem(key)) || window.Lucky8Save.migrateV1({ balance: 1000000 }, () => true)
      const updated = JSON.stringify({ ...save, ...changes, revision: save.revision + 1 })
      localStorage.setItem(key, updated)
      return updated
    }, changes)
    const waitForHint = text => city.waitForFunction(text => document.querySelector('.world-panel-hint')?.textContent.includes(text), text)
    const duelOnly = await seed({ duelBalance: 2000000, sound: false })
    await city.waitForFunction(() => document.getElementById('sound').getAttribute('aria-label') === 'Ton an')
    assert.equal(await panel.isVisible(), true)
    assert.equal(await buy.isDisabled(), true)
    assert.match(await hint.textContent(), /Dir fehlen 5\.000 Chips/)
    assert.equal(await raw(), duelOnly)

    const near = await seed({ balance: 1499999 })
    await waitForHint('0,01 Chips')
    assert.match(await meter.textContent(), /Dir fehlen 0,01 Chips/)
    assert.equal(await buy.isDisabled(), true)
    assert.equal(await raw(), near)

    const exact = await seed({ balance: 1500000 })
    await waitForHint('einmalig')
    assert.match(await meter.textContent(), /Bau möglich/)
    assert.equal(await buy.isEnabled(), true)
    assert.equal(await raw(), exact)
    await buy.press('Enter')
    const built = JSON.parse(await raw())
    const previous = JSON.parse(exact)
    assert.equal(built.revision, previous.revision + 1)
    assert.equal(built.balance, 0)
    assert.equal(built.duelBalance, previous.duelBalance)
    assert.equal(built.guestBalance, previous.guestBalance)
    assert.deepEqual(built.history, previous.history)
    assert.equal(built.plots.find(plot => plot.id === 'plot-08').venueId, 'club-08')
    assert.equal(built.venues.find(venue => venue.id === 'club-08').slots[0], 'slots')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

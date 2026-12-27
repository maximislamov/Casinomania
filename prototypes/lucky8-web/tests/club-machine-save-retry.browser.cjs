'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
test('offline Club 08 machine purchase retries without charging twice', async () => {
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
    })
    const city = await context.newPage()
    city.on('pageerror', error => errors.push(error.message))
    await city.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await city.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await city.addInitScript(() => {
      if (!localStorage.getItem('lucky8.v2')) {
        localStorage.setItem('lucky8.v1', JSON.stringify({
          balance: 250000, duelBalance: 2000000, guestBalance: 3000000,
          tycoon: { owned: true, slots: ['slots'], guests: 0 },
        }))
      }
    })
    await city.goto(url)
    const raw = () => city.evaluate(() => localStorage.getItem('lucky8.v2'))
    const initial = await raw()
    await city.locator('button[data-world-target="plot-08"]').press('Enter')
    const pad = city.locator('button[data-world-target="pad-2"]')
    await pad.press('Enter')
    const panel = city.getByRole('dialog', { name: 'Stellplatz 2 bebauen' })
    const dice = panel.locator('button[data-world-machine="dice"]')
    const lucky = panel.locator('button[data-world-machine="slots"]')
    const plinko = panel.locator('button[data-world-machine="plinko"]')
    const hint = panel.locator('.world-panel-hint')
    const confirm = panel.getByRole('button', { name: 'Dice bauen · 3.300 Chips', exact: true })
    const focused = locator => locator.evaluate(node => document.activeElement === node)
    assert.equal(await plinko.isDisabled(), true)
    assert.match(await plinko.textContent(), /Ab Direktor/)
    await dice.press('Enter')
    assert.equal(await dice.isEnabled(), true, 'Unaffordable machines can still be selected for inspection')
    assert.equal(await confirm.isDisabled(), true, 'Cannot confirm a purchase with insufficient casino chips')
    assert.match(await hint.textContent(), /Dir fehlen 800 Chips/)
    await lucky.press('Enter')
    assert.equal(await panel.getByRole('button', { name: 'Lucky 7 bauen · 2.200 Chips', exact: true }).isEnabled(), true)
    assert.equal(await hint.textContent(), '')
    await dice.press('Enter')
    assert.equal(await raw(), initial)

    const writer = await context.newPage()
    writer.on('pageerror', error => errors.push(error.message))
    await writer.goto(url)
    const changeBalance = balance => writer.evaluate(balance => {
      const key = 'lucky8.v2'
      const save = JSON.parse(localStorage.getItem(key))
      const updated = JSON.stringify({ ...save, balance, revision: save.revision + 1 })
      localStorage.setItem(key, updated)
      return updated
    }, balance)
    const enabled = value => city.waitForFunction(value => {
      const button = document.querySelector('.world-panel[open] .world-panel-actions button')
      return button?.textContent.includes('Dice bauen') && !button.disabled === value
    }, value)
    await changeBalance(330000)
    await enabled(true)
    await confirm.focus()
    const below = await changeBalance(329999)
    await enabled(false)
    assert.match(await hint.textContent(), /Dir fehlen 0,01 Chips/)
    assert.equal(await focused(dice), true, 'Focus returns to the selected machine when confirm is no longer available')
    assert.equal(await raw(), below)
    const exact = await changeBalance(330000)
    await enabled(true)
    assert.equal(await hint.textContent(), '')
    assert.equal(await focused(dice), true)
    assert.equal(await raw(), exact)

    await writer.close()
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
    await confirm.focus()
    try {
      for (let i = 0; i < 4; i++) await city.keyboard.down('Enter')
    } finally {
      await city.keyboard.up('Enter')
    }
    assert.equal(await city.evaluate(() => window.qaAttempts), 1)
    assert.equal(await raw(), exact)
    assert.equal(await panel.isVisible(), true)
    assert.equal(await focused(confirm), true)
    assert.equal(await confirm.isEnabled(), true)
    assert.equal(await dice.getAttribute('aria-pressed'), 'true')
    assert.equal(await hint.textContent(), '')
    assert.equal(await panel.locator('.world-panel-feedback').textContent(), 'Die Aktion wurde nicht gespeichert.')
    assert.equal(await pad.textContent(), 'Stellplatz 2 bebauen')
    await city.evaluate(() => { window.qaReject = false })
    await confirm.press('Enter')
    assert.equal(await city.evaluate(() => window.qaAttempts), 2)
    const previous = JSON.parse(exact)
    const installed = JSON.parse(await raw())
    assert.equal(installed.revision, previous.revision + 1)
    assert.equal(installed.balance, 0)
    assert.equal(installed.duelBalance, previous.duelBalance)
    assert.equal(installed.guestBalance, previous.guestBalance)
    assert.deepEqual(installed.history, previous.history)
    assert.deepEqual(installed.venues.find(venue => venue.id === 'club-08').slots.slice(0, 2), ['slots', 'dice'])
    assert.equal(await panel.isVisible(), false)
    assert.equal(await pad.textContent(), 'Dice spielen')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

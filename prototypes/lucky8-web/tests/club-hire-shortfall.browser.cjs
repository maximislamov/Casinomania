'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
test('offline Club 08 hire affordability updates without losing keyboard focus', async () => {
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
          balance: 100000, duelBalance: 2000000, guestBalance: 3000000,
          tycoon: { owned: true, slots: ['slots'], guests: 0 },
        }))
      }
    })
    await city.goto(url)
    const raw = () => city.evaluate(() => localStorage.getItem('lucky8.v2'))
    const focused = locator => locator.evaluate(node => document.activeElement === node)
    const initial = await raw()
    await city.locator('button[data-world-target="plot-08"]').press('Enter')
    await city.locator('button[data-world-target="office"]').press('Enter')
    const office = city.getByRole('dialog', { name: 'Büro' })
    const panel = city.getByRole('dialog', { name: 'Mitarbeiter einstellen' })
    const hint = panel.locator('.world-panel-hint')
    const feedback = panel.locator('.world-panel-feedback')
    await office.getByRole('button', { name: 'Mitarbeiter einstellen', exact: true }).press('Enter')
    const confirm = panel.locator('.world-panel-actions button').first()
    const back = panel.getByRole('button', { name: 'Zurück zum Büro', exact: true })
    assert.match(await confirm.textContent(), /Mitarbeiter einstellen · 1\.300 Chips/)
    assert.equal(await confirm.isDisabled(), true, 'Cannot hire with insufficient casino chips')
    assert.match(await hint.textContent(), /Dir fehlen 300 Chips/)
    assert.equal(await focused(back), true, 'An unaffordable offer focuses the back action')
    assert.equal(await raw(), initial)
    await back.press('Enter')
    assert.equal(await office.isVisible(), true)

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
    const setStaff = count => writer.evaluate(count => {
      const key = 'lucky8.v2'
      const save = JSON.parse(localStorage.getItem(key))
      const venues = save.venues.map(venue => venue.id === 'club-08' ? { ...venue, staff: [{ role: 'legacy', count }] } : venue)
      const updated = JSON.stringify({ ...save, venues, revision: save.revision + 1 })
      localStorage.setItem(key, updated)
      return updated
    }, count)
    const waitHint = text => city.waitForFunction(text => document.querySelector('.world-panel[open] .world-panel-hint')?.textContent.includes(text), text)
    const enabled = value => city.waitForFunction(value => {
      const button = document.querySelector('.world-panel[open] .world-panel-actions button')
      return button?.textContent.includes('Mitarbeiter einstellen') && !button.disabled === value
    }, value)

    await office.getByRole('button', { name: 'Mitarbeiter einstellen', exact: true }).press('Enter')
    await changeBalance(129999)
    await waitHint('0,01 Chips')
    assert.equal(await confirm.isDisabled(), true)
    await changeBalance(130000)
    await enabled(true)
    assert.equal(await hint.textContent(), '')
    await confirm.focus()
    await changeBalance(129999)
    await enabled(false)
    assert.equal(await focused(back), true, 'Focus returns to back when the offer is no longer available')

    await changeBalance(130000)
    await enabled(true)
    await confirm.focus()
    await setStaff(1)
    await waitHint('700 Chips')
    assert.equal(await confirm.isDisabled(), true)
    assert.equal(await focused(back), true, 'A dearer hire moves focus back as well')
    const ample = await changeBalance(200000)
    await enabled(true)
    assert.equal(await hint.textContent(), '')
    await confirm.focus()
    assert.equal(await raw(), ample)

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
    await confirm.press('Enter')
    assert.equal(await city.evaluate(() => window.qaAttempts), 1)
    assert.equal(await raw(), ample)
    assert.equal(await panel.isVisible(), true)
    assert.equal(await focused(confirm), true)
    assert.equal(await confirm.isEnabled(), true)
    assert.equal(await feedback.textContent(), 'Die Aktion wurde nicht gespeichert.')
    await city.evaluate(() => { window.qaReject = false })
    await confirm.press('Enter')
    assert.equal(await city.evaluate(() => window.qaAttempts), 2)
    const previous = JSON.parse(ample)
    const hired = JSON.parse(await raw())
    assert.equal(hired.revision, previous.revision + 1)
    assert.equal(hired.balance, 0)
    assert.equal(hired.duelBalance, previous.duelBalance)
    assert.equal(hired.guestBalance, previous.guestBalance)
    assert.deepEqual(hired.history, previous.history)
    assert.deepEqual(hired.venues.find(venue => venue.id === 'club-08').slots, previous.venues.find(venue => venue.id === 'club-08').slots)
    assert.equal(hired.venues.find(venue => venue.id === 'club-08').staff.find(item => item.role === 'legacy').count, 2)
    assert.equal(await office.isVisible(), true)

    await changeBalance(500000)
    await office.getByRole('button', { name: 'Mitarbeiter einstellen', exact: true }).press('Enter')
    const full = panel.getByRole('button', { name: 'Team vollständig', exact: true })
    await setStaff(3)
    await full.waitFor()
    assert.equal(await full.isDisabled(), true)
    assert.equal(await hint.textContent(), '')
    assert.equal(await focused(back), true)

    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

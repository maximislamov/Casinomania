'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const raw = page => page.evaluate(() => localStorage.getItem('lucky8.v2'))
const focused = locator => locator.evaluate(node => node === document.activeElement)

test('a failed offline solo settlement can be retried deliberately by keyboard', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' })
    const remote = []
    const errors = []
    context.on('request', request => {
      if (/^https?:/.test(request.url())) remote.push(request.url())
    })
    await context.routeWebSocket(/^wss?:/, socket => {
      remote.push(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
      const random = Crypto.prototype.getRandomValues
      const slots = [0, 0, 16, 0, 8, 0].map(slot => Math.floor((slot + 0.5) / 24 * 2 ** 32))
      let draw = 0
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) return array.fill(slots[draw++ % slots.length])
        return random.call(this, array)
      }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2' && window.qaWrites !== undefined) {
          window.qaWrites++
          if (window.qaReject) throw new DOMException('test quota', 'QuotaExceededError')
        }
        return setItem.call(this, key, value)
      }
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
    })
    await page.goto(url)
    const button = name => page.getByRole('button', { name, exact: true })
    await button('Lucky8 betreten').press('Enter')
    await button('Lucky 7 spielen').press('Enter')
    const spin = button('Drehen')
    const retry = button('Abrechnung erneut speichern')
    const rules = button('Regeln')
    const result = page.locator('.result')
    const repeatAndRelease = async () => {
      try {
        for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      } finally {
        await page.keyboard.up('Enter')
      }
    }
    const writes = () => page.evaluate(() => window.qaWrites)
    await spin.focus()
    await page.keyboard.down('Enter')
    const wager = await raw(page)
    await page.evaluate(() => { window.qaWrites = 0; window.qaReject = true })
    await page.clock.runFor(4000)
    await retry.waitFor()
    assert.equal(await focused(retry), true, 'Retry gets focus when the round button lost it')
    assert.equal(await writes(), 1)
    await repeatAndRelease()
    assert.equal(await writes(), 1, 'Held Enter must not repeat a failed settlement')
    assert.equal(await raw(page), wager)
    await page.keyboard.press('Enter')
    assert.equal(await writes(), 2, 'A fresh press retries once')
    assert.equal(await focused(retry), true)
    assert.equal(await raw(page), wager)

    await page.evaluate(() => { window.qaReject = false })
    await page.keyboard.down('Enter')
    await repeatAndRelease()
    assert.equal(await writes(), 3)
    assert.equal(await retry.isVisible(), false)
    assert.equal(await focused(result), true)
    const before = JSON.parse(wager)
    const paid = JSON.parse(await raw(page))
    assert.equal(paid.revision, before.revision + 1)
    assert.equal(paid.balance, before.balance + 250000)
    assert.equal(paid.duelBalance, before.duelBalance)
    assert.equal(paid.guestBalance, before.guestBalance)
    assert.deepEqual(paid.history.map(({ id, stake, net }) => [id, stake, net]), [['slots', 100, 240000]])
    await page.keyboard.press('Tab')
    assert.equal(await focused(spin), true)

    await page.keyboard.press('Enter')
    await rules.focus()
    await page.evaluate(() => { window.qaReject = true })
    await page.clock.runFor(4000)
    assert.equal(await retry.isVisible(), true)
    assert.equal(await focused(rules), true, 'An intentional focus move to the rules is not overridden')
    await page.evaluate(() => { window.qaReject = false })
    await retry.press('Enter')
    assert.equal(await retry.isVisible(), false)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

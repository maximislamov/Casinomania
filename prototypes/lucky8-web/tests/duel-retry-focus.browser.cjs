'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline local duel retry keeps focus and waits for a fresh Enter', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const remote = []
    context.on('request', (request) => {
      if (/^https?:/.test(request.url())) remote.push(request.url())
    })
    await context.routeWebSocket(/^wss?:/, (socket) => {
      remote.push(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
    })
    await page.goto(url)
    await page.evaluate(() => {
      const mount = window.games.coin.mount
      window.games.coin.mount = (root, api) => mount(root, { ...api, random: () => 0.99 })
      const setItem = Storage.prototype.setItem
      window.settlementAttempts = 0
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2' && window.trackSettlement) {
          window.settlementAttempts++
          if (window.rejectSettlement) throw new DOMException('test quota', 'QuotaExceededError')
        }
        return setItem.call(this, key, value)
      }
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const focused = (locator) => locator.evaluate((element) => element === document.activeElement)
    const attempts = () => page.evaluate(() => window.settlementAttempts)
    const repeatEnter = async () => {
      for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
    }
    await button('Lucky8 betreten').press('Enter')
    await button('Coin Clash spielen').press('Enter')
    await button('Ein Ger\u00e4t').press('Enter')
    await button('Kopf').press('Enter')
    await button('Ich bin Spieler 2').press('Enter')
    const wager = await saved(page)
    const retry = button('Abrechnung erneut speichern')
    const result = page.locator('.stake .result')
    const pending = page.getByRole('heading', { name: 'Abrechnung ausstehend', exact: true })
    const rematch = button('Revanche')
    await page.evaluate(() => {
      window.trackSettlement = true
      window.rejectSettlement = true
    })
    await button('M\u00fcnze werfen').focus()
    await page.keyboard.down('Enter')
    await retry.waitFor()
    assert.equal(await focused(retry), true, 'A failed write should focus the retry button')
    assert.equal(await pending.isVisible(), true)
    assert.equal(await rematch.isVisible(), false)
    await repeatEnter()
    assert.equal(await attempts(), 1, 'Held Enter must not retry the write')
    assert.deepEqual(await saved(page), wager)
    await page.keyboard.press('Enter')
    assert.equal(await attempts(), 2, 'Fresh Enter retries one time')
    assert.equal(await focused(retry), true, 'A second failure should keep the retry button focused')
    assert.equal(await pending.isVisible(), true)
    assert.equal(await rematch.isVisible(), false)
    assert.deepEqual(await saved(page), wager)

    await page.evaluate(() => { window.rejectSettlement = false })
    await page.keyboard.down('Enter')
    assert.equal(await focused(result), true, 'Completed retry should focus the saved result summary')
    await repeatEnter()
    assert.equal(await pending.isVisible(), false)
    assert.equal(await rematch.isVisible(), true)
    assert.equal(await retry.isVisible(), false)
    assert.equal(await attempts(), 3)
    const after = await saved(page)
    assert.equal(after.revision, wager.revision + 1)
    assert.equal(after.balance, wager.balance)
    assert.equal(after.duelBalance, 990000)
    assert.equal(after.guestBalance, 1010000)
    assert.deepEqual(after.history.map(({ id, stake, net }) => ({ id, stake, net })), [{ id: 'coin', stake: 100, net: -10000 }])
    await page.keyboard.press('Tab')
    assert.equal(await focused(button('Zur Auswahl')), true, 'Tab should reach the local result actions')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline Mines uses arrows within the board and Tab to cash out without repeating Enter', async () => {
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
      const mount = window.games.mines.mount
      // Always mine the highest-numbered tiles.
      window.games.mines.mount = (root, api) => mount(root, { ...api, random: () => 0.99 })
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const tile = (n) => button(`Feld ${n}`)
    const focused = (locator) => locator.evaluate((element) => element === document.activeElement)
    const boardStops = () => page.locator('.risk-board button[tabindex="0"]:enabled').count()
    const repeatEnter = async () => {
      for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
    }
    await button('Lucky8 betreten').press('Enter')
    await button('Mines spielen').press('Enter')
    await button('Start').focus()
    await page.keyboard.down('Enter')
    assert.equal(await focused(tile(1)), true, 'Starting should focus the first covered tile')
    const wager = await saved(page)
    await repeatEnter()
    const found = page.locator('.risk-found')
    assert.equal(await found.textContent(), '0', 'Held Enter must not reveal the first tile')
    assert.equal(await boardStops(), 1)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focused(tile(7)), true)
    await page.keyboard.down('Enter')
    assert.equal(await focused(tile(8)), true, 'Revealing a safe tile should focus the next covered tile')
    await repeatEnter()
    assert.equal(await found.textContent(), '1', 'Held Enter must not reveal an extra tile')
    assert.deepEqual(await saved(page), wager)
    await page.keyboard.press('ArrowLeft')
    assert.equal(await focused(tile(6)), true, 'Arrow navigation should skip the revealed tile')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await focused(tile(6)), true, 'Left cannot wrap to the prior row')
    const cash = page.getByRole('button', { name: /^Auszahlen / })
    await page.keyboard.press('Tab')
    assert.equal(await focused(cash), true, 'One Tab must reach Cash Out')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await focused(tile(6)), true, 'Shift+Tab should return to the last field')
    await page.keyboard.press('Tab')
    await page.keyboard.down('Enter')
    const restart = button('Neue Runde')
    assert.equal(await focused(restart), true)
    await repeatEnter()
    const cashed = await saved(page)
    assert.equal(cashed.revision, wager.revision + 1)
    assert.equal(cashed.balance, wager.balance + 12100)
    assert.equal(cashed.duelBalance, wager.duelBalance)
    assert.equal(cashed.guestBalance, wager.guestBalance)
    assert.deepEqual(cashed.history.map(({ id, stake, net }) => ({ id, stake, net })), [{ id: 'mines', stake: 100, net: 2100 }])
    assert.equal(await boardStops(), 0)

    await page.keyboard.press('Enter')
    assert.equal(await focused(tile(1)), true)
    const secondWager = await saved(page)
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
    assert.equal(await focused(tile(21)), true)
    await page.keyboard.down('Enter')
    assert.equal(await focused(restart), true, 'Hitting a mine should focus New Round')
    await repeatEnter()
    const lost = await saved(page)
    assert.equal(lost.revision, secondWager.revision + 1)
    assert.equal(lost.balance, secondWager.balance)
    assert.equal(lost.history.length, 2)
    assert.equal(lost.history[0].net, -10000)
    assert.equal(await boardStops(), 0)
    await button('20').press('Enter')
    await restart.press('Enter')
    const lastWager = await saved(page)
    for (let i = 1; i <= 4; i++) {
      assert.equal(await focused(tile(i)), true)
      await page.keyboard.press('Enter')
    }
    assert.equal(await focused(tile(5)), true)
    await page.keyboard.down('Enter')
    assert.equal(await page.locator('.risk-mines').getAttribute('data-state'), 'cashed')
    assert.equal(await focused(restart), true, 'The last safe tile should cash out and return focus')
    await repeatEnter()
    const auto = await saved(page)
    assert.equal(auto.revision, lastWager.revision + 1)
    assert.equal(auto.history.length, 3)
    assert.equal(await boardStops(), 0)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

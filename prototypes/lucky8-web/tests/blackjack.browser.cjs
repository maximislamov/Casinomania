'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline Blackjack keeps keyboard focus between actions without repeating Enter', async () => {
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
      const mount = window.games.blackjack.mount
      // Deal 8, 9, 7, 9, then 2 on the first Hit. The real game still shuffles and scores.
      const swaps = [6, 7, 5, 20, 0]
      let step = 0
      window.games.blackjack.mount = (root, api) => mount(root, {
        ...api,
        random() {
          const i = step++ % 51
          return i < swaps.length ? (swaps[i] + 0.5) / (52 - i) : 0.999999
        },
      })
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const focused = (locator) => locator.evaluate((element) => element === document.activeElement)
    const waitForTurn = () => page.getByText('Dein Zug', { exact: true }).waitFor()
    const repeatEnter = async () => {
      for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
    }
    await button('Lucky8 betreten').press('Enter')
    await button('Blackjack spielen').press('Enter')
    const start = button('Runde starten')
    const hit = button('Ziehen')
    const stand = button('Halten')
    const total = page.locator('.cards-player-zone .cards-total')
    await start.focus()
    await page.keyboard.down('Enter')
    await waitForTurn()
    assert.equal(await focused(hit), true, 'Initial deal should focus Hit')
    const started = await saved(page)
    await repeatEnter()
    assert.equal(await total.textContent(), '15', 'Held Enter must not draw a card')
    assert.deepEqual(await saved(page), started)

    await page.keyboard.down('Enter')
    await waitForTurn()
    assert.equal(await focused(hit), true, 'After drawing, focus should return to Hit')
    await repeatEnter()
    assert.equal(await total.textContent(), '17', 'A fresh Enter draws exactly one card')
    await page.keyboard.press('Tab')
    assert.equal(await focused(stand), true, 'Tab should reach Stand')
    await page.keyboard.down('Enter')
    await start.and(page.locator(':enabled')).waitFor()
    assert.equal(await focused(start), true, 'End of the round should focus Start')
    await repeatEnter()
    const settled = await saved(page)
    assert.equal(settled.revision, started.revision + 1)
    assert.equal(settled.balance, started.balance)
    assert.equal(settled.count, 1)
    assert.deepEqual(settled.history.map(({ id, stake, net }) => ({ id, stake, net })), [{ id: 'blackjack', stake: 100, net: -10000 }])
    assert.equal(settled.duelBalance, started.duelBalance)
    assert.equal(settled.guestBalance, started.guestBalance)

    await page.keyboard.press('Enter')
    const rules = button('Regeln')
    await rules.focus()
    await waitForTurn()
    assert.equal(await focused(rules), true, 'Dealing must not steal focus from Rules')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

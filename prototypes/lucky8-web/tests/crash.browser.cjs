'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline Crash keeps Start and Cash Out reachable without repeating Enter', async () => {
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
    })
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await page.goto(url)
    await page.evaluate(() => {
      const mount = window.games.crash.mount
      window.crashSamples = 0
      window.games.crash.mount = (root, api) => mount(root, {
        ...api,
        random: () => window.crashSamples++ === 0 ? 0.99 : 0.5,
      })
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const focused = (locator) => locator.evaluate((element) => element === document.activeElement)
    const samplesUsed = () => page.evaluate(() => window.crashSamples)
    const repeatEnter = async () => {
      for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
    }
    await button('Lucky8 betreten').press('Enter')
    await button('Crash spielen').press('Enter')
    const start = button('Start')
    const cash = page.locator('.risk-cashout')
    const status = () => page.locator('.risk-crash').getAttribute('data-state')
    await start.focus()
    await page.keyboard.down('Enter')
    assert.equal(await focused(cash), true, 'Starting the timed round should focus Cash Out')
    const wager = await saved(page)
    await repeatEnter()
    assert.equal(await status(), 'running', 'Held Enter must not cash out')
    assert.deepEqual(await saved(page), wager)

    await page.clock.runFor(1000)
    await page.keyboard.down('Enter')
    assert.equal(await status(), 'cashed')
    assert.equal(await focused(start), true, 'Cash Out should return focus to Start')
    await repeatEnter()
    assert.equal(await samplesUsed(), 1, 'Held Enter after Cash Out must not launch again')
    const cashed = await saved(page)
    assert.equal(cashed.revision, wager.revision + 1)
    assert.equal(cashed.balance, wager.balance + 14600)
    assert.equal(cashed.duelBalance, wager.duelBalance)
    assert.equal(cashed.guestBalance, wager.guestBalance)
    assert.deepEqual(cashed.history.map(({ id, stake, net }) => ({ id, stake, net })), [{ id: 'crash', stake: 100, net: 4600 }])

    await page.keyboard.down('Enter')
    const secondWager = await saved(page)
    assert.equal(secondWager.balance, cashed.balance - 10000)
    await page.clock.runFor(1900)
    assert.equal(await status(), 'crashed')
    assert.equal(await focused(start), true, 'Automatic crash should return focus to Start')
    await repeatEnter()
    assert.equal(await samplesUsed(), 2)
    const crashed = await saved(page)
    assert.equal(crashed.revision, secondWager.revision + 1)
    assert.equal(crashed.balance, secondWager.balance)
    assert.equal(crashed.history.length, 2)
    assert.equal(crashed.history[0].net, -10000)

    await page.keyboard.press('Enter')
    const rules = button('Regeln')
    await rules.focus()
    await page.clock.runFor(1900)
    assert.equal(await status(), 'crashed')
    assert.equal(await focused(rules), true, 'Automatic crash must not steal focus from Rules')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

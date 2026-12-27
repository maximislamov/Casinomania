'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline Hi-Lo keeps focus on an available action without repeating Enter', async () => {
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
      const mount = window.games.hilo.mount
      // The real table draws 8, then 6, then an ace; suits are immaterial.
      const samples = [0.5, 0, 0.35, 0, 0.99, 0]
      window.hiloDrawSamples = 0
      window.games.hilo.mount = (root, api) => mount(root, {
        ...api,
        random: () => samples[window.hiloDrawSamples++ % samples.length],
      })
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const focused = (locator) => locator.evaluate((element) => element === document.activeElement)
    const samplesUsed = () => page.evaluate(() => window.hiloDrawSamples)
    const repeatEnter = async () => {
      for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
    }
    await button('Lucky8 betreten').press('Enter')
    await button('Hi-Lo spielen').press('Enter')
    const start = button('Start')
    const high = button('▲ Höher')
    const low = button('▼ Niedriger')
    const cash = page.getByRole('button', { name: /^Auszahlen / })
    const rank = page.locator('.cards-hilo-current .cards-card-corner-top span')
    const status = page.locator('.cards-hilo .cards-status')
    await start.focus()
    await page.keyboard.down('Enter')
    await high.waitFor()
    assert.equal(await focused(high), true, 'Starting should focus the first available prediction')
    assert.equal(await rank.textContent(), '8')
    await repeatEnter()
    assert.equal(await samplesUsed(), 2, 'Holding Enter across Start must not make a prediction')
    const started = await saved(page)

    await page.keyboard.press('Tab')
    assert.equal(await focused(low), true)
    await page.keyboard.down('Enter')
    await status.getByText(/^Richtig/).waitFor()
    assert.equal(await rank.textContent(), '6')
    assert.equal(await focused(low), true, 'Keep the previous prediction if it is still available')
    await repeatEnter()
    assert.equal(await samplesUsed(), 4)

    await page.keyboard.press('Shift+Tab')
    assert.equal(await focused(high), true)
    await page.keyboard.down('Enter')
    await rank.getByText('A', { exact: true }).waitFor()
    assert.equal(await high.isDisabled(), true)
    assert.equal(await focused(low), true, 'When Higher is impossible, focus Lower')
    await repeatEnter()
    assert.equal(await samplesUsed(), 6, 'Do not select Lower with the Enter that guessed Higher')
    assert.deepEqual(await saved(page), started)

    await page.keyboard.press('Tab')
    assert.equal(await focused(cash), true)
    await page.keyboard.down('Enter')
    await start.and(page.locator(':enabled')).waitFor()
    assert.equal(await focused(start), true, 'After cashout the next Start should be focused')
    await repeatEnter()
    assert.equal(await samplesUsed(), 6, 'Held Enter after cashout must not deal again')
    const settled = await saved(page)
    assert.equal(settled.revision, started.revision + 1)
    assert.equal(settled.balance, started.balance + 32400)
    assert.equal(settled.duelBalance, started.duelBalance)
    assert.equal(settled.guestBalance, started.guestBalance)
    assert.deepEqual(settled.history.map(({ id, stake, net }) => ({ id, stake, net })), [{ id: 'hilo', stake: 100, net: 22400 }])
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

for (const [id, title, localDuel] of [['crash', 'Crash', false], ['coin', 'Coin Clash', true]]) {
  test(`offline ${title} completes a confirmed exit only after saving`, async () => {
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    try {
      const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
      const remote = []
      context.on('request', request => {
        if (/^https?:/.test(request.url())) remote.push(request.url())
      })
      await context.routeWebSocket(/^wss?:/, socket => {
        remote.push(socket.url())
        return socket.close()
      })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
          return getContext.call(this, kind, ...args)
        }
        const setItem = Storage.prototype.setItem
        window.writeAttempts = 0
        Storage.prototype.setItem = function (key, value) {
          if (key === 'lucky8.v2' && window.trackWrites) {
            window.writeAttempts++
            if (window.rejectWrites) throw new DOMException('test quota', 'QuotaExceededError')
          }
          return setItem.call(this, key, value)
        }
      })
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
      await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
      await page.goto(url)
      const button = name => page.getByRole('button', { name, exact: true })
      const press = name => button(name).press('Enter')
      const attempts = () => page.evaluate(() => window.writeAttempts)
      const focused = locator => locator.evaluate(el => document.activeElement === el)
      await press('Lucky8 betreten')
      await press(`${title} spielen`)
      await press(localDuel ? 'Ein Ger\u00e4t' : 'Start')
      const wager = await saved(page)
      const back = button('Zur 3D-Welt')
      const retry = button('Abrechnung erneut speichern')
      await back.press('Enter')
      await press('Weiterspielen')
      assert.equal(await back.isVisible(), true)
      assert.deepEqual(await saved(page), wager)

      await page.evaluate(() => {
        window.trackWrites = true
        window.rejectWrites = true
      })
      await back.press('Enter')
      const confirm = button('Verlassen')
      await confirm.focus()
      await page.keyboard.down('Enter')
      await retry.waitFor()
      const retryHasFocus = await focused(retry)
      assert.equal(await back.isVisible(), true)
      for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
      const failedAttempts = await attempts()
      assert.deepEqual(await saved(page), wager)
      await button('Verlauf').press('Enter')
      assert.equal(await back.isVisible(), true, 'A different destination cannot override the confirmed exit')
      await page.evaluate(() => { window.rejectWrites = false })
      await retry.press('Enter')
      assert.equal(await back.isVisible(), false, 'The successful retry should complete the confirmed exit')
      assert.equal(await button(`${title} spielen`).isVisible(), true, 'Return to the same hall')
      assert.equal(retryHasFocus, true)
      assert.equal(failedAttempts, 1, 'Held Enter must not retry the exit write')
      assert.equal(await attempts(), 2)
      const settled = await saved(page)
      assert.equal(settled.revision, wager.revision + 1)
      assert.equal(settled.balance, localDuel ? 1000000 : 990000)
      assert.equal(settled.duelBalance, 1000000)
      assert.equal(settled.guestBalance, 1000000)
      assert.deepEqual(settled.history.map(({ id, stake, net }) => ({ id, stake, net })),
        localDuel ? [] : [{ id, stake: 100, net: -10000 }])
      assert.deepEqual(errors, [])
      assert.deepEqual(remote, [])
    } finally {
      await browser.close()
    }
  })
}

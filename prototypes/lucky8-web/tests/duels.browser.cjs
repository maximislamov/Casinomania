'use strict'

const assert = require('node:assert/strict')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(join(__dirname, '../dist/Lucky8-3D.html')).href

test('all four local duel boards pay the expected side without spending casino chips', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    const errors = []
    const remote = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => { if (/^https?:/.test(request.url())) remote.push(request.url()) })
    page.on('websocket', (socket) => remote.push(socket.url()))
    await page.goto(url)
    await page.evaluate(() => {
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) {
          window.duelSampleCount++
          array[0] = window.duelSample
          return array
        }
        return random.call(this, array)
      }
    })
    const cases = [
      { id: 'coin', first: 0, second: 0, sample: 0, draws: 10, net: 10000, wallet: 1010000, result: /Spieler 1 gewinnt/ },
      { id: 'duel', first: 2, second: 0, sample: 0, draws: 10, net: -10000, wallet: 1000000, result: /Spieler 2 gewinnt/ },
      { id: 'blitz', first: 0, second: 0, sample: 0, draws: 14, net: 0, wallet: 1000000, result: /Unentschieden/ },
      { id: 'gold', first: 4, second: 0, sample: 0x80000000, draws: 10, net: 10000, wallet: 1010000, result: /Spieler 1 gewinnt/ },
    ]
    for (const { id, first, second, sample, draws, net, wallet, result } of cases) {
      await page.evaluate(({ id, sample }) => {
        window.duelSample = sample
        window.duelSampleCount = 0
        navigate(id)
      }, { id, sample })
      await page.locator('[data-do="local"]').click()
      await page.locator(`[data-do="move-${first}"]`).click()
      await page.locator('[data-do="pass"]').click()
      await page.locator(`[data-do="move-${second}"]`).click()
      assert.match(await page.locator('.duo-body h3').textContent(), result)
      assert.equal(await page.evaluate(() => window.duelSampleCount), draws)
      const save = await page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
      assert.equal(save.balance, 1000000)
      assert.equal(save.duelBalance, wallet)
      assert.equal(save.guestBalance, 2000000 - wallet)
      assert.deepEqual([save.history[0].id, save.history[0].net], [id, net])
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

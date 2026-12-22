'use strict'

const assert = require('node:assert/strict')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(join(__dirname, '../dist/Lucky8-3D.html')).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

for (const id of ['slots', 'coin']) {
  test(`offline ${id} settlement retries after a failed write without paying twice`, async () => {
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    try {
      const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(url)
      await page.evaluate((id) => {
        // Control the minigame outcome while exercising the real browser host and storage.
        window.games[id] = { mount(_root, api) { window.roundApi = api } }
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (key === 'lucky8.v2' && window.failV2Write) throw new DOMException('test quota', 'QuotaExceededError')
          return setItem.call(this, key, value)
        }
        navigate(id)
      }, id)

      const duel = id === 'coin'
      assert.equal(await page.evaluate((localDuel) => window.roundApi.start(localDuel), duel), 100)
      const wagerSaved = await saved(page)
      assert.equal(wagerSaved.balance, duel ? 1000000 : 990000)
      assert.equal(wagerSaved.duelBalance, duel ? 990000 : 1000000)
      assert.equal(wagerSaved.guestBalance, duel ? 990000 : 1000000)

      await page.evaluate((duel) => {
        window.failV2Write = true
        if (duel) window.roundApi.refund()
        else window.roundApi.finish(25, 'Lucky 7')
      }, duel)
      const retry = page.locator('#retry-settlement button')
      await retry.waitFor({ state: 'visible' })
      await retry.click()
      assert.equal(await page.locator('.result').textContent(), 'Abrechnung nicht gespeichert. Bitte erneut versuchen.')
      assert.deepEqual(await saved(page), wagerSaved)
      await page.getByRole('button', { name: 'Zur 3D-Welt' }).click()
      assert.equal(await retry.isVisible(), true, 'navigation must not discard an unsaved settlement')
      await page.evaluate(() => {
        window.roundApi.finish(0, 'duplicate result')
        window.roundApi.refund()
      })
      assert.deepEqual(await saved(page), wagerSaved)

      await page.evaluate(() => { window.failV2Write = false })
      await retry.click()
      await retry.waitFor({ state: 'hidden' })
      const settled = await saved(page)
      assert.equal(settled.revision, wagerSaved.revision + 1)
      assert.equal(settled.duelBalance, 1000000)
      assert.equal(settled.guestBalance, 1000000)
      if (duel) {
        assert.equal(await page.locator('.result').textContent(), 'Einsatz zurück')
        assert.equal(settled.balance, 1000000)
        assert.equal(settled.count, 0)
        assert.deepEqual(settled.history, [])
      } else {
        assert.match(await page.locator('.result').textContent(), /^Lucky 7/)
        assert.equal(settled.balance, 1240000)
        assert.equal(settled.count, 1)
        assert.equal(settled.wins, 1)
        assert.deepEqual(settled.history.map(({ id, stake, net }) => ({ id, stake, net })), [
          { id: 'slots', stake: 100, net: 240000 },
        ])
      }
      await page.evaluate(() => {
        window.roundApi.refund()
        window.roundApi.finish(25, 'duplicate result')
      })
      assert.deepEqual(await saved(page), settled)
      await page.reload()
      assert.deepEqual(await saved(page), settled)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  })
}

const localDuels = [
  ['coin', 'Kopf', /werfen$/],
  ['duel', /^Sicher/, /^Risiko/],
  ['blitz', 'Ziehen', 'Halten'],
  ['gold', '1', '2'],
]

for (const [id, first, second] of localDuels) {
  test(`offline local ${id} shows the result only after a successful settlement`, async () => {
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
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (key === 'lucky8.v2' && window.failV2Write) throw new DOMException('test quota', 'QuotaExceededError')
          return setItem.call(this, key, value)
        }
        const random = Crypto.prototype.getRandomValues
        window.qaDuelRandomCalls = 0
        Crypto.prototype.getRandomValues = function (array) {
          if (!(array instanceof Uint32Array) || array.length !== 1) return random.call(this, array)
          window.qaDuelRandomCalls++
          return array.fill(window.qaDuelSample ?? 0xffffffff)
        }
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
          return getContext.call(this, kind, ...args)
        }
      })
      await page.goto(url)
      const target = (key) => page.locator(`.world-fallback [data-world-target="${key}"]`)
      await target('entrance').click()
      await target(id).click()
      const board = page.locator('#board')
      const action = (name) => board.getByRole('button', { name, exact: typeof name === 'string' })
      await action('Ein Ger\u00e4t').click()
      await action(first).click()
      await action('Ich bin Spieler 2').click()
      const rawSave = () => page.evaluate(() => localStorage.getItem('lucky8.v2'))
      const debited = await rawSave()
      const wagerSaved = JSON.parse(debited)
      assert.deepEqual([wagerSaved.balance, wagerSaved.duelBalance, wagerSaved.guestBalance], [1000000, 990000, 990000])

      await page.evaluate(() => { window.failV2Write = true })
      await action(second).click()
      const retry = page.locator('#retry-settlement button')
      await retry.waitFor()
      assert.equal(await action('Revanche').count(), 0, 'A failed save must not offer a rematch')
      assert.equal(await board.getByRole('heading', { name: 'Abrechnung ausstehend' }).count(), 1)
      assert.equal(await rawSave(), debited)
      const randomCalls = await page.evaluate(() => window.qaDuelRandomCalls)
      await retry.click()
      assert.equal(await rawSave(), debited)
      assert.equal(await retry.isVisible(), true)

      await page.evaluate(() => { window.failV2Write = false; window.qaDuelSample = 0 })
      await retry.click()
      await action('Revanche').waitFor()
      assert.equal(await board.getByRole('heading', { name: 'Spieler 2 gewinnt!' }).count(), 1)
      assert.equal(await board.getByText('Spieler 2 \u00b7 10.100 Chips', { exact: true }).count(), 1)
      assert.equal(await retry.isVisible(), false)
      assert.equal(await page.evaluate(() => window.qaDuelRandomCalls), randomCalls)
      const after = await saved(page)
      assert.deepEqual([after.revision, after.balance, after.duelBalance, after.guestBalance],
        [wagerSaved.revision + 1, 1000000, 990000, 1010000])
      assert.equal(after.history.length, wagerSaved.history.length + 1)
      assert.deepEqual({ id: after.history[0].id, stake: after.history[0].stake, net: after.history[0].net },
        { id, stake: 100, net: -10000 })
      assert.deepEqual(errors, [])
      assert.deepEqual(remote, [])
    } finally {
      await browser.close()
    }
  })
}

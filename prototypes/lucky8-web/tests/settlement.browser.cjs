'use strict'

const assert = require('node:assert/strict')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(join(__dirname, '../dist/Lucky8-3D.html')).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline Roulette reduces motion without changing settlement', async () => {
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
    await page.goto(url)
    await page.evaluate(() => {
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (!(array instanceof Uint32Array) || array.length !== 1) return random.call(this, array)
        return array.fill(Math.floor(32.5 / 37 * 2 ** 32))
      }
      navigate('roulette')
    })
    const canvas = page.locator('.spin-wheel-canvas')
    const play = page.locator('.spin-spin-button')
    const playing = page.locator('.stake.playing')
    const badge = page.locator('.spin-result-badge')
    for (const reduced of [true, false]) {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
      const before = await saved(page)
      await play.click()
      await playing.waitFor()
      assert.equal(await badge.evaluate((node) => getComputedStyle(node).opacity), '0')
      assert.equal(await page.locator('.spin-number-select').isDisabled(), true)
      const frames = await canvas.evaluate(async (node) => {
        const images = new Set()
        for (let i = 0; i < 5; i++) {
          await new Promise(requestAnimationFrame)
          images.add(node.toDataURL())
        }
        return [...images]
      })
      assert.equal(frames.length === 1, reduced, 'Only the reduced-motion Roulette wheel stays visually still')
      await playing.waitFor({ state: 'detached', timeout: 10000 })
      assert.equal(await badge.textContent(), '32 Rot')
      const appearance = await badge.evaluate((node) => {
        const style = getComputedStyle(node)
        return [style.animationName, style.opacity, style.transform]
      })
      if (reduced) {
        assert.deepEqual(appearance, ['none', '1', 'none'], 'Reduced-motion result badge must be fully visible')
        assert.notEqual(await canvas.evaluate((node) => node.toDataURL()), frames[0], 'The wheel reveals the result after the spin')
      } else assert.equal(appearance[0], 'spin-badge-in')
      const after = await saved(page)
      assert.equal(after.history.length, before.history.length + 1)
      const { id, stake, net } = after.history[0]
      assert.deepEqual([id, stake, net], ['roulette', 100, 10000])
      assert.deepEqual([after.balance, after.duelBalance, after.guestBalance],
        [before.balance + 10000, before.duelBalance, before.guestBalance])
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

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

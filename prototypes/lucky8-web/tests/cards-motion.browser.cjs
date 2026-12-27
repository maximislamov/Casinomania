'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline Blackjack and Hi-Lo reduce movement without changing reveal timing', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  const outcomes = []
  try {
    for (const reducedMotion of ['reduce', 'no-preference']) {
      const context = await browser.newContext({ reducedMotion, offline: true, serviceWorkers: 'block' })
      const reduced = reducedMotion === 'reduce'
      const remote = []
      context.on('request', (request) => {
        if (/^https?:/.test(request.url())) remote.push(request.url())
      })
      await context.routeWebSocket(/^wss?:/, (socket) => {
        remote.push(socket.url())
        return socket.close()
      })
      try {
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
          window.cardSounds = []
          const blackjack = window.games.blackjack.mount
          const swaps = [6, 7, 5, 20, 0]
          let step = 0
          const sound = name => window.cardSounds.push(name)
          window.games.blackjack.mount = (root, api) => blackjack(root, {
            ...api, sound,
            random() {
              const i = step++ % 51
              return i < swaps.length ? (swaps[i] + 0.5) / (52 - i) : 0.999999
            },
          })
          const hilo = window.games.hilo.mount
          const samples = [0.5, 0, 0.35, 0]
          let draw = 0
          window.games.hilo.mount = (root, api) => hilo(root, { ...api, sound, random: () => samples[draw++] })
        })
        const button = name => page.getByRole('button', { name, exact: true })
        const press = name => button(name).press('Enter')
        const style = (selector, property, pseudo = null) => page.locator(selector).evaluate((el, [prop, part]) => getComputedStyle(el, part)[prop], [property, pseudo])
        const status = () => page.locator('.cards-status').textContent()
        await press('Lucky8 betreten')
        await press('Blackjack spielen')
        assert.equal(await style('.cards-table', 'animationName', '::after'), reduced ? 'none' : 'cards-spin')
        await press('Runde starten')
        const playerCards = page.locator('.cards-player-hand .cards-card')
        await page.clock.runFor(259)
        assert.equal(await playerCards.count(), 0)
        await page.clock.runFor(1)
        assert.equal(await playerCards.count(), 1)
        assert.equal(await style('.cards-player-hand .cards-card-enter', 'animationName'), reduced ? 'none' : 'cards-card-enter')
        if (reduced) assert.equal(await style('.cards-player-hand .cards-card-enter', 'opacity'), '1')
        await page.clock.runFor(1169)
        assert.equal(await button('Halten').isEnabled(), false)
        assert.equal(await page.locator('.cards-dealer-zone .cards-total').textContent(), '9+?')
        const hole = '.cards-dealer-hand .cards-card-down .cards-card-inner'
        assert.equal(await style(hole, 'transitionDuration'), reduced ? '0s' : '0.48s')
        assert.equal(await style(hole, 'transform'), 'matrix3d(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1)')
        await page.clock.runFor(1)
        assert.equal(await status(), 'Dein Zug')
        await press('Halten')
        assert.equal(await page.locator('.cards-dealer-zone .cards-total').textContent(), '18')
        await page.clock.runFor(680)
        assert.equal(await status(), 'Dealer gewinnt')

        await press('Zur 3D-Welt')
        await press('Hi-Lo spielen')
        assert.equal(await style('.cards-hilo-panel', 'animationName', '::after'), reduced ? 'none' : 'cards-spin')
        assert.equal(await style('.cards-multi-orb', 'animationName'), reduced ? 'none' : 'cards-pulse')
        assert.equal(await style('.cards-multi-orb', 'animationName', '::before'), reduced ? 'none' : 'cards-spin')
        await press('Start')
        assert.equal(await page.locator('.cards-odds-fill').first().evaluate(el => getComputedStyle(el).transitionDuration), reduced ? '0s' : '0.3s')
        await press('\u25bc Niedriger')
        const next = page.locator('.cards-hilo-next')
        await page.clock.runFor(429)
        assert.equal(await next.locator('.cards-card-down').count(), 1)
        await page.clock.runFor(1)
        assert.equal(await next.locator('.cards-card-down').count(), 0)
        assert.equal(await next.locator('.cards-card-corner-top span').textContent(), '6')
        assert.equal(await style('.cards-hilo-next .cards-card-enter', 'animationName'), reduced ? 'none' : 'cards-card-enter')
        await page.clock.runFor(539)
        const cashout = page.getByRole('button', { name: /^Auszahlen/ })
        assert.equal(await cashout.isEnabled(), false)
        await page.clock.runFor(1)
        assert.equal(await cashout.isEnabled(), true)
        await cashout.press('Enter')
        const save = await saved(page)
        assert.deepEqual(save.history.map(({ id, net }) => [id, net]), [['hilo', 10800], ['blackjack', -10000]])
        assert.equal(save.duelBalance, 1000000)
        assert.equal(save.guestBalance, 1000000)
        outcomes.push({ balance: save.balance, sounds: await page.evaluate(() => window.cardSounds) })
        assert.deepEqual(errors, [])
        assert.deepEqual(remote, [])
      } finally {
        await context.close()
      }
    }
    assert.deepEqual(outcomes[0], outcomes[1])
  } finally {
    await browser.close()
  }
})

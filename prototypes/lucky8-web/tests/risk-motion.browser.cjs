'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline Crash and Mines reduce movement without changing outcomes', async () => {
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
          window.riskSounds = []
          for (const id of ['crash', 'mines']) {
            const mount = window.games[id].mount
            window.games[id].mount = (root, api) => mount(root, {
              ...api,
              random: () => id === 'crash' ? 0.5 : 0.99,
              sound: (name) => { window.riskSounds.push(name) },
            })
          }
        })
        const button = name => page.getByRole('button', { name, exact: true })
        const press = name => button(name).press('Enter')
        const animation = (selector, pseudo) => page.locator(selector).evaluate((el, arg) => getComputedStyle(el, arg).animationName, pseudo)
        const trajectory = () => page.locator('.risk-curve-live').getAttribute('d')
        const rocket = () => page.locator('.risk-rocket').evaluate(el => [el.style.left, el.style.top])
        await press('Lucky8 betreten')
        await press('Crash spielen')
        await press('Start')
        const initialPath = await trajectory()
        const initialRocket = await rocket()
        await page.clock.runFor(1000)
        assert.equal((await trajectory()) === initialPath, reduced, 'Only the visual trajectory should be frozen')
        assert.equal((await rocket()).join() === initialRocket.join(), reduced)
        assert.equal(await animation('.risk-crash', '::before'), reduced ? 'none' : 'risk-aurora')
        assert.equal(await animation('.risk-flame-outer'), reduced ? 'none' : 'risk-flame-flicker')
        const hud = await page.locator('.risk-multiplier').textContent()
        assert.match(hud, /^1,4[56]\u00d7$/)
        await page.locator('.risk-cashout').press('Enter')
        assert.equal(await page.locator('.risk-crash').getAttribute('data-state'), 'cashed')
        assert.equal(await page.locator('.risk-multiplier').textContent(), '1,46\u00d7')
        await press('Start')
        await page.clock.runFor(1700)
        assert.equal(await page.locator('.risk-crash').getAttribute('data-state'), 'running')
        await page.clock.runFor(50)
        assert.equal(await page.locator('.risk-crash').getAttribute('data-state'), 'crashed')
        assert.equal(await page.locator('.risk-multiplier').textContent(), '1,94\u00d7')
        assert.equal(await animation('.risk-stage'), reduced ? 'none' : 'risk-shake')
        assert.equal(await animation('.risk-rocket-svg'), reduced ? 'none' : 'risk-crash-spin')
        assert.equal(await animation('.risk-splash'), reduced ? 'none' : 'risk-splash-pop')
        assert.equal(await page.locator('.risk-splash').textContent(), 'CRASH')
        if (reduced) {
          assert.equal(await trajectory(), initialPath)
          assert.deepEqual(await rocket(), initialRocket)
          assert.equal(await page.locator('.risk-splash').evaluate(el => getComputedStyle(el).opacity), '1')
        }

        await press('Zur 3D-Welt')
        await press('Mines spielen')
        await press('Start')
        await press('Feld 1')
        assert.equal(await page.locator('.risk-found').textContent(), '1')
        assert.equal(await animation('.risk-tile.risk-safe .risk-gem-svg'), reduced ? 'none' : 'risk-gem-pop')
        await page.locator('.risk-mines-cashout').press('Enter')
        assert.equal(await page.locator('.risk-mines').getAttribute('data-state'), 'cashed')
        await press('Neue Runde')
        await press('Feld 25')
        assert.equal(await page.locator('.risk-mines').getAttribute('data-state'), 'lost')
        assert.equal(await animation('.risk-mine-hit'), reduced ? 'none' : 'risk-mine-blast')
        assert.equal(await animation('.risk-mine-hit .risk-mine-core'), reduced ? 'none' : 'risk-dot-pulse')
        assert.equal(await page.locator('.risk-mine-hit .risk-mine-svg').isVisible(), true)

        const save = await saved(page)
        assert.deepEqual(save.history.map(({ id, net }) => [id, net]), [
          ['mines', -10000], ['mines', 2100], ['crash', -10000], ['crash', 4600],
        ])
        assert.equal(save.duelBalance, 1000000)
        assert.equal(save.guestBalance, 1000000)
        outcomes.push({ balance: save.balance, hud, sounds: await page.evaluate(() => window.riskSounds) })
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

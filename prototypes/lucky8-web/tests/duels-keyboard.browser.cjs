'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

const cases = [
  ['coin', 'Coin Clash', 0, -10000],
  ['duel', 'Dice Duel', 2, -10000],
  ['blitz', '21 Blitz', 1, 10000],
  ['gold', 'Gold Rush', 1, -10000],
]

test('local duels transfer keyboard focus without repeating a choice', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    for (const [id, title, choice, net] of cases) {
      await t.test(title, async () => {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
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
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
          })
          await page.goto(url)
          await page.evaluate((id) => {
            const mount = window.games[id].mount
            window.duelSamples = 0
            window.games[id].mount = (root, api) => mount(root, {
              ...api, random: () => { window.duelSamples++; return 0.99 },
            })
          }, id)
          const button = (name) => page.getByRole('button', { name, exact: true })
          const move = (i) => page.locator(`#board [data-do="move-${i}"]`)
          const focused = (locator) => locator.evaluate((element) => element === document.activeElement)
          const repeatEnter = async () => {
            for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
            await page.keyboard.up('Enter')
          }
          const samplesUsed = () => page.evaluate(() => window.duelSamples)
          await button('Lucky8 betreten').press('Enter')
          await button(`${title} spielen`).press('Enter')
          await button('Ein Ger\u00e4t').focus()
          await page.keyboard.down('Enter')
          await move(0).waitFor()
          assert.equal(await focused(move(0)), true, 'The first player should receive focus after starting')
          const wager = await saved(page)
          assert.equal(wager.duelBalance, 990000)
          assert.equal(wager.guestBalance, 990000)
          await repeatEnter()
          assert.equal(await move(0).isVisible(), true)
          assert.deepEqual(await saved(page), wager)

          await page.keyboard.down('Enter')
          const pass = button('Ich bin Spieler 2')
          assert.equal(await focused(pass), true, 'Pass should receive focus after player 1 chooses')
          await repeatEnter()
          assert.equal(await pass.isVisible(), true, 'Held Enter must not confirm the pass')
          await page.keyboard.down('Enter')
          assert.equal(await focused(move(0)), true, 'Player 2 should receive focus after confirming the pass')
          await repeatEnter()
          assert.equal(await move(0).isVisible(), true, 'Held Enter must not choose for player 2')
          assert.deepEqual(await saved(page), wager)
          const cards = id === 'blitz' ? 4 : 0
          assert.equal(await samplesUsed(), cards)

          for (let i = 0; i < choice; i++) await page.keyboard.press('Tab')
          assert.equal(await focused(move(choice)), true)
          await page.keyboard.down('Enter')
          const rematch = button('Revanche')
          assert.equal(await focused(rematch), true, 'Result should focus Rematch')
          await repeatEnter()
          assert.equal(await samplesUsed(), cards + 10)
          const after = await saved(page)
          assert.equal(after.revision, wager.revision + 1)
          assert.equal(after.balance, wager.balance)
          assert.equal(after.duelBalance, 1000000 + net)
          assert.equal(after.guestBalance, 1000000 - net)
          assert.deepEqual(after.history.map(({ id, stake, net }) => ({ id, stake, net })), [{ id, stake: 100, net }])
          assert.equal(await rematch.isVisible(), true, 'Held Enter must not start a rematch')

          await page.keyboard.press('Shift+Tab')
          assert.equal(await focused(button('Zur Auswahl')), true)
          await page.keyboard.down('Enter')
          await repeatEnter()
          assert.equal(await focused(button('Ein Ger\u00e4t')), true, 'Returning to the menu should keep local play reachable')
          assert.deepEqual(await saved(page), after)
          assert.deepEqual(errors, [])
          assert.deepEqual(remote, [])
        } finally {
          await context.close()
        }
      })
    }
  } finally {
    await browser.close()
  }
})

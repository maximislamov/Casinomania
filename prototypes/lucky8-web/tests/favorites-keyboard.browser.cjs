'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
const focused = locator => locator.evaluate(node => document.activeElement === node)

test('offline favorites keep keyboard focus and change once per Enter press', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const remote = []
    const errors = []
    context.on('request', request => {
      if (/^https?:/.test(request.url())) remote.push(request.url())
    })
    await context.routeWebSocket(/^wss?:/, socket => {
      remote.push(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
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
    const button = name => page.getByRole('button', { name, exact: true })
    const holdEnter = async () => {
      try {
        for (let i = 0; i < 4; i++) await page.keyboard.down('Enter')
      } finally {
        await page.keyboard.up('Enter')
      }
    }
    await button('Spiele').press('Enter')
    const slots = button('Lucky 7 als Favorit')
    const roulette = button('Roulette als Favorit')
    const dice = button('Dice als Favorit')
    await slots.focus()
    await holdEnter()
    assert.equal(await slots.getAttribute('aria-pressed'), 'true')
    const first = await saved(page)
    assert.deepEqual(first.favorites, ['slots'])
    assert.equal(first.revision, 1, 'Held Enter saves the heart only once')
    assert.equal(await focused(slots), true)
    await roulette.press('Enter')
    await dice.press('Enter')
    const selected = await saved(page)
    await button('Favoriten').press('Enter')
    await roulette.focus()
    await holdEnter()
    assert.deepEqual((await saved(page)).favorites, ['slots', 'dice'])
    assert.equal(await focused(dice), true, 'Removing a middle entry focuses the next heart')
    await holdEnter()
    assert.deepEqual((await saved(page)).favorites, ['slots'])
    assert.equal(await focused(slots), true, 'Removing the end entry focuses the previous heart')
    await holdEnter()
    const lobby = button('Zur Lobby')
    assert.equal(await lobby.isVisible(), true, 'Repeats do not activate the empty view action')
    assert.equal(await focused(lobby), true)
    const empty = await saved(page)
    assert.deepEqual(empty, { ...selected, revision: selected.revision + 3, favorites: [] })
    await page.keyboard.press('Enter')
    assert.equal(await page.getByRole('heading', { name: 'Casino-Spiele' }).isVisible(), true)
    assert.equal(await slots.getAttribute('aria-pressed'), 'false')
    assert.deepEqual(await saved(page), empty)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

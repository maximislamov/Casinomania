'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const focused = locator => locator.evaluate(node => document.activeElement === node)

test('offline lobby keeps recommendations and filters usable across content changes', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block', viewport: { width: 1440, height: 900 }, hasTouch: true })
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
    })
    // Keep the city clock from saving while a slow machine works through the controls.
    await page.addInitScript(() => {
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
    })
    await page.goto(url)
    const button = name => page.getByRole('button', { name, exact: true })
    const holdEnter = async () => {
      try {
        for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
      } finally {
        await page.keyboard.up('Enter')
      }
    }
    const save = () => page.evaluate(() => localStorage.getItem('lucky8.v2'))
    const original = await save()
    await button('Spiele').press('Enter')
    const hero = page.getByRole('region', { name: 'Empfohlene Spiele' })
    const title = hero.getByRole('heading', { level: 1 })
    const next = button('Nächstes Spiel')
    const prev = button('Vorheriges Spiel')
    const crash = button('Crash anzeigen')
    const roulette = button('Roulette anzeigen')
    assert.equal(await title.textContent(), 'Blackjack')
    await next.focus()
    await holdEnter()
    assert.equal(await title.textContent(), 'Crash', 'Held Enter selects a single recommendation')
    assert.equal(await focused(next), true, 'Replacing the slide does not drop arrow focus')
    assert.equal(await crash.getAttribute('aria-current'), 'true')
    await page.keyboard.press('Enter')
    assert.equal(await title.textContent(), 'Roulette')
    await prev.press('Enter')
    assert.equal(await title.textContent(), 'Crash')
    assert.equal(await focused(prev), true)
    await roulette.press('Enter')
    assert.equal(await focused(roulette), true)
    assert.equal(await roulette.getAttribute('aria-current'), 'true')
    assert.equal(await crash.getAttribute('aria-current'), 'false')

    const cards = page.locator('#listing .cover')
    const filters = page.locator('#listing .filters')
    const cardFilter = filters.getByRole('button', { name: 'Karten', exact: true })
    await cardFilter.press('Enter')
    assert.equal(await focused(cardFilter), true)
    assert.equal(await cardFilter.getAttribute('aria-pressed'), 'true')
    assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(node => node.dataset.page)), ['blackjack', 'hilo'])
    await page.keyboard.press('Tab')
    assert.equal(await focused(filters.getByRole('button', { name: 'Klassiker', exact: true })), true)
    await page.keyboard.press('Enter')
    assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(node => node.dataset.page)), ['slots', 'roulette', 'dice'])
    assert.equal(await cardFilter.getAttribute('aria-pressed'), 'false')

    await page.setViewportSize({ width: 390, height: 844 })
    assert.equal(await next.isVisible(), false)
    assert.equal(await roulette.isVisible(), true)
    await hero.evaluate(node => {
      const start = new Touch({ identifier: 1, target: node, clientX: 270 })
      const end = new Touch({ identifier: 1, target: node, clientX: 100 })
      node.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [start] }))
      node.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [end] }))
    })
    assert.equal(await title.textContent(), 'Blackjack', 'Touch swipe still wraps to the next recommendation')
    assert.equal(await button('Blackjack anzeigen').getAttribute('aria-current'), 'true')
    assert.equal(await save(), original, 'Discovery controls must not write the game save')
    await button('Jetzt spielen').tap()
    assert.equal(await page.locator('.table-heading h1').textContent(), 'Blackjack')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

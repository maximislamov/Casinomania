'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = page => page.evaluate(() => localStorage.getItem('lucky8.v2'))
const focused = locator => locator.evaluate(node => document.activeElement === node)
const area = (page, name, renderer) => page.locator(`[data-area="${name}"][data-renderer="${renderer}"]`)

async function walk(page, key, caption) {
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(text => {
      const button = document.querySelector('[data-world-interact]')
      return button?.querySelector('span').textContent === text && button.getAttribute('aria-disabled') === 'false'
    }, caption)
  } finally {
    await page.keyboard.up(key)
  }
}

test('offline city switches between 3D and text without resetting position or saving', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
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
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
    })
    await page.goto(url)
    const street3D = area(page, 'street', 'webgl')
    const streetText = area(page, 'street', 'text')
    await street3D.waitFor()
    const button = name => page.getByRole('button', { name, exact: true })
    const textMode = button('Textnavigation öffnen')
    const webglMode = button('3D-Ansicht öffnen')
    const stage = page.locator('.world-stage')
    const heading = page.locator('.world-fallback h2')
    const position = () => page.evaluate(() => window.qaPosition)
    await page.evaluate(() => {
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find(child => child.isGroup)
        if (avatar) window.qaPosition = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (window.qaBlockWebGL && ['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
    })
    await walk(page, 'w', 'Lucky8 betreten')
    const before = await position()
    const originalSave = await saved(page)
    assert.ok(before[1] < 3)
    await textMode.press('Enter')
    await streetText.waitFor()
    assert.equal(await focused(heading), true)
    assert.equal(await stage.locator('canvas').count(), 0)
    assert.doesNotMatch(await streetText.locator('.world-fallback > p').textContent(), /nicht verf/)
    assert.equal(await saved(page), originalSave)
    await page.evaluate(() => { window.qaBlockWebGL = true })
    await webglMode.press('Enter')
    await streetText.waitFor()
    assert.match(await streetText.locator('.world-fallback > p').textContent(), /nicht verf/)
    assert.equal(await focused(heading), true)
    assert.equal(await saved(page), originalSave)
    await page.evaluate(() => { window.qaBlockWebGL = false })
    await webglMode.press('Enter')
    await street3D.waitFor()
    assert.equal(await focused(stage), true)
    assert.deepEqual(await position(), before)
    assert.equal(await stage.locator('canvas').count(), 1)
    assert.equal(await saved(page), originalSave)

    await page.setViewportSize({ width: 390, height: 844 })
    await textMode.press('Enter')
    await button('Lucky8 betreten').press('Enter')
    const casinoText = area(page, 'casino', 'text')
    await casinoText.waitFor()
    await button('Lucky 7 spielen').press('Enter')
    await button('Drehen').waitFor()
    const tableSave = await saved(page)
    await button('Zur 3D-Welt').press('Enter')
    await casinoText.waitFor()
    assert.equal(await stage.locator('canvas').count(), 0)
    await webglMode.press('Enter')
    await area(page, 'casino', 'webgl').waitFor()
    assert.equal(await focused(stage), true)
    assert.equal(await stage.locator('canvas').count(), 1)
    assert.equal(await saved(page), tableSave)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

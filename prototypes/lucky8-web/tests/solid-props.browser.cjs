'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href

test('people, barrels and the bed block the way in 3D without trapping the player', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
      if (localStorage.getItem('lucky8.v2')) return
      localStorage.setItem('lucky8.v1', JSON.stringify({ balance: 5000000, tycoon: { owned: true } }))
    })
    await page.goto(url)
    await page.locator('[data-area="street"][data-renderer="webgl"]').waitFor()
    await page.evaluate(() => {
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find(child => child.isGroup)
        if (avatar) window.qaPosition = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
    })
    await page.waitForFunction(() => window.qaPosition)
    const patch = change => page.evaluate((source) => {
      const key = 'lucky8.v2'
      const state = JSON.parse(localStorage.getItem(key))
      new Function('state', source)(state)
      state.revision += 1
      localStorage.setItem(key, JSON.stringify(state))
      window.dispatchEvent(new StorageEvent('storage', { key }))
    }, change)
    const at = () => page.evaluate(() => window.qaPosition)
    const walk = async (key, axis, sign, limit) => {
      await page.keyboard.down(key)
      try {
        await page.waitForFunction(([i, s, value]) => window.qaPosition[i] * s > value * s, [axis, sign, limit])
      } finally {
        await page.keyboard.up(key)
      }
    }
    // Holds a key until the avatar has stood still for half a second.
    const push = async (key) => {
      await page.evaluate(() => { window.qaStill = undefined })
      await page.keyboard.down(key)
      try {
        await page.waitForTimeout(300)
        await page.waitForFunction(() => {
          const now = performance.now()
          const spot = window.qaPosition.join()
          if (window.qaStill?.spot !== spot) window.qaStill = { spot, since: now }
          return now - window.qaStill.since > 500
        })
      } finally {
        await page.keyboard.up(key)
      }
      return at()
    }

    await patch(`state.plots.push({ id: 'plot-09', venueId: 'bar-09' })
      state.venues[0].bed = true
      state.venues.push({ id: 'bar-09', plotId: 'plot-09', kind: 'bar', staff: [{ role: 'bartender', count: 1 }],
        slots: [], guests: 0, vault: 0, lastNet: 0, protection: [], order: null })`)

    // The barrel beside the bar door stops the player on the pavement.
    await walk('s', 1, 1, 8.4)
    await walk('a', 0, -1, -14.6)
    await walk('s', 1, 1, 13.2)
    await push('s')
    const [doorX] = await at()
    const barrel = await push('d')
    assert.ok(barrel[0] > doorX && barrel[0] < -13.1, `The barrel stops the way east, got ${barrel}`)
    await walk('a', 0, -1, -14.2)
    await page.keyboard.press('e')
    await page.locator('[data-area="bar"]').waitFor()

    // Without an order the counter stops the player; a waiting guest stops him earlier.
    const counter = await push('w')
    assert.ok(counter[1] < -2.5 && counter[1] > -3, `The counter stops the way north, got ${counter}`)
    await patch(`state.venues[1].order = 'beer'`)
    const free = await (async () => { await walk('s', 1, 1, 0); return at() })()
    assert.ok(free[1] > 0, 'A guest arriving on the same spot never traps the player')
    const guest = await push('w')
    assert.ok(guest[1] > -1.6, `The guest blocks the counter front, got ${guest}`)

    // The bartender blocks his place but leaves the way along the back wall open.
    await walk('s', 1, 1, 0)
    await walk('d', 0, 1, 4.4)
    await walk('w', 1, -1, -5)
    const bartender = await push('a')
    assert.ok(bartender[0] > -2.2, `The bartender blocks the aisle, got ${bartender}`)
    await push('w')
    await walk('a', 0, -1, -4.6)

    // The owned bed is solid but still within reach of its sleep prompt.
    await walk('s', 1, 1, 7.6)
    await walk('d', 0, 1, -1)
    await page.keyboard.press('e')
    await page.locator('[data-area="street"]').waitFor()
    await walk('d', 0, 1, -0.6)
    await page.waitForFunction(() => document.querySelector('[data-world-interact] span').textContent === 'Privatcasino betreten')
    await page.keyboard.press('e')
    await page.locator('[data-area="owner"]').waitFor()
    await walk('w', 1, -1, 6.6)
    await walk('d', 0, 1, 10)
    await push('w')
    const bed = await at()
    assert.ok(bed[1] > -4.4, `The bed blocks its place, got ${bed}`)
    assert.equal(await page.locator('.world-prompt strong').textContent(), 'Bett')

    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const gamesDir = path.resolve(__dirname, '../renderer/games')

test('Lucky 7 runs offline, settles once, and stops on cleanup', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true })
    const requests = []
    context.on('request', (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()) })
    await context.routeWebSocket(/^wss?:/, (socket) => {
      requests.push(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setContent('<main id="board" style="width: 640px"></main>')
    await page.addStyleTag({ path: path.join(gamesDir, 'lucky7.css') })
    await page.addScriptTag({ path: path.join(gamesDir, 'lucky7.js') })
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    assert.deepEqual(await page.evaluate(() => Object.keys(window.PhantosGames)), ['lucky7'])

    await page.evaluate(() => {
      const state = window.qaLucky7 = { wager: 0, starts: 0, rngCalls: 0, finishes: [] }
      const activeFrames = new Set()
      const activeObservers = new Set()
      const schedule = window.requestAnimationFrame
      const cancel = window.cancelAnimationFrame
      window.requestAnimationFrame = (callback) => {
        const id = schedule((timestamp) => {
          activeFrames.delete(id)
          callback(timestamp)
        })
        activeFrames.add(id)
        return id
      }
      window.cancelAnimationFrame = (id) => {
        activeFrames.delete(id)
        cancel(id)
      }
      window.ResizeObserver = class extends window.ResizeObserver {
        constructor(callback) {
          super(callback)
          activeObservers.add(this)
        }
        disconnect() {
          activeObservers.delete(this)
          super.disconnect()
        }
      }
      state.resources = () => ({ frames: activeFrames.size, observers: activeObservers.size })
      // The shifted strips land on 7 at indices 0, 16 and 8.
      const samples = [0, 0, 16.5 / 24, 0, 8.5 / 24, 0]
      const board = document.querySelector('#board')
      state.cleanup = window.PhantosGames.lucky7.mount(board, {
        random() {
          state.rngCalls++
          return samples.shift() ?? 0
        },
        start() {
          state.starts++
          return state.wager
        },
        finish(multiplier, label) { state.finishes.push({ multiplier, label }) },
      })
    })

    const status = page.locator('.lucky7-status')
    const spin = page.locator('.lucky7-spin')
    const progress = () => page.evaluate(() => {
      const { starts, rngCalls, finishes, resources } = window.qaLucky7
      return { starts, rngCalls, finishes, ...resources() }
    })

    await spin.click()
    assert.match(await status.textContent(), /Bereit/)
    assert.deepEqual(await progress(), { starts: 1, rngCalls: 0, finishes: [], frames: 0, observers: 1 })

    await page.evaluate(() => { window.qaLucky7.wager = 100 })
    await spin.click()
    assert.equal(await spin.isDisabled(), true)
    await spin.dispatchEvent('click')
    await page.waitForFunction(() => window.qaLucky7.finishes.length === 1)
    assert.match(await status.textContent(), /25×/)
    assert.deepEqual(await progress(), {
      starts: 2, rngCalls: 6, finishes: [{ multiplier: 25, label: '3×7' }], frames: 0, observers: 1,
    })

    await spin.evaluate((button) => {
      button.click()
      window.qaLucky7.cleanup()
      button.disabled = false
      button.click()
    })
    assert.deepEqual(await progress(), {
      starts: 3, rngCalls: 12, finishes: [{ multiplier: 25, label: '3×7' }], frames: 0, observers: 0,
    })
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

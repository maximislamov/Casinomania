'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const focused = locator => locator.evaluate(node => document.activeElement === node)

const button = (page, name) => page.getByRole('button', { name, exact: true })

test('offline history keeps the selected round while another tab saves', async () => {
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
    await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (array instanceof Uint32Array && array.length === 1) return array.fill(0)
        return random.call(this, array)
      }
    })
    const reader = await context.newPage()
    reader.on('pageerror', error => errors.push(error.message))
    await reader.goto(url)
    await button(reader, 'Verlauf').press('Enter')
    const empty = button(reader, 'Zur Lobby')
    await empty.focus()
    const rows = reader.locator('#main button.row')
    const seeRows = count => reader.waitForFunction(n => document.querySelectorAll('#main button.row').length === n, count)
    const writer = await context.newPage()
    writer.on('pageerror', error => errors.push(error.message))
    await writer.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await writer.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await writer.goto(url)
    await button(writer, 'Lucky8 betreten').press('Enter')
    await button(writer, 'Crash spielen').press('Enter')
    await writer.locator('#sound').press('Enter')
    await reader.waitForFunction(() => document.getElementById('sound').getAttribute('aria-label') === 'Ton an')
    assert.equal(await focused(empty), true, 'An unrelated save leaves the empty-history action focused')

    const play = async () => {
      await button(writer, 'Start').press('Enter')
      await writer.clock.runFor(1000)
    }
    await play()
    await seeRows(1)
    assert.equal(await focused(rows.first()), true, 'A new first row takes over from the disappearing empty action')
    await writer.locator('#sound').press('Enter')
    await reader.waitForFunction(() => document.getElementById('sound').getAttribute('aria-label') === 'Ton aus')
    assert.equal(await focused(rows.first()), true, 'An unrelated save leaves the round focused')

    const firstTime = await reader.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')).history[0].time)
    await play()
    await seeRows(2)
    const history = await reader.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')).history)
    assert.equal(history[1].time, firstTime)
    assert.ok(history[0].time > firstTime)
    assert.equal(await rows.first().textContent(), await rows.nth(1).textContent(), 'The two rows can look identical in the same minute')
    assert.equal(await focused(rows.nth(1)), true, 'The original round stays focused, not the newer one')

    const outside = button(reader, 'Spiele')
    await outside.focus()
    await play()
    await seeRows(3)
    assert.equal(await focused(outside), true, 'An update does not steal focus from outside the history')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

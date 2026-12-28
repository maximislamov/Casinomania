'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = page => page.evaluate(() => localStorage.getItem('lucky8.v2'))

test('offline round-exit confirmation waits for a new Enter press', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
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
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
    })
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await page.goto(url)
    const button = name => page.getByRole('button', { name, exact: true })
    const focused = locator => locator.evaluate(el => document.activeElement === el)
    const holdEnter = async () => {
      for (let i = 0; i < 4; i++) await page.keyboard.down('Enter')
      await page.keyboard.up('Enter')
    }
    await button('Lucky8 betreten').press('Enter')
    await button('Crash spielen').press('Enter')
    await button('Start').press('Enter')
    const wager = await saved(page)
    const back = button('Zur 3D-Welt')
    const stay = button('Weiterspielen')
    const confirm = button('Verlassen')
    const modal = page.getByRole('dialog', { name: 'Runde verlassen?' })
    await back.focus()
    await holdEnter()
    assert.equal(await modal.isVisible(), true, 'Opening with held Enter must not dismiss the dialog')
    assert.equal(await focused(stay), true, 'Default to continuing the round')
    assert.equal(await saved(page), wager)

    await holdEnter()
    assert.equal(await modal.isVisible(), false, 'Continuing with held Enter must not reopen the dialog')
    assert.equal(await focused(back), true)
    assert.equal(await saved(page), wager)

    const history = button('Verlauf')
    await history.press('Enter')
    await page.keyboard.press('Escape')
    assert.equal(await modal.isVisible(), false)
    assert.equal(await focused(history), true)
    assert.equal(await saved(page), wager)

    await back.press('Enter')
    await confirm.press('Enter')
    await button('Crash spielen').waitFor()
    const before = JSON.parse(wager)
    const after = JSON.parse(await saved(page))
    assert.equal(after.revision, before.revision + 1)
    assert.equal(after.balance, before.balance)
    assert.equal(after.duelBalance, before.duelBalance)
    assert.equal(after.guestBalance, before.guestBalance)
    assert.deepEqual(after.history.map(({ id, stake, net }) => ({ id, stake, net })),
      [{ id: 'crash', stake: 100, net: -10000 }])
    await button('Crash spielen').press('Enter')
    await button('Start').press('Enter')
    await history.press('Enter')
    await page.clock.fastForward(11_000)
    const completed = await saved(page)
    assert.equal(JSON.parse(completed).history.length, 2, 'The round may finish while the dialog is open')
    await holdEnter()
    assert.equal(await modal.isVisible(), false)
    assert.equal(await focused(history), true, 'Repeats must not navigate after the wager clears')
    assert.equal(await button('Start').isEnabled(), true)
    assert.equal(await saved(page), completed)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

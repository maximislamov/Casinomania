'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const focused = locator => locator.evaluate(node => document.activeElement === node)

test('offline rules, stats and wallet dialogs require separate Enter presses', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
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
    const dialog = name => page.getByRole('dialog', { name, exact: true })
    const raw = () => page.evaluate(() => localStorage.getItem('lucky8.v2'))
    const holdEnter = async (target) => {
      await target.focus()
      try {
        for (let i = 0; i < 4; i++) await page.keyboard.down('Enter')
      } finally {
        await page.keyboard.up('Enter')
      }
    }
    await button('Lucky8 betreten').press('Enter')
    await button('Lucky 7 spielen').press('Enter')
    await page.locator('.quick [data-value="50"]').click()
    const rules = button('Regeln')
    const ruleDialog = dialog('Lucky 7 – Regeln')
    const original = await raw()
    await holdEnter(rules)
    assert.equal(await ruleDialog.isVisible(), true, 'Held Enter on Regeln does not dismiss its dialog')
    assert.equal(await focused(button('Schließen')), true)
    await holdEnter(button('Verstanden'))
    assert.equal(await ruleDialog.isVisible(), false, 'Held Enter on Verstanden does not reopen Regeln')
    assert.equal(await focused(rules), true)
    await rules.click()
    await ruleDialog.locator('p.rules').click()
    assert.equal(await ruleDialog.isVisible(), true, 'Clicking inside does not dismiss the rules')
    await page.mouse.click(4, 4)
    assert.equal(await ruleDialog.isVisible(), false, 'Clicking the backdrop dismisses the rules')
    assert.equal(await raw(), original)

    const profile = page.locator('#profile')
    await holdEnter(profile)
    assert.equal(await dialog('Meine Statistik').isVisible(), true)
    await holdEnter(button('Schließen'))
    assert.equal(await dialog('Meine Statistik').isVisible(), false)
    assert.equal(await focused(profile), true)
    await profile.press('Enter')
    await button('Verlauf ansehen').press('Enter')
    assert.equal(await page.getByRole('heading', { name: 'Verlauf', exact: true }).isVisible(), true)
    assert.equal(await raw(), original)

    const wallet = page.locator('#wallet')
    await holdEnter(wallet)
    assert.equal(await dialog('Spielguthaben').isVisible(), true)
    await page.keyboard.press('Escape')
    assert.equal(await focused(wallet), true)
    assert.equal(await raw(), original)

    await button('3D-Welt').press('Enter')
    await button('Coin Clash spielen').press('Enter')
    const before = JSON.parse(await raw())
    await holdEnter(wallet)
    assert.equal(await dialog('Duellchips').isVisible(), true)
    assert.deepEqual(JSON.parse(await raw()), before, 'Opening the wallet must not top it up')
    await holdEnter(button('10.000 Duellchips holen'))
    assert.equal(await dialog('Duellchips').isVisible(), false)
    assert.equal(await focused(wallet), true)
    assert.deepEqual(JSON.parse(await raw()), { ...before, revision: before.revision + 1, duelBalance: before.duelBalance + 1000000 })
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

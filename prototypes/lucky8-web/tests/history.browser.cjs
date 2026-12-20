'use strict'

const assert = require('node:assert/strict')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(join(__dirname, '../dist/Lucky8-3D.html')).href
const key = 'lucky8.v2'

test('offline history skips broken entries without changing the stored save', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(url)
    const original = await page.evaluate((key) => {
      const time = 1700000000000
      const valid = { id: 'slots', time, stake: 100, net: 20000 }
      const save = window.Lucky8Save.migrateV1({ balance: 123400 }, () => true)
      save.history = [valid, null, { ...valid, id: 'missing-game' }, { ...valid, id: 'dice', net: {} },
        { ...valid, id: 'roulette', net: -10000 }]
      const raw = JSON.stringify(save)
      localStorage.setItem(key, raw)
      return raw
    }, key)
    await page.reload()
    await page.locator('nav [data-page="history"]').click()
    assert.deepEqual(errors, [])
    assert.deepEqual(await page.locator('#main .row').evaluateAll((rows) => rows.map((row) => row.dataset.page)),
      ['slots', 'roulette'])
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), original)
  } finally {
    await browser.close()
  }
})

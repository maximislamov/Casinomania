'use strict'

const assert = require('node:assert/strict')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const { legacy } = require('./contracts/m0-v1.json').find(({ name }) => name === 'guest')

const url = pathToFileURL(join(__dirname, '../dist/Lucky8-3D.html')).href
const saved = (page) => page.evaluate(() => localStorage.getItem('lucky8.v2'))

for (const setting of ['sound', 'favorite']) {
  test(`offline ${setting} changes only after a successful save`, async () => {
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    try {
      const context = await browser.newContext({ offline: true })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.addInitScript((legacy) => {
        if (!localStorage.getItem('lucky8.v1')) localStorage.setItem('lucky8.v1', JSON.stringify(legacy))
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (key === 'lucky8.v2' && window.failPreferenceWrite) {
            throw new DOMException('test quota', 'QuotaExceededError')
          }
          return setItem.call(this, key, value)
        }
        const schedule = window.setInterval
        window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
          ? 0 : schedule.call(window, callback, delay, ...args)
      }, legacy)
      await page.goto(url)
      const sound = page.locator('#sound')
      const warning = page.locator('#save-warning')
      const dice = page.locator('[data-heart="dice"]')
      const slots = page.locator('[data-heart="slots"]')
      await sound.click()
      await sound.click()
      const beforeRaw = await saved(page)
      const before = JSON.parse(beforeRaw)
      await page.evaluate(() => { window.failPreferenceWrite = true })
      if (setting === 'sound') {
        await sound.click()
        assert.equal(await sound.getAttribute('aria-label'), 'Ton an')
      } else {
        await page.locator('nav [data-page="favorites"]').click()
        await page.locator('#listing').waitFor()
        await dice.click()
        assert.equal(await dice.count(), 1)
        assert.equal(await dice.getAttribute('aria-pressed'), 'true')
      }
      assert.equal(await warning.isVisible(), true)
      assert.equal(await saved(page), beforeRaw)

      await page.evaluate(() => { window.failPreferenceWrite = false })
      await page.locator('nav [data-page="lobby"]').click()
      if (setting === 'sound') {
        await slots.click()
        assert.equal(await sound.getAttribute('aria-label'), 'Ton an')
        assert.deepEqual(JSON.parse(await saved(page)), {
          ...before, favorites: ['dice', 'slots'], revision: before.revision + 1,
        })
        await sound.click()
        assert.equal(await sound.getAttribute('aria-label'), 'Ton aus')
      } else {
        await sound.click()
        assert.equal(await dice.getAttribute('aria-pressed'), 'true')
        assert.deepEqual(JSON.parse(await saved(page)), {
          ...before, sound: true, revision: before.revision + 1,
        })
        await dice.click()
        assert.equal(await dice.getAttribute('aria-pressed'), 'false')
      }
      assert.equal(await warning.isVisible(), false)
      const after = { ...before, sound: true, revision: before.revision + 2,
        favorites: setting === 'sound' ? ['dice', 'slots'] : [],
      }
      assert.deepEqual(JSON.parse(await saved(page)), after)
      await page.reload()
      assert.deepEqual(JSON.parse(await saved(page)), after)
      await page.locator('nav [data-page="lobby"]').click()
      assert.equal(await sound.getAttribute('aria-label'), 'Ton aus')
      assert.equal(await dice.getAttribute('aria-pressed'), String(setting === 'sound'))
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  })
}

'use strict'

const assert = require('node:assert/strict')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(join(__dirname, '../dist/Lucky8-3D.html')).href
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))

test('offline play with the unchanged bet saves only the wager after a failed migration', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    const legacy = '{"balance":432100,"bet":100}'
    await page.addInitScript((legacy) => {
      localStorage.setItem('lucky8.v1', legacy)
      const setItem = Storage.prototype.setItem
      window.failMigration = true
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2' && window.failMigration) throw new DOMException('test quota', 'QuotaExceededError')
        return setItem.call(this, key, value)
      }
    }, legacy)
    await page.goto(url)
    const warning = page.locator('#save-warning')
    assert.equal(await warning.isVisible(), true)
    assert.equal(await saved(page), null)
    await page.evaluate(() => {
      window.failMigration = false
      window.games.slots = { mount(_root, api) { window.roundApi = api } }
      navigate('slots')
    })
    assert.equal(await page.locator('#bet').inputValue(), '100')
    assert.equal(await page.locator('.quick [data-value="100"]').evaluate((button) => button.classList.contains('chosen')), true)
    const beforeWager = await saved(page)
    const wager = await page.evaluate(() => window.roundApi.start())
    const afterWager = await saved(page)
    assert.equal(beforeWager, null)
    assert.equal(wager, 100)
    assert.equal(afterWager.revision, 1)
    assert.equal(afterWager.balance, 422100)
    assert.equal(afterWager.bet, 100)
    assert.equal(await warning.isVisible(), false)
    assert.equal(await page.evaluate(() => localStorage.getItem('lucky8.v1')), legacy)
  } finally {
    await browser.close()
  }
})

test('offline bet selection can retry the same value after a failed write', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    await page.addInitScript(() => {
      const legacyKey = 'lucky8.v1'
      if (!localStorage.getItem(legacyKey)) localStorage.setItem(legacyKey, '{"balance":432100,"bet":100}')
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2' && window.failBetWrite) throw new DOMException('test quota', 'QuotaExceededError')
        return setItem.call(this, key, value)
      }
    })
    await page.goto(url)
    await page.evaluate(() => navigate('slots'))
    const initial = await saved(page)
    assert.equal(initial.bet, 100)
    const warning = page.locator('#save-warning')
    const option = page.locator('.quick [data-value="50"]')
    await page.evaluate(() => { window.failBetWrite = true })
    await option.click()
    assert.equal(await warning.isVisible(), true)
    assert.deepEqual(await saved(page), initial)

    await page.evaluate(() => { window.failBetWrite = false })
    await option.click()
    const expected = { ...initial, revision: initial.revision + 1, bet: 50 }
    assert.deepEqual(await saved(page), expected)
    assert.equal(await warning.isVisible(), false)
    await option.click()
    assert.deepEqual(await saved(page), expected)
    await page.reload()
    await page.evaluate(() => navigate('slots'))
    assert.equal(await page.locator('#bet').inputValue(), '50')
    assert.deepEqual(await saved(page), expected)
  } finally {
    await browser.close()
  }
})

for (const id of ['slots', 'coin']) {
  test(`offline ${id} settlement retries after a failed write without paying twice`, async () => {
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    try {
      const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(url)
      await page.evaluate((id) => {
        // Control the minigame outcome while exercising the real browser host and storage.
        window.games[id] = { mount(_root, api) { window.roundApi = api } }
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (key === 'lucky8.v2' && window.failV2Write) throw new DOMException('test quota', 'QuotaExceededError')
          return setItem.call(this, key, value)
        }
        navigate(id)
      }, id)

      const duel = id === 'coin'
      assert.equal(await page.evaluate((localDuel) => window.roundApi.start(localDuel), duel), 100)
      const wagerSaved = await saved(page)
      assert.equal(wagerSaved.balance, duel ? 1000000 : 990000)
      assert.equal(wagerSaved.duelBalance, duel ? 990000 : 1000000)
      assert.equal(wagerSaved.guestBalance, duel ? 990000 : 1000000)

      await page.evaluate((duel) => {
        window.failV2Write = true
        if (duel) window.roundApi.refund()
        else window.roundApi.finish(25, 'Lucky 7')
      }, duel)
      const retry = page.locator('#retry-settlement button')
      await retry.waitFor({ state: 'visible' })
      await retry.click()
      assert.equal(await page.locator('.result').textContent(), 'Abrechnung nicht gespeichert. Bitte erneut versuchen.')
      assert.deepEqual(await saved(page), wagerSaved)
      await page.getByRole('button', { name: 'Zur 3D-Welt' }).click()
      assert.equal(await retry.isVisible(), true, 'navigation must not discard an unsaved settlement')
      await page.evaluate(() => {
        window.roundApi.finish(0, 'duplicate result')
        window.roundApi.refund()
      })
      assert.deepEqual(await saved(page), wagerSaved)

      await page.evaluate(() => { window.failV2Write = false })
      await retry.click()
      await retry.waitFor({ state: 'hidden' })
      const settled = await saved(page)
      assert.equal(settled.revision, wagerSaved.revision + 1)
      assert.equal(settled.duelBalance, 1000000)
      assert.equal(settled.guestBalance, 1000000)
      if (duel) {
        assert.equal(await page.locator('.result').textContent(), 'Einsatz zurück')
        assert.equal(settled.balance, 1000000)
        assert.equal(settled.count, 0)
        assert.deepEqual(settled.history, [])
      } else {
        assert.match(await page.locator('.result').textContent(), /^Lucky 7/)
        assert.equal(settled.balance, 1240000)
        assert.equal(settled.count, 1)
        assert.equal(settled.wins, 1)
        assert.deepEqual(settled.history.map(({ id, stake, net }) => ({ id, stake, net })), [
          { id: 'slots', stake: 100, net: 240000 },
        ])
      }
      await page.evaluate(() => {
        window.roundApi.refund()
        window.roundApi.finish(25, 'duplicate result')
      })
      assert.deepEqual(await saved(page), settled)
      await page.reload()
      assert.deepEqual(await saved(page), settled)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  })
}

for (const mode of ['corrupt', 'unreadable']) {
  test(`offline play cannot create a fresh save over a ${mode} legacy save`, async () => {
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    try {
      const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      const raw = mode === 'corrupt' ? '{' : '{"balance":432100}'
      await page.addInitScript(({ mode, raw }) => {
        localStorage.setItem('lucky8.v1', raw)
        const getItem = Storage.prototype.getItem
        window.legacyBytes = () => getItem.call(localStorage, 'lucky8.v1')
        if (mode === 'unreadable') {
          Storage.prototype.getItem = function (key) {
            if (key === 'lucky8.v1') throw new DOMException('test read failure', 'SecurityError')
            return getItem.call(this, key)
          }
        }
      }, { mode, raw })
      await page.goto(url)
      const warning = page.locator('#save-warning')
      const warningAtBoot = await warning.isVisible()
      const wager = await page.evaluate(() => {
        window.games.slots = { mount(_root, api) { window.roundApi = api } }
        navigate('slots')
        return window.roundApi.start()
      })
      assert.equal(wager, 0)
      assert.equal(warningAtBoot, true)
      assert.equal(await warning.isVisible(), true)
      assert.equal(await saved(page), null)
      assert.equal(await page.evaluate(() => window.legacyBytes()), raw)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  })
}

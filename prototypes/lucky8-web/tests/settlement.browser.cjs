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
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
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

test('offline Roulette reduces motion without changing settlement', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const remote = []
    context.on('request', (request) => {
      if (/^https?:/.test(request.url())) remote.push(request.url())
    })
    await context.routeWebSocket(/^wss?:/, (socket) => {
      remote.push(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() => {
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
    })
    await page.goto(url)
    await page.evaluate(() => {
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (!(array instanceof Uint32Array) || array.length !== 1) return random.call(this, array)
        return array.fill(Math.floor(32.5 / 37 * 2 ** 32))
      }
      navigate('roulette')
    })
    const canvas = page.locator('.spin-wheel-canvas')
    const play = page.locator('.spin-spin-button')
    const playing = page.locator('.stake.playing')
    const badge = page.locator('.spin-result-badge')
    for (const reduced of [true, false]) {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
      await page.locator('.quick [data-value="50"]').click()
      await page.locator('.quick [data-value="100"]').click()
      const before = await saved(page)
      await play.click()
      await playing.waitFor()
      assert.equal(await badge.evaluate((node) => getComputedStyle(node).opacity), '0')
      assert.equal(await page.locator('.spin-number-select').isDisabled(), true)
      const frames = await canvas.evaluate(async (node) => {
        const images = new Set()
        for (let i = 0; i < 5; i++) {
          await new Promise(requestAnimationFrame)
          images.add(node.toDataURL())
        }
        return [...images]
      })
      assert.equal(frames.length === 1, reduced, 'Only the reduced-motion Roulette wheel stays visually still')
      await playing.waitFor({ state: 'detached', timeout: 10000 })
      assert.equal(await badge.textContent(), '32 Rot')
      const appearance = await badge.evaluate((node) => {
        const style = getComputedStyle(node)
        return [style.animationName, style.opacity, style.transform]
      })
      if (reduced) {
        assert.deepEqual(appearance, ['none', '1', 'none'], 'Reduced-motion result badge must be fully visible')
        assert.notEqual(await canvas.evaluate((node) => node.toDataURL()), frames[0], 'The wheel reveals the result after the spin')
      } else assert.equal(appearance[0], 'spin-badge-in')
      const after = await saved(page)
      assert.equal(after.history.length, before.history.length + 1)
      const { id, stake, net } = after.history[0]
      assert.deepEqual([id, stake, net], ['roulette', 100, 10000])
      assert.deepEqual([after.balance, after.duelBalance, after.guestBalance],
        [before.balance + 10000, before.duelBalance, before.guestBalance])
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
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
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
    })
    await page.goto(url)
    await page.evaluate(() => navigate('slots'))
    await page.locator('.quick [data-value="50"]').click()
    await page.locator('.quick [data-value="100"]').click()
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

test('offline Club 08 vault retries a failed write without collecting from another venue', async () => {
  const { legacy: { tycoon, ...player } } = require('./contracts/m0-v1.json').find(({ name }) => name === 'owner')
  const { world } = require('./contracts/m0-v2-world.json').cases.find(({ name }) => name === 'two-venues')
  const amount = 40000
  const initial = {
    ...player, ...world, schemaVersion: 2,
    venues: world.venues.map((venue) => venue.id === 'club-08' ? { ...venue, vault: amount } : venue),
  }
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const remote = []
    context.on('request', (request) => {
      if (/^https?:/.test(request.url())) remote.push(request.url())
    })
    await context.routeWebSocket(/^wss?:/, (socket) => {
      remote.push(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript((initial) => {
      if (localStorage.getItem('lucky8.v2') === null) localStorage.setItem('lucky8.v2', JSON.stringify(initial))
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2' && window.failV2Write) throw new DOMException('test quota', 'QuotaExceededError')
        return setItem.call(this, key, value)
      }
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
    }, initial)
    await page.goto(url)
    const action = (name) => page.getByRole('button', { name, exact: true })
    await action('Privatcasino betreten').press('Enter')
    await action('Büro öffnen').press('Enter')
    const dialog = page.getByRole('dialog')
    const collect = dialog.getByRole('button', { name: 'Chips abholen', exact: true })
    const rawSave = () => page.evaluate(() => localStorage.getItem('lucky8.v2'))
    const before = await rawSave()
    await dialog.getByText('400 Chips', { exact: true }).waitFor()

    await page.evaluate(() => { window.failV2Write = true })
    await collect.press('Enter')
    await dialog.getByRole('status').getByText('Die Aktion wurde nicht gespeichert.').waitFor()
    assert.equal(await rawSave(), before)
    assert.equal(await dialog.getByText('400 Chips', { exact: true }).isVisible(), true)
    assert.equal(await collect.evaluate((button) => button === document.activeElement), true)

    await page.evaluate(() => { window.failV2Write = false })
    await page.keyboard.press('Enter')
    await dialog.getByRole('status').getByText('400 Chips aus dem Tresor abgeholt.').waitFor()
    const { collectReceipts, ...collected } = await saved(page)
    assert.deepEqual(collectReceipts.map(({ venueId, amount }) => ({ venueId, amount })), [{ venueId: 'club-08', amount }])
    assert.deepEqual(collected, {
      ...initial, revision: initial.revision + 1, balance: initial.balance + amount,
      venues: initial.venues.map((venue) => venue.id === 'club-08' ? { ...venue, vault: 0 } : venue),
    })
    const after = await rawSave()
    await collect.press('Enter')
    await dialog.getByRole('status').getByText('Kein Guthaben im Tresor.').waitFor()
    assert.equal(await rawSave(), after)
    await page.reload()
    assert.equal(await rawSave(), after)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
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
      await page.addInitScript(() => {
        const schedule = window.setInterval
        window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
          ? 0 : schedule.call(window, callback, delay, ...args)
      })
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
        const schedule = window.setInterval
        window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
          ? 0 : schedule.call(window, callback, delay, ...args)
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

const localDuels = [
  ['coin', 'Kopf', /werfen$/],
  ['duel', /^Sicher/, /^Risiko/],
  ['blitz', 'Ziehen', 'Halten'],
  ['gold', '1', '2'],
]

for (const [id, first, second] of localDuels) {
  test(`offline local ${id} shows the result only after a successful settlement`, async () => {
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    try {
      const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
      const remote = []
      context.on('request', (request) => {
        if (/^https?:/.test(request.url())) remote.push(request.url())
      })
      await context.routeWebSocket(/^wss?:/, (socket) => {
        remote.push(socket.url())
        return socket.close()
      })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.addInitScript(() => {
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (key === 'lucky8.v2' && window.failV2Write) throw new DOMException('test quota', 'QuotaExceededError')
          return setItem.call(this, key, value)
        }
        const random = Crypto.prototype.getRandomValues
        window.qaDuelRandomCalls = 0
        Crypto.prototype.getRandomValues = function (array) {
          if (!(array instanceof Uint32Array) || array.length !== 1) return random.call(this, array)
          window.qaDuelRandomCalls++
          return array.fill(window.qaDuelSample ?? 0xffffffff)
        }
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
      const target = (key) => page.locator(`.world-fallback [data-world-target="${key}"]`)
      await target('entrance').click()
      await target(id).click()
      const board = page.locator('#board')
      const action = (name) => board.getByRole('button', { name, exact: typeof name === 'string' })
      await action('Ein Ger\u00e4t').click()
      await action(first).click()
      await action('Ich bin Spieler 2').click()
      const rawSave = () => page.evaluate(() => localStorage.getItem('lucky8.v2'))
      const debited = await rawSave()
      const wagerSaved = JSON.parse(debited)
      assert.deepEqual([wagerSaved.balance, wagerSaved.duelBalance, wagerSaved.guestBalance], [1000000, 990000, 990000])

      await page.evaluate(() => { window.failV2Write = true })
      await action(second).click()
      const retry = page.locator('#retry-settlement button')
      await retry.waitFor()
      assert.equal(await action('Revanche').count(), 0, 'A failed save must not offer a rematch')
      assert.equal(await board.getByRole('heading', { name: 'Abrechnung ausstehend' }).count(), 1)
      assert.equal(await rawSave(), debited)
      const randomCalls = await page.evaluate(() => window.qaDuelRandomCalls)
      await retry.click()
      assert.equal(await rawSave(), debited)
      assert.equal(await retry.isVisible(), true)

      await page.evaluate(() => { window.failV2Write = false; window.qaDuelSample = 0 })
      await retry.click()
      await action('Revanche').waitFor()
      assert.equal(await board.getByRole('heading', { name: 'Spieler 2 gewinnt!' }).count(), 1)
      assert.equal(await board.getByText('Spieler 2 \u00b7 10.100 Chips', { exact: true }).count(), 1)
      assert.equal(await retry.isVisible(), false)
      assert.equal(await page.evaluate(() => window.qaDuelRandomCalls), randomCalls)
      const after = await saved(page)
      assert.deepEqual([after.revision, after.balance, after.duelBalance, after.guestBalance],
        [wagerSaved.revision + 1, 1000000, 990000, 1010000])
      assert.equal(after.history.length, wagerSaved.history.length + 1)
      assert.deepEqual({ id: after.history[0].id, stake: after.history[0].stake, net: after.history[0].net },
        { id, stake: 100, net: -10000 })
      assert.deepEqual(errors, [])
      assert.deepEqual(remote, [])
    } finally {
      await browser.close()
    }
  })
}

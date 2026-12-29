'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href

async function offlineContext(browser, errors, remote, blockWebGL = true) {
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
  context.on('request', request => {
    if (/^https?:/.test(request.url())) remote.push(request.url())
  })
  await context.routeWebSocket(/^wss?:/, socket => {
    remote.push(socket.url())
    return socket.close()
  })
  if (blockWebGL) {
    await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
    })
  }
  return context
}

const BAR_VENUE = { id: 'bar-09', plotId: 'plot-09', kind: 'bar', staff: [], slots: [],
  guests: 0, vault: 0, lastNet: 0, protection: [], order: null }

test('Bar 09 builds, serves drinks, hires a barkeeper and survives reload', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote)
    const city = await context.newPage()
    city.on('pageerror', error => errors.push(error.message))
    await city.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await city.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await city.addInitScript(() => {
      if (!localStorage.getItem('lucky8.v2')) {
        localStorage.setItem('lucky8.v1', JSON.stringify({
          balance: 2999999, duelBalance: 2000000, guestBalance: 3000000,
          tycoon: { owned: true },
        }))
      }
    })
    await city.goto(url)
    const raw = () => city.evaluate(() => localStorage.getItem('lucky8.v2'))
    const save = () => city.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
    const bar = () => save().then(state => state.venues.find(({ id }) => id === 'bar-09'))
    const club = () => save().then(state => state.venues.find(({ id }) => id === 'club-08'))
    const target = key => city.locator(`.world-fallback [data-world-target="${key}"]`)
    const button = name => city.getByRole('button', { name, exact: true })
    const panel = city.locator('.world-panel[open]')
    const reseed = patch => city.evaluate((changes) => {
      const key = 'lucky8.v2'
      const state = JSON.parse(localStorage.getItem(key))
      Object.assign(state, changes)
      state.revision += 1
      localStorage.setItem(key, JSON.stringify(state))
      window.dispatchEvent(new StorageEvent('storage', { key }))
    }, patch)
    const tick = () => city.clock.runFor(3500)

    await city.locator('[data-area="street"][data-renderer="text"]').waitFor()
    // A migrated save has no plot-09 at all; it still offers the bar build.
    const migrated = await save()
    assert.deepEqual(migrated.plots.map(({ id }) => id), ['plot-08'])
    const baselineClub = await club()
    const baselineWallets = { duelBalance: migrated.duelBalance, guestBalance: migrated.guestBalance }
    const plot = target('plot-09')
    assert.equal(await plot.textContent(), 'Bauangebot ansehen')

    // 29,999.99 chips leaves a 0,01 shortfall and never writes.
    await plot.press('Enter')
    assert.equal(await panel.locator('h2').textContent(), 'Bar 09 bauen')
    const buy = button('Bar 09 bauen · 30.000 Chips')
    assert.equal(await buy.isDisabled(), true)
    assert.match(await city.locator('.world-panel-hint').textContent(), /Dir fehlen 0,01 Chips für die Bar\./)
    assert.equal(await raw(), JSON.stringify(migrated), 'A locked offer never writes')

    // Exactly 30,000 chips enables the build; the first write is forced to fail.
    await reseed({ balance: 3000000 })
    assert.equal(await buy.isEnabled(), true)
    const before = await raw()
    await city.evaluate(() => {
      const key = 'lucky8.v2'
      const original = Storage.prototype.setItem
      window.qaWrites = 0
      window.qaReject = true
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          window.qaWrites++
          if (window.qaReject) throw new DOMException('test quota', 'QuotaExceededError')
        }
        return original.call(this, name, value)
      }
    })
    await buy.press('Enter')
    assert.equal(await raw(), before)
    assert.equal(await city.evaluate(() => window.qaWrites), 1)
    assert.match(await city.locator('.world-panel-feedback').textContent(), /nicht gespeichert/)
    await city.evaluate(() => { window.qaReject = false })
    await buy.focus()
    await city.keyboard.down('Enter')
    try {
      await city.keyboard.down('Enter')
    } finally {
      await city.keyboard.up('Enter')
    }
    const built = await save()
    const previous = JSON.parse(before)
    assert.equal(built.balance, 0)
    assert.equal(built.revision, previous.revision + 1)
    assert.deepEqual(built.plots.find(({ id }) => id === 'plot-09'), { id: 'plot-09', venueId: 'bar-09' })
    const builtBar = built.venues.find(({ id }) => id === 'bar-09')
    assert.equal(builtBar.kind, 'bar')
    assert.equal(await city.evaluate(() => window.qaWrites), 2)
    assert.equal(await city.locator('.world-feedback').textContent(),
      'Bar 09 steht. Benutze den Eingang, um deine Bar zu betreten.')
    await panel.waitFor({ state: 'hidden' })
    assert.equal(await plot.textContent(), 'Bar betreten')

    // Entering the bar lists counter, till and exit.
    await plot.press('Enter')
    await city.locator('[data-area="bar"][data-renderer="text"]').waitFor()
    for (const key of ['bar-counter', 'bar-till', 'exit']) assert.ok(await target(key).count() > 0, key)

    // The first shift creates one open order for the player.
    await tick()
    const ordered = await bar()
    assert.ok(['beer', 'wine', 'lemonade'].includes(ordered.order), 'A shift opens one drink order')

    // The counter panel shows the order and the drinks stay focusable between guests.
    await target('bar-counter').press('Enter')
    assert.equal(await panel.locator('h2').textContent(), 'Theke')
    assert.equal(await panel.locator('.world-panel-content > p').first().textContent(),
      'Wähle das bestellte Getränk. Bei einem falschen Getränk geht der Gast, ohne zu zahlen.')
    const orderLine = panel.locator('.world-panel-order')
    const drinkName = { beer: 'Bier', wine: 'Wein', lemonade: 'Limonade' }
    assert.equal(await orderLine.textContent(), `Ein Gast bestellt: ${drinkName[ordered.order]}`)
    assert.equal(await panel.locator('.world-panel-hint').first().textContent(), 'Tresor: 0 Chips')
    const drinks = panel.locator('[data-world-drink]')
    assert.equal(await drinks.count(), 3)
    assert.equal(await drinks.first().getAttribute('aria-disabled'), 'false')

    // A wrong drink sends the guest away unpaid.
    const wrong = ordered.order === 'beer' ? 'wine' : 'beer'
    await panel.locator(`[data-world-drink="${wrong}"]`).press('Enter')
    assert.equal(await city.locator('.world-panel-feedback').textContent(),
      'Falsches Getränk. Der Gast geht, ohne zu zahlen.')
    let state = await bar()
    assert.equal(state.order, null)
    assert.equal(state.vault, 0)
    assert.equal(state.guests, 0)
    assert.equal(state.lastNet, 0)

    // The feedback survives the next tick but clears when a new order arrives.
    await tick()
    state = await bar()
    assert.ok(state.order, 'The next shift opens a new order')
    assert.equal(await city.locator('.world-panel-feedback').textContent(), '')
    assert.equal(await orderLine.textContent(), `Ein Gast bestellt: ${drinkName[state.order]}`)

    // The right drink pays 50 chips into the vault, never the wallet.
    await panel.locator(`[data-world-drink="${state.order}"]`).press('Enter')
    assert.equal(await city.locator('.world-panel-feedback').textContent(),
      'Richtig! 50 Chips liegen im Tresor.')
    state = await bar()
    assert.equal(state.vault, 5000)
    assert.equal(state.guests, 1)
    assert.equal(state.lastNet, 5000)
    assert.equal((await save()).balance, 0, 'Serving never touches the wallet')

    // Held Enter on a drink serves exactly once.
    await tick()
    state = await bar()
    assert.ok(state.order)
    const correct = panel.locator(`[data-world-drink="${state.order}"]`)
    await correct.focus()
    await city.keyboard.down('Enter')
    try {
      await city.keyboard.down('Enter')
    } finally {
      await city.keyboard.up('Enter')
    }
    state = await bar()
    assert.equal(state.vault, 10000, 'One held press serves one guest')
    assert.equal(state.guests, 2)
    assert.equal(state.order, null)

    // The till collects the vault once and reports an empty vault afterwards.
    await city.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await target('bar-till').press('Enter')
    assert.equal(await panel.locator('h2').textContent(), 'Kasse & Team')
    const stats = panel.locator('.world-office-stats')
    assert.equal(await stats.locator('dt').nth(0).textContent(), 'Gäste')
    assert.equal(await stats.locator('dd').nth(0).textContent(), '2')
    assert.equal(await stats.locator('dd').nth(1).textContent(), 'Keiner')
    assert.equal(await stats.locator('dd').nth(2).textContent(), '100 Chips')
    await button('Chips abholen').press('Enter')
    state = await save()
    assert.equal(state.balance, 10000)
    assert.equal((await bar()).vault, 0)
    assert.equal(await city.locator('.world-panel-feedback').textContent(),
      '100 Chips aus dem Tresor abgeholt.')
    await button('Chips abholen').press('Enter')
    assert.equal(await city.locator('.world-panel-feedback').textContent(), 'Kein Guthaben im Tresor.')

    // The barkeeper costs exactly 5,000 chips once and then stays disabled.
    await button('Barkeeper einstellen').press('Enter')
    assert.equal(await panel.locator('h2').textContent(), 'Barkeeper einstellen')
    assert.equal(await panel.locator('.world-panel-content > p').first().textContent(),
      'Ein Barkeeper kostet einmalig 5.000 Chips. Von den 50 Chips pro Getränk behält er 10. Er bedient halb so schnell wie du und arbeitet auch, wenn du nicht in der Bar bist.')
    const confirmHire = button('Barkeeper einstellen · 5.000 Chips')
    assert.equal(await confirmHire.isDisabled(), true)
    assert.match(await city.locator('.world-panel-hint').textContent(), /Dir fehlen .* für den Barkeeper\./)
    await button('Zurück zur Kasse').press('Enter')
    await reseed({ balance: 500000 })
    await button('Barkeeper einstellen').press('Enter')
    assert.equal(await confirmHire.isEnabled(), true)
    await confirmHire.focus()
    await city.keyboard.down('Enter')
    try {
      await city.keyboard.down('Enter')
    } finally {
      await city.keyboard.up('Enter')
    }
    state = await save()
    assert.equal(state.balance, 0)
    const hired = state.venues.find(({ id }) => id === 'bar-09')
    assert.equal(hired.staff.filter(({ role }) => role === 'bartender').length, 1)
    assert.equal(hired.bartenderShifts, 0)
    assert.equal(await city.locator('.world-panel-feedback').textContent(),
      'Dein Barkeeper steht jetzt an der Theke.')
    assert.equal(await panel.locator('h2').textContent(), 'Kasse & Team')
    assert.equal(await button('Barkeeper eingestellt').isDisabled(), true)

    // Back on the street the bartender earns 40 chips every second shift.
    await city.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await target('exit').press('Enter')
    await city.locator('[data-area="street"][data-renderer="text"]').waitFor()
    const beforeShifts = await bar()
    await tick()
    await tick()
    state = await bar()
    assert.equal(state.vault, beforeShifts.vault + 4000, 'The bartender earns 40 chips on every second shift')
    assert.equal(state.lastNet, 4000)
    assert.equal(state.guests, beforeShifts.guests + 1)
    assert.equal(state.order, null, 'The bartender settles the order he served')
    const untouched = ({ id, kind, plotId, slots, staff, protection }) =>
      JSON.stringify({ id, kind, plotId, slots, staff, protection })
    assert.equal(untouched(await club()), untouched(baselineClub), 'Club 08 structure stays untouched')
    const wallets = await save()
    assert.equal(wallets.duelBalance, baselineWallets.duelBalance)
    assert.equal(wallets.guestBalance, baselineWallets.guestBalance)
    assert.deepEqual(wallets.history, [])

    // The earned chips collect through the same till.
    await target('plot-09').press('Enter')
    await city.locator('[data-area="bar"][data-renderer="text"]').waitFor()
    await target('bar-till').press('Enter')
    await button('Chips abholen').press('Enter')
    state = await save()
    assert.equal(state.balance, 4000)
    assert.equal((await bar()).vault, 0)

    // At the counter an order the bartender served cannot be served again.
    await city.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await target('bar-counter').press('Enter')
    await tick()
    const shared = (await bar()).order
    assert.ok(shared)
    await tick()
    const settled = await raw()
    assert.equal((await bar()).vault, 4000)
    assert.equal(await panel.locator(`[data-world-drink="${shared}"]`).getAttribute('aria-disabled'), 'true')
    await panel.locator(`[data-world-drink="${shared}"]`).press('Enter')
    assert.equal(await raw(), settled)
    await tick()

    // A reload keeps venue, staff, plot and wallets; the street position resets.
    const persisted = await raw()
    await city.reload()
    assert.equal(await raw(), persisted)
    await city.locator('[data-area="street"][data-renderer="text"]').waitFor()
    const reloaded = await bar()
    assert.equal(reloaded.staff.length, 1)
    assert.ok(reloaded.order, 'The open order survives the reload')
    await target('plot-09').press('Enter')
    await city.locator('[data-area="bar"][data-renderer="text"]').waitFor()
    assert.ok(await target('bar-counter').count() > 0)

    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

test('offline 3D walks into Bar 09 and back out to its door', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote, false)
    const city = await context.newPage()
    city.on('pageerror', error => errors.push(error.message))
    await city.addInitScript(() => {
      const schedule = window.setInterval
      window.setInterval = (callback, delay, ...args) => delay === window.Lucky8Tycoon?.SHIFT_MS
        ? 0 : schedule.call(window, callback, delay, ...args)
      if (!localStorage.getItem('lucky8.v2')) {
        localStorage.setItem('lucky8.v1', JSON.stringify({
          balance: 5000000, duelBalance: 2000000, guestBalance: 3000000,
          tycoon: { owned: true },
        }))
      }
    })
    await city.goto(url)
    await city.locator('[data-area="street"][data-renderer="webgl"]').waitFor()
    // Seed an owned bar with one open order and a barkeeper on duty.
    await city.evaluate(() => {
      const key = 'lucky8.v2'
      const state = JSON.parse(localStorage.getItem(key))
      state.plots = [...state.plots, { id: 'plot-09', venueId: 'bar-09' }]
      state.venues = [...state.venues, {
        id: 'bar-09', plotId: 'plot-09', kind: 'bar',
        staff: [{ role: 'bartender', count: 1 }], slots: [], guests: 7, vault: 20000, lastNet: 4000,
        protection: [], order: 'beer', bartenderShifts: 1,
      }]
      state.revision += 1
      localStorage.setItem(key, JSON.stringify(state))
      window.dispatchEvent(new StorageEvent('storage', { key }))
    })
    await city.evaluate(() => {
      const update = THREE.Scene.prototype.updateMatrixWorld
      THREE.Scene.prototype.updateMatrixWorld = function (...args) {
        const avatar = this.children.find(child => child.isGroup)
        if (avatar) window.qaPosition = [avatar.position.x, avatar.position.z]
        return update.apply(this, args)
      }
    })
    const position = () => city.evaluate(() => window.qaPosition)
    const caption = text => city.waitForFunction(value => {
      const button = document.querySelector('[data-world-interact]')
      return button?.querySelector('span').textContent === value && button.getAttribute('aria-disabled') === 'false'
    }, text)
    const pressE = () => city.keyboard.press('e')
    const panel = city.locator('.world-panel[open]')

    // Walk around the taxi, west along the pavement, then south to the bar door.
    await city.keyboard.down('s')
    try {
      await city.waitForFunction(() => (window.qaPosition || [])[1] > 8.4)
    } finally {
      await city.keyboard.up('s')
    }
    await city.keyboard.down('a')
    try {
      await city.waitForFunction(() => (window.qaPosition || [])[0] < -14.2)
    } finally {
      await city.keyboard.up('a')
    }
    await city.keyboard.down('s')
    try {
      await caption('Bar betreten')
    } finally {
      await city.keyboard.up('s')
    }
    await pressE()
    await city.locator('[data-area="bar"][data-renderer="webgl"]').waitFor()

    // Pass the till first; the east aisle then leads behind the counter.
    await city.keyboard.down('w')
    try {
      await city.waitForFunction(() => (window.qaPosition || [])[1] < 3)
    } finally {
      await city.keyboard.up('w')
    }
    await city.keyboard.down('d')
    try {
      await city.waitForFunction(() => (window.qaPosition || [])[0] > 4.5)
    } finally {
      await city.keyboard.up('d')
    }
    await city.keyboard.down('w')
    try {
      await city.waitForFunction(() => (window.qaPosition || [])[1] < -5.2)
    } finally {
      await city.keyboard.up('w')
    }
    await city.keyboard.down('a')
    try {
      await caption('An der Theke arbeiten')
    } finally {
      await city.keyboard.up('a')
    }
    await pressE()
    await panel.waitFor()
    assert.equal(await panel.locator('h2').textContent(), 'Theke')
    assert.equal(await panel.locator('.world-panel-order').textContent(), 'Ein Gast bestellt: Bier')
    assert.equal(await panel.locator('.world-panel-hint').first().textContent(), 'Tresor: 200 Chips')
    assert.equal(await panel.locator('[data-world-drink="beer"]').getAttribute('aria-disabled'), 'false')
    await city.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })

    // The till stands at the front right and shows guests, staff, vault and last sale.
    await city.keyboard.down('d')
    try {
      await city.waitForFunction(() => (window.qaPosition || [])[0] > 4.4)
    } finally {
      await city.keyboard.up('d')
    }
    await city.keyboard.down('s')
    try {
      await caption('Kasse öffnen')
    } finally {
      await city.keyboard.up('s')
    }
    await pressE()
    await panel.waitFor()
    assert.equal(await panel.locator('h2').textContent(), 'Kasse & Team')
    const stats = panel.locator('.world-office-stats')
    assert.equal(await stats.locator('dd').nth(0).textContent(), '7')
    assert.equal(await stats.locator('dd').nth(1).textContent(), 'Eingestellt')
    assert.equal(await stats.locator('dd').nth(2).textContent(), '200 Chips')
    assert.equal(await stats.locator('dd').nth(3).textContent(), '+40 Chips')
    assert.equal(await panel.getByRole('button', { name: 'Barkeeper eingestellt', exact: true }).isDisabled(), true)
    await city.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })

    // Leaving the bar returns to the pavement in front of it.
    await city.keyboard.down('a')
    try {
      await city.waitForFunction(() => Math.abs((window.qaPosition || [])[0] ?? 99) < 1.6)
    } finally {
      await city.keyboard.up('a')
    }
    await city.keyboard.down('s')
    try {
      await caption('Zur Straße')
    } finally {
      await city.keyboard.up('s')
    }
    await pressE()
    await city.locator('[data-area="street"][data-renderer="webgl"]').waitFor()
    const spot = await position()
    assert.ok(Math.abs(spot[0] + 14.5) < 0.6 && Math.abs(spot[1] - 13.5) < 0.6,
      `Exit lands in front of Bar 09, got ${spot}`)
    await caption('Bar betreten')

    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

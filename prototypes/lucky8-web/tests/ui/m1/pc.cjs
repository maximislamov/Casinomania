'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const fixtures = require('../../contracts/m0-v1.json')
const worldFixtures = require('../../contracts/m0-v2-world.json')

const offlineFile = path.resolve(process.argv[2] || path.join(__dirname, '../../../dist/Lucky8-3D.html'))
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
const area = (page, name, renderer = 'webgl') => page.locator(`[data-area="${name}"][data-renderer="${renderer}"]`)
const action = (page, name) => page.getByRole('button', { name, exact: true })
const buildButton = (page) => action(page, 'Club 08 bauen · 15.000 Chips')

async function diceMotionPreference(page) {
  const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  await target('entrance').press('Enter')
  await area(page, 'casino', 'text').waitFor()
  await target('dice').press('Enter')
  await page.locator('.quick [data-value="50"]').click()
  await page.locator('.quick [data-value="100"]').click()
  await page.evaluate(() => {
    const random = Crypto.prototype.getRandomValues
    Crypto.prototype.getRandomValues = function (array) {
      return array instanceof Uint32Array && array.length === 1 ? array.fill(0) : random.call(this, array)
    }
  })
  const animations = () => page.evaluate(() => [
    getComputedStyle(document.querySelector('.bounce-dice-halo')).animationName,
    getComputedStyle(document.querySelector('.bounce-dice-orbit')).animationName,
    getComputedStyle(document.querySelector('.bounce-cube')).animationName,
    getComputedStyle(document.querySelector('.bounce-result-orb'), '::before').animationName,
    getComputedStyle(document.querySelector('.bounce-result-orb')).animationName,
  ])
  const roll = page.locator('.bounce-roll-button')
  const playing = page.locator('.stake.playing')
  for (const reduced of [true, false]) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
    if (reduced) assert.deepEqual(await animations(), Array(5).fill('none'), 'Dice idle respects reduced motion')
    const before = await saved(page)
    await page.evaluate(() => {
      const number = document.querySelector('.bounce-result-number')
      window.qaDiceChanges = []
      window.qaDiceParticles = 0
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.target === number) window.qaDiceChanges.push(...Array.from(record.addedNodes, (node) => node.textContent))
          else window.qaDiceParticles += record.addedNodes.length
        }
      })
      observer.observe(number, { childList: true })
      observer.observe(document.querySelector('.bounce-dice-explosion'), { childList: true })
      window.qaDiceStop = () => observer.disconnect()
    })
    await roll.click()
    await playing.waitFor()
    if (reduced) assert.deepEqual(await animations(), Array(5).fill('none'), 'Dice roll respects reduced motion')
    else assert.equal((await animations())[2], 'bounce-cube-spin')
    await playing.waitFor({ state: 'detached', timeout: 10000 })
    const visual = await page.evaluate(() => {
      window.qaDiceStop()
      return { numbers: window.qaDiceChanges, particles: window.qaDiceParticles }
    })
    if (reduced) {
      assert.deepEqual(await animations(), Array(5).fill('none'))
      assert.deepEqual(visual, { numbers: ['??', '01'], particles: 0 })
    } else {
      assert.equal((await animations())[4], 'bounce-result-pop')
      assert.ok(visual.numbers.length > 2 && visual.particles > 0, 'Normal Dice still animates and shows confetti')
    }
    const after = await saved(page)
    assert.equal(after.history.length, before.history.length + 1)
    const { id, stake, net } = after.history[0]
    assert.deepEqual([id, stake, net], ['dice', 100, 9796])
    assert.deepEqual([after.balance, after.duelBalance, after.guestBalance],
      [before.balance + 9796, before.duelBalance, before.guestBalance])
  }
}

async function walk(page, keys, caption) {
  for (const key of keys) await page.keyboard.down(key)
  try {
    await page.waitForFunction((text) => {
      const button = document.querySelector('[data-world-interact]')
      return button?.querySelector('span').textContent === text && button.getAttribute('aria-disabled') === 'false'
    }, caption)
  } finally {
    for (const key of keys) await page.keyboard.up(key)
  }
}

async function scenario(browser, { legacy, v2, fallback = false, pauseShifts = false } = {}, run) {
  const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } })
  const remote = []
  context.on('request', (request) => {
    if (/^https?:/.test(request.url())) remote.push(request.url())
  })
  await context.routeWebSocket(/^wss?:/, (socket) => {
    remote.push(socket.url())
    return socket.close()
  })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(({ legacy, v2, fallback, pauseShifts }) => {
      if (v2 && !localStorage.getItem('lucky8.v2')) {
        localStorage.setItem('lucky8.v2', JSON.stringify(v2))
      }
      if (legacy && !localStorage.getItem('lucky8.v2')) {
        localStorage.setItem('lucky8.v1', JSON.stringify(legacy))
      }
      if (fallback) {
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          if (kind === 'webgl2' || kind === 'webgl' || kind === 'experimental-webgl') return null
          return getContext.call(this, kind, ...args)
        }
      }
      if (pauseShifts) {
        const schedule = window.setInterval
        window.setInterval = (callback, delay, ...args) => {
          if (delay === window.Lucky8Tycoon?.SHIFT_MS) {
            window.m1RunShift = callback
            return 0
          }
          return schedule.call(window, callback, delay, ...args)
        }
      }
    }, { legacy, v2, fallback, pauseShifts })
    await page.goto(pathToFileURL(offlineFile).href)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    assert.equal(await page.evaluate(() => typeof window.Lucky8Property?.dispatch), 'function', 'Use a build with the M1D host')
    await area(page, 'street', fallback ? 'text' : 'webgl').waitFor()
    await run(page)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await context.close()
  }
}

async function animatedKeyboard(page) {
  const stations = [
    ['slots', '.spin-slot-button'],
    ['dice', '.bounce-roll-button'],
    ['plinko', '.bounce-play-button'],
    ['roulette', '.spin-spin-button'],
  ]
  const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  await target('entrance').press('Enter')
  for (const [id, selector] of stations) {
    await area(page, 'casino', 'text').waitFor()
    await target(id).press('Enter')
    const button = page.locator(selector)
    const playing = page.locator('.stake.playing')
    const rules = page.locator('#rules')
    await page.locator('.quick [data-value="50"]').click()
    const before = await saved(page)
    await button.focus()
    await page.keyboard.down('Enter')
    try {
      await playing.waitFor()
      await playing.waitFor({ state: 'detached', timeout: 15000 })
      assert.equal(await button.evaluate((node) => node === document.activeElement), true, `${id} restores play-button focus`)
      const raw = await page.evaluate(() => localStorage.getItem('lucky8.v2'))
      await page.keyboard.down('Enter')
      await page.keyboard.down('Enter')
      assert.equal(await page.evaluate(() => localStorage.getItem('lucky8.v2')), raw, `${id} does not rebook on held Enter`)
    } finally {
      await page.keyboard.up('Enter')
    }
    const settled = await saved(page)
    assert.equal(settled.history.length, before.history.length + 1)
    assert.equal(settled.history[0].id, id)
    await page.keyboard.press('Enter')
    await playing.waitFor()
    await rules.focus()
    await playing.waitFor({ state: 'detached', timeout: 15000 })
    assert.equal(await rules.evaluate((node) => node === document.activeElement), true, `${id} does not steal focus`)
    const next = await saved(page)
    assert.equal(next.history.length, settled.history.length + 1)
    assert.equal(next.history[0].id, id)
    assert.deepEqual([next.duelBalance, next.guestBalance], [before.duelBalance, before.guestBalance])
    await page.locator('.table-heading [data-page="world"]').press('Enter')
  }
}

async function withoutFunds(page) {
  await walk(page, ['s'], 'Bauangebot ansehen')
  await page.keyboard.press('e')
  assert.equal(await buildButton(page).isDisabled(), true)
  assert.match(await page.locator('.world-panel-hint').textContent(), /Dir fehlen 5\.000 Chips/)
}

async function blockedBuild(page) {
  const raw = '{broken-save'
  await page.evaluate((raw) => localStorage.setItem('lucky8.v2', raw), raw)
  await page.reload()
  await area(page, 'street', 'text').waitFor()
  assert.equal(await page.locator('#save-warning').isVisible(), true)
  await page.locator('.world-fallback [data-world-target="plot-08"]').press('Enter')
  const button = buildButton(page)
  await button.waitFor()
  assert.equal(await button.isDisabled(), true)
  assert.match(await page.locator('.world-panel-hint').textContent(), /Spielstand.*nicht verfügbar.*Bauen ist gesperrt/)
  assert.equal(await page.evaluate(() => localStorage.getItem('lucky8.v2')), raw)
}

async function slotsMotionPreference(page) {
  const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  await target('entrance').press('Enter')
  await area(page, 'casino', 'text').waitFor()
  await target('slots').press('Enter')
  await page.locator('.quick [data-value="50"]').click()
  await page.locator('.quick [data-value="100"]').click()
  await page.evaluate(() => {
    const samples = [0, 0, 16, 0, 8, 0].map((slot) => Math.floor((slot + 0.5) / 24 * 2 ** 32))
    const random = Crypto.prototype.getRandomValues
    let i = 0
    Crypto.prototype.getRandomValues = function (array) {
      if (!(array instanceof Uint32Array) || array.length !== 1) return random.call(this, array)
      return array.fill(samples[i++ % samples.length])
    }
  })
  const canvas = page.locator('.spin-slot-canvas')
  const play = page.locator('.spin-slot-button')
  const playing = page.locator('.stake.playing')
  const status = page.locator('.spin-slot-status')
  for (const reduced of [true, false]) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
    const before = await saved(page)
    await play.click()
    await playing.waitFor()
    const frames = await canvas.evaluate(async (node) => {
      const samples = new Set()
      for (let i = 0; i < 5; i++) {
        await new Promise(requestAnimationFrame)
        samples.add(node.toDataURL())
      }
      return [...samples]
    })
    assert.equal(frames.length === 1, reduced, 'Only the reduced-motion Lucky 7 reels stay visually still')
    await playing.waitFor({ state: 'detached', timeout: 10000 })
    assert.equal(await status.locator('strong').textContent(), '3\u00d77')
    assert.equal(await status.evaluate((node) => getComputedStyle(node).animationName), reduced ? 'none' : 'spin-win-flash')
    if (reduced) assert.notEqual(await canvas.evaluate((node) => node.toDataURL()), frames[0], 'Final symbols are painted after settlement')
    const after = await saved(page)
    assert.equal(after.history.length, before.history.length + 1)
    const { id, stake, net } = after.history[0]
    assert.deepEqual([id, stake, net], ['slots', 100, 240000])
    assert.deepEqual([after.balance, after.duelBalance, after.guestBalance],
      [before.balance + 240000, before.duelBalance, before.guestBalance])
  }
}

async function buildAndReturn(page) {
  await page.evaluate(() => {
    // Sample the rendered avatar to distinguish returning to the table from
    // being reset to the interior spawn.
    const update = THREE.Scene.prototype.updateMatrixWorld
    THREE.Scene.prototype.updateMatrixWorld = function (...args) {
      const avatar = this.children.find((child) => child.isGroup)
      if (avatar) window.m1Avatar = [avatar.position.x, avatar.position.z]
      return update.apply(this, args)
    }
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'lucky8.v2' && window.m1FailSave) throw new DOMException('QA write failure', 'QuotaExceededError')
      return setItem.call(this, key, value)
    }
  })
  await walk(page, ['w'], 'Lucky8 betreten')
  assert.equal(await page.locator('.world-prompt-copy p').textContent(), '8 Spiele mit Spielchips · 4 Duelle mit Duellchips')
  await page.keyboard.press('e')
  await area(page, 'casino').waitFor()
  await walk(page, ['ArrowDown'], 'Zur Straße')
  await page.keyboard.press('e')
  await area(page, 'street').waitFor()
  await walk(page, ['s'], 'Bauangebot ansehen')
  await page.keyboard.press('e')
  await page.evaluate(() => { window.m1FailSave = true })
  await buildButton(page).click()
  await page.getByText('Der Bau wurde nicht gespeichert. Bitte versuche es erneut.').waitFor()
  assert.equal((await saved(page)).balance, 1510000)
  assert.equal((await saved(page)).plots.find(({ id }) => id === 'plot-08').venueId, null)
  await page.evaluate(() => { window.m1FailSave = false })
  await buildButton(page).click()
  await action(page, 'Privatcasino betreten').waitFor()
  const built = await saved(page)
  assert.equal(built.balance, 10000)
  assert.equal(built.plots.find(({ id }) => id === 'plot-08').venueId, 'club-08')
  assert.equal(built.venues.find(({ id }) => id === 'club-08').slots[0], 'slots')

  await page.keyboard.press('e')
  await area(page, 'owner').waitFor()
  await walk(page, ['a', 'w'], 'Lucky 7 spielen')
  const before = await page.evaluate(() => window.m1Avatar)
  await page.keyboard.press('e')
  const back = page.locator('.table-heading [data-page="world"]')
  assert.equal(await back.evaluate((button) => button === document.activeElement), true, 'Entering a 3D station focuses Return')
  await page.locator('.spin-slot-button').click()
  await action(page, 'Drehen').waitFor()
  assert.equal((await saved(page)).history[0].id, 'slots')
  await back.press('Enter')
  await area(page, 'owner').waitFor()
  assert.equal(await page.locator('.world-stage').evaluate((stage) => stage === document.activeElement), true)
  assert.deepEqual(await page.evaluate(() => window.m1Avatar), before)
  await walk(page, ['ArrowRight', 'ArrowDown'], 'Zur Straße')
  await page.keyboard.press('e')
  await area(page, 'street').waitFor()
  await action(page, 'Privatcasino betreten').waitFor()
  await page.reload()
  await area(page, 'street').waitFor()
  await walk(page, ['s'], 'Privatcasino betreten')
  await page.keyboard.press('e')
  await area(page, 'owner').waitFor()
  assert.equal((await saved(page)).venues.find(({ id }) => id === 'club-08').slots[0], 'slots')
}

async function legacyOwner(page) {
  await action(page, 'Privatcasino betreten').click()
  await area(page, 'owner', 'text').waitFor()
  const station = page.locator('.world-fallback [data-world-target="pad-1"]')
  const back = page.locator('.table-heading [data-page="world"]')
  const slots = page.locator('.spin-slot-button')
  const rawSave = () => page.evaluate(() => localStorage.getItem('lucky8.v2'))
  await page.locator('#sound').click()
  const before = await saved(page)
  await station.focus()
  await page.keyboard.down('Enter')
  try {
    await slots.waitFor()
    assert.equal(await back.evaluate((button) => button === document.activeElement), true)
    const opened = await rawSave()
    await page.keyboard.down('Enter')
    assert.equal(await back.isVisible(), true, 'Held Enter must not leave the station')
    assert.equal(await rawSave(), opened)
  } finally {
    await page.keyboard.up('Enter')
  }
  await page.keyboard.down('Enter')
  try {
    await area(page, 'owner', 'text').waitFor()
    assert.equal(await station.evaluate((button) => button === document.activeElement), true)
    const returned = await rawSave()
    await page.keyboard.down('Enter')
    assert.equal(await slots.count(), 0, 'Held Enter must not reopen the station')
    assert.equal(await rawSave(), returned)
  } finally {
    await page.keyboard.up('Enter')
  }
  await page.keyboard.press('Enter')
  await slots.waitFor()
  const after = await saved(page)
  assert.equal(after.balance, before.balance)
  assert.deepEqual(after.history, before.history)
}

async function hireRequiresSeparateEnter(page) {
  await action(page, 'Privatcasino betreten').click()
  await area(page, 'owner', 'text').waitFor()
  const office = page.locator('.world-fallback [data-world-target="office"]')
  await office.press('Enter')
  const panel = page.locator('.world-panel[open]')
  const offer = action(page, 'Mitarbeiter einstellen')
  const confirm = action(page, 'Mitarbeiter einstellen \u00b7 1.300 Chips')
  async function holdEnter(button) {
    await button.focus()
    await page.keyboard.down('Enter')
    try {
      await page.keyboard.down('Enter')
    } finally {
      await page.keyboard.up('Enter')
    }
  }
  const rawSave = () => page.evaluate(() => localStorage.getItem('lucky8.v2'))
  const beforeRaw = await rawSave()
  const before = JSON.parse(beforeRaw)
  await holdEnter(offer)
  assert.equal(await panel.locator('h2').textContent(), 'Mitarbeiter einstellen', 'Held Enter must not confirm hiring')
  assert.equal(await rawSave(), beforeRaw)
  assert.equal(await confirm.evaluate((button) => button === document.activeElement), true)

  await holdEnter(confirm)
  assert.equal(await panel.locator('h2').textContent(), 'B\u00fcro', 'Held Enter must not close the office after hiring')
  assert.equal(await panel.locator('.world-close').evaluate((button) => button === document.activeElement), true)
  const hiredRaw = await rawSave()
  const hired = JSON.parse(hiredRaw)
  assert.deepEqual(hired, { ...before, revision: before.revision + 1, balance: before.balance - 130000,
    venues: [{ ...before.venues[0], staff: [{ role: 'legacy', count: 1 }] }] })
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.equal(await office.evaluate((button) => button === document.activeElement), true)
  assert.equal(await rawSave(), hiredRaw)
}

async function clubDialogFocus(page) {
  await action(page, 'Privatcasino betreten').click()
  const textClub = area(page, 'owner', 'text')
  await textClub.waitFor()
  const office = textClub.locator('[data-world-target="office"]')
  const pad = textClub.locator('[data-world-target="pad-2"]')
  const dialog = page.getByRole('dialog')
  const isFocused = (locator) => locator.evaluate((node) => document.activeElement === node)

  await office.press('Enter')
  await dialog.waitFor()
  await page.evaluate(() => window.m1RunShift())
  await dialog.getByText('Direktor', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  const officeFocused = await isFocused(office)

  await pad.press('Enter')
  await dialog.locator('[data-world-machine="dice"]').click()
  await dialog.getByRole('button', { name: /^Dice bauen/ }).press('Enter')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await pad.textContent(), 'Dice spielen')
  assert.deepEqual({ office: officeFocused, pad: await isFocused(pad) }, { office: true, pad: true },
    'Keep focus on the rebuilt office and slot buttons after closing their dialogs')
}

async function occupiedPlotSurvivesSettings(page) {
  const before = await saved(page)
  await page.locator('#sound').click()
  const after = { ...before, sound: !before.sound, revision: before.revision + 1 }
  assert.deepEqual(await saved(page), after)
  await page.reload()
  await area(page, 'street', 'text').waitFor()
  assert.deepEqual(await saved(page), after)
  const offer = await page.evaluate(() => {
    const world = JSON.parse(localStorage.getItem('lucky8.v2'))
    return window.Lucky8Property.offers(world).find(({ type }) => type === 'build')
  })
  assert.equal(offer.enabled, false)
  assert.equal(offer.reason, 'PLOT_OCCUPIED')
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    await scenario(browser, { fallback: true, pauseShifts: true }, animatedKeyboard)
    console.log(`Chrome ${browser.version()}: animated keyboard checks passed at four tables (${offlineFile})`)
    const guest = fixtures.find(({ name }) => name === 'guest').legacy
    await scenario(browser, { fallback: true }, plinkoMotionPreference)
    console.log(`Chrome ${browser.version()}: Plinko motion preferences passed (${offlineFile})`)
    const owner = fixtures.find(({ name }) => name === 'owner').legacy
    await scenario(browser, { legacy: { ...fixtures[0].legacy, balance: 1510000 }, fallback: true }, blockedBuild)
    await scenario(browser, { legacy: { ...owner, balance: 2000000, tycoon: { ...owner.tycoon, staff: 0 } }, fallback: true, pauseShifts: true }, hireRequiresSeparateEnter)
    await scenario(browser, {}, withoutFunds)
    await scenario(browser, { fallback: true }, slotsMotionPreference)
    console.log(`Chrome ${browser.version()}: Lucky 7 motion preferences passed (${offlineFile})`)
    await scenario(browser, { legacy: { ...guest, balance: 1510000, bet: 10 } }, buildAndReturn)
    await scenario(browser, { fallback: true }, diceMotionPreference)
    console.log(`Chrome ${browser.version()}: Dice motion preferences passed (${offlineFile})`)
    await scenario(browser, { legacy: owner, fallback: true, pauseShifts: true }, legacyOwner)
    const { world } = worldFixtures.cases.find(({ name }) => name === 'two-venues')
    const { tycoon, ...playerData } = guest
    const venue = { ...world.venues.find(({ id }) => id === 'venue-example-2'), plotId: 'plot-08' }
    const v2 = { ...playerData, ...world, schemaVersion: worldFixtures.schemaVersion,
      balance: 1500000, plots: [{ id: 'plot-08', venueId: venue.id }], venues: [venue],
    }
    await scenario(browser, { v2, fallback: true, pauseShifts: true }, occupiedPlotSurvivesSettings)
    await scenario(browser, { legacy: { ...owner, balance: 1000000, tycoon: { ...owner.tycoon, guests: 19, slots: ['slots'] } }, fallback: true, pauseShifts: true }, clubDialogFocus)
    console.log(`Chrome ${browser.version()}: all M1 offline cases passed (${offlineFile})`)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

async function plinkoMotionPreference(page) {
  const target = (id) => page.locator(`.world-fallback [data-world-target="${id}"]`)
  await target('entrance').press('Enter')
  await area(page, 'casino', 'text').waitFor()
  await target('plinko').press('Enter')
  await page.locator('.quick [data-value="50"]').click()
  await page.locator('.quick [data-value="100"]').click()
  await page.evaluate(() => {
    const random = Crypto.prototype.getRandomValues
    Crypto.prototype.getRandomValues = function (array) {
      return array instanceof Uint32Array && array.length === 1 ? array.fill(0xffffffff) : random.call(this, array)
    }
    // A browser can supply a frame timestamp from just before the round started.
    const requestFrame = window.requestAnimationFrame
    window.requestAnimationFrame = (callback) => {
      if (callback.name !== 'animate') return requestFrame.call(window, callback)
      window.requestAnimationFrame = requestFrame
      return requestFrame.call(window, () => {
        window.qaPlinkoEarlyFrame = true
        callback(0)
      })
    }
  })
  const play = page.locator('.bounce-play-button')
  const playing = page.locator('.stake.playing')
  const board = page.locator('.bounce-board-wrap')
  const bin = page.locator('.bounce-bin-hit')
  for (const reduced of [true, false]) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
    assert.equal(await board.evaluate((node) => getComputedStyle(node, '::after').animationName),
      reduced ? 'none' : 'bounce-sheen', 'Plinko idle respects the motion preference')
    const before = await saved(page)
    await play.click()
    await playing.waitFor()
    const frames = await page.locator('.bounce-plinko-canvas').evaluate(async (canvas) => {
      const samples = new Set()
      for (let i = 0; i < 4; i++) {
        await new Promise(requestAnimationFrame)
        samples.add(canvas.toDataURL())
      }
      return samples.size
    })
    assert.equal(frames === 1, reduced, 'Only the reduced-motion board stays visually still during the fall')
    await playing.waitFor({ state: 'detached', timeout: 10000 })
    assert.equal(await page.evaluate(() => window.qaPlinkoEarlyFrame), true)
    assert.equal(await bin.getAttribute('data-index'), '0')
    assert.equal(await bin.evaluate((node) => getComputedStyle(node).animationName), reduced ? 'none' : 'bounce-bin-hit')
    const after = await saved(page)
    assert.equal(after.history.length, before.history.length + 1)
    const { id, stake, net } = after.history[0]
    assert.deepEqual([id, stake, net], ['plinko', 100, 70000])
    assert.deepEqual([after.balance, after.duelBalance, after.guestBalance],
      [before.balance + 70000, before.duelBalance, before.guestBalance])
  }
}

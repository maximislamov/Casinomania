'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const fixtures = require('../../contracts/m0-v1.json')

const offlineFile = path.resolve(process.argv[2] || path.join(__dirname, '../../../dist/Lucky8-3D.html'))
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
const area = (page, name, renderer = 'webgl') => page.locator(`[data-area="${name}"][data-renderer="${renderer}"]`)
const action = (page, name) => page.getByRole('button', { name, exact: true })
const buildButton = (page) => action(page, 'Club 08 bauen · 15.000 Chips')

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

async function scenario(browser, { legacy, fallback = false, pauseShifts = false } = {}, run) {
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
    await page.addInitScript(({ legacy, fallback, pauseShifts }) => {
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
          if (delay === window.Lucky8Tycoon?.SHIFT_MS) return 0
          return schedule.call(window, callback, delay, ...args)
        }
      }
    }, { legacy, fallback, pauseShifts })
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

async function withoutFunds(page) {
  await walk(page, ['s'], 'Bauangebot ansehen')
  await page.keyboard.press('e')
  assert.equal(await buildButton(page).isDisabled(), true)
  assert.match(await page.locator('.world-panel-hint').textContent(), /fehlen Spielchips/)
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
  await page.locator('.spin-slot-button').click()
  await action(page, 'Drehen').waitFor()
  assert.equal((await saved(page)).history[0].id, 'slots')
  await page.locator('nav [data-page="world"]').click()
  await area(page, 'owner').waitFor()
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
  await action(page, 'Lucky 7 spielen').click()
  await page.locator('.spin-slot-button').waitFor()
  assert.equal((await saved(page)).balance, fixtures.find(({ name }) => name === 'owner').legacy.balance)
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

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const guest = fixtures.find(({ name }) => name === 'guest').legacy
    const owner = fixtures.find(({ name }) => name === 'owner').legacy
    await scenario(browser, { legacy: { ...owner, balance: 2000000, tycoon: { ...owner.tycoon, staff: 0 } }, fallback: true, pauseShifts: true }, hireRequiresSeparateEnter)
    await scenario(browser, {}, withoutFunds)
    await scenario(browser, { legacy: { ...guest, balance: 1510000, bet: 10 } }, buildAndReturn)
    await scenario(browser, { legacy: owner, fallback: true }, legacyOwner)
    console.log(`Chrome ${browser.version()}: all four M1 offline cases passed (${offlineFile})`)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

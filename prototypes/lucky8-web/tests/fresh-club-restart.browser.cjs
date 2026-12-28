'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
const button = (page, name) => page.getByRole('button', { name, exact: true })
const target = (page, id) => page.locator(`.world-fallback button[data-world-target="${id}"]`)
const club = save => save.venues.find(venue => venue.id === 'club-08')
const history = save => save.history.map(({ id, stake, net }) => [id, stake, net])
const wallets = save => [save.balance, save.duelBalance, save.guestBalance]

async function openGame(page, id) {
  await target(page, id).press('Enter')
  await button(page, 'Zur 3D-Welt').waitFor()
}

test('Club 08 survives an offline Chrome process restart', async () => {
  const profile = mkdtempSync(path.join(tmpdir(), 'casino-mania-chrome-restart-'))
  const options = { channel: 'chrome', chromiumSandbox: true, offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' }
  let context = await chromium.launchPersistentContext(profile, options)
  try {
    const remote = []
    const errors = []
    const watch = page => page.on('pageerror', error => errors.push(error.message))
    async function monitor(ctx) {
      ctx.on('request', request => {
        if (/^https?:/.test(request.url())) remote.push(request.url())
      })
      await ctx.routeWebSocket(/^wss?:/, socket => {
        remote.push(socket.url())
        return socket.close()
      })
    }
    await monitor(context)
    const page = context.pages()[0]
    watch(page)
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    const initWorld = () => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (['webgl2', 'webgl', 'experimental-webgl'].includes(kind)) return null
        return getContext.call(this, kind, ...args)
      }
      // Only the shift tick is manual; real game handlers and persistence still run.
      const schedule = window.setInterval
      window.setInterval = (fn, delay, ...args) => {
        if (delay !== window.Lucky8Tycoon?.SHIFT_MS) return schedule(fn, delay, ...args)
        window.qaShift = () => fn(...args)
        return 0
      }
    }
    await context.addInitScript(initWorld)
    await page.goto(url)
    assert.deepEqual(await page.evaluate(() => [navigator.onLine, localStorage.getItem('lucky8.v1'), localStorage.getItem('lucky8.v2')]),
      [false, null, null])
    await page.evaluate(() => {
      // Supply samples only, without seeding chips, history, or casino state.
      const random = Crypto.prototype.getRandomValues
      const lucky7 = [0, 0, 16, 0, 8, 0].map(slot => Math.floor((slot + 0.5) / 24 * 2 ** 32))
      let draw = 0
      Crypto.prototype.getRandomValues = function (array) {
        if (!(array instanceof Uint32Array) || array.length !== 1) return random.call(this, array)
        return array.fill(window.qaRandom === 'slots' ? lucky7[draw++ % lucky7.length] : window.qaRandom === 'high' ? 0xffffffff : 0)
      }
    })
    const press = name => button(page, name).press('Enter')
    const back = () => press('Zur 3D-Welt')
    const enter = id => target(page, id).press('Enter')
    const offer = button(page, 'Club 08 bauen \u00b7 15.000 Chips')
    await enter('plot-08')
    assert.equal(await offer.isDisabled(), true)
    await page.keyboard.press('Escape')

    await enter('entrance')
    await openGame(page, 'coin')
    await press('Ein Ger\u00e4t')
    await press('Kopf')
    await press('Ich bin Spieler 2')
    await press('M\u00fcnze werfen')
    await button(page, 'Revanche').waitFor()
    const duel = await saved(page)
    assert.deepEqual(wallets(duel), [1000000, 1010000, 990000])
    assert.deepEqual(history(duel), [['coin', 100, 10000]])
    assert.equal(club(duel), undefined)
    await back()

    await openGame(page, 'slots')
    await page.evaluate(() => { window.qaRandom = 'slots' })
    const win = ['slots', 100, 240000]
    for (let n = 1; n <= 4; n++) {
      await press('Drehen')
      await page.clock.runFor(4000)
      const played = await saved(page)
      assert.deepEqual(wallets(played), [1000000 + n * 240000, 1010000, 990000])
      assert.deepEqual(history(played), [...Array(n).fill(win), ...history(duel)])
    }
    await back()
    await enter('exit')
    await enter('plot-08')
    assert.equal(await offer.isEnabled(), true)
    await offer.press('Enter')
    const built = await saved(page)
    assert.deepEqual(wallets(built), [460000, 1010000, 990000])
    assert.equal(built.plots.find(plot => plot.id === 'plot-08').venueId, 'club-08')
    assert.deepEqual(club(built).slots.slice(0, 2), ['slots', null])

    await enter('plot-08')
    await enter('pad-2')
    await page.locator('[data-world-machine="dice"]').press('Enter')
    await press('Dice bauen \u00b7 3.300 Chips')
    const expanded = await saved(page)
    assert.deepEqual(wallets(expanded), [130000, 1010000, 990000])
    assert.deepEqual(club(expanded).slots.slice(0, 2), ['slots', 'dice'])
    await openGame(page, 'pad-2')
    const beforeShift = await saved(page)
    await page.evaluate(() => {
      window.qaRandom = 'high'
      window.qaShift()
      window.qaShift()
    })
    const shifted = await saved(page)
    assert.deepEqual(wallets(shifted), wallets(expanded))
    assert.equal(shifted.revision, beforeShift.revision + 2)
    assert.deepEqual([club(shifted).guests, club(shifted).vault, club(shifted).lastNet], [2, 25000, 15000])
    await press('W\u00fcrfeln')
    await page.clock.runFor(2000)
    await back()
    await enter('office')
    const beforeCollect = await saved(page)
    await press('Chips abholen')
    const collected = await saved(page)
    assert.equal(collected.revision, beforeCollect.revision + 1)
    assert.deepEqual(wallets(collected), [145000, 1010000, 990000])
    assert.deepEqual(history(collected), [['dice', 100, -10000], ...Array(4).fill(win), ...history(duel)])
    assert.deepEqual([club(collected).guests, club(collected).vault, club(collected).lastNet], [2, 0, 15000])
    assert.deepEqual(collected.collectReceipts.map(({ venueId, amount }) => [venueId, amount]), [['club-08', 25000]])
    assert.deepEqual(club(collected).slots.slice(0, 2), ['slots', 'dice'])
    const raw = await page.evaluate(() => localStorage.getItem('lucky8.v2'))
    await context.close()
    context = await chromium.launchPersistentContext(profile, options)
    await monitor(context)
    await context.addInitScript(initWorld)
    const reopened = context.pages()[0]
    watch(reopened)
    await reopened.goto(url)
    assert.equal(await reopened.evaluate(() => navigator.onLine), false)
    await target(reopened, 'plot-08').press('Enter')
    assert.equal(await target(reopened, 'pad-2').textContent(), 'Dice spielen')
    await target(reopened, 'office').press('Enter')
    assert.equal(await reopened.locator('.world-office-stats dd').nth(3).textContent(), '0 Chips')
    assert.equal(await reopened.evaluate(() => localStorage.getItem('lucky8.v2')), raw)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await context.close()
  }
})

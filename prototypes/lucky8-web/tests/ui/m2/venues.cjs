'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const { cases } = require('../../contracts/m0-v2-world.json')

const web = path.resolve(__dirname, '../../..')
const offlineFile = pathToFileURL(path.join(web, 'dist/Lucky8-3D.html')).href
const a = 'club-08'
const b = 'venue-example-2'
const initial = {
  schemaVersion: 2, ...cases.find(({ name }) => name === 'two-venues').world,
  duelBalance: 1040000, guestBalance: 960000, bet: 100, favorites: [], history: [],
  count: 0, wins: 0, best: 0, sound: false,
}

async function check(browser) {
  const context = await browser.newContext({ offline: true })
  const remote = []
  context.on('request', (request) => { if (/^https?:/.test(request.url())) remote.push(request.url()) })
  await context.routeWebSocket(/^wss?:/, (socket) => { remote.push(socket.url()); return socket.close() })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript((fixture) => {
      if (!localStorage.getItem('lucky8.v2')) localStorage.setItem('lucky8.v2', JSON.stringify(fixture))
      // Suppress unrelated visitor shifts while checking exact balances.
      Object.defineProperty(document, 'hidden', { value: true })
    }, initial)
    await page.goto(offlineFile)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    await page.addScriptTag({ path: path.join(web, 'views/venues.js') })
    await page.evaluate((secondVenueId) => {
      const root = document.createElement('div')
      root.id = 'qa-venues'
      document.body.prepend(root)
      const qa = { reads: 0, commands: [] }
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2' && qa.fail) throw new DOMException('QA failure', 'QuotaExceededError')
        return setItem.call(this, key, value)
      }
      qa.view = window.Lucky8Views.venues.mount(root, {
        readWorld() {
          qa.reads++
          const world = window.Lucky8Save.readWorld(worldSave)
          if (qa.invalid) world.venues.find(({ id }) => id === secondVenueId).vault = qa.invalid.value
          return world
        },
        dispatch(command) {
          qa.commands.push(command)
          return dispatch(command)
        },
        format(amount) {
          if (!Number.isSafeInteger(amount)) throw new Error('View formatted an invalid vault value')
          return String(amount / 100)
        },
      })
      window.qa = qa
    }, b)

    const panel = page.locator('#qa-venues')
    const select = panel.getByLabel('Betrieb')
    const collect = panel.getByRole('button', { name: 'Chips abholen' })
    const status = panel.getByRole('status')
    const disk = () => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
    const reads = () => page.evaluate(() => window.qa.reads)
    const shown = (text) => panel.getByText(text, { exact: true }).count()
    await select.selectOption(a)
    assert.equal(await shown('Tresor: -120 Spielchips'), 1)
    assert.equal(await collect.isDisabled(), true)
    await select.selectOption(b)
    assert.equal(await shown('Tresor: 190 Spielchips'), 1)

    for (const invalid of [{}, { value: '19000' }, { value: 0.5 }, { value: 2 ** 53 }]) {
      await page.evaluate((invalid) => {
        window.qa.invalid = invalid
        window.qa.view.refresh()
      }, invalid)
      assert.equal(await shown('Tresorstand nicht verfügbar.'), 1)
      assert.equal(await collect.isDisabled(), true)
      await collect.evaluate((button) => { button.disabled = false; button.click() })
    }
    assert.deepEqual(await page.evaluate(() => window.qa.commands), [])
    await page.evaluate(() => {
      window.qa.invalid = null
      window.qa.view.refresh()
      if (!save({ ...state })) throw new Error('QA could not advance the host revision')
    })
    const current = await disk()
    const beforeStale = await reads()
    await collect.click()
    assert.match(await status.textContent(), /aktualisiert/)
    assert(await reads() > beforeStale)
    assert.deepEqual(await disk(), current)

    await page.evaluate(() => { window.qa.fail = true })
    await collect.click()
    assert.match(await status.textContent(), /nicht gespeichert/)
    assert.deepEqual(await disk(), current)
    await page.evaluate(() => { window.qa.fail = false })
    const beforeSuccess = await reads()
    await collect.click()
    assert.match(await status.textContent(), /190 Spielchips abgeholt/)
    assert.equal(await shown('Tresor: 0 Spielchips'), 1)
    assert.equal(await collect.isDisabled(), true)
    assert(await reads() > beforeSuccess)
    const commands = await page.evaluate(() => window.qa.commands)
    assert.deepEqual(commands.map(({ type, payload, expectedRevision }) => ({ type, payload, expectedRevision })),
      [initial.revision, current.revision, current.revision].map((expectedRevision) =>
        ({ type: 'collect', payload: { venueId: b }, expectedRevision })))
    assert(commands.every(({ commandId }) => commandId))

    const result = await disk()
    assert.equal(result.balance, initial.balance + 19000)
    assert.equal(result.duelBalance, initial.duelBalance)
    assert.equal(result.guestBalance, initial.guestBalance)
    assert.deepEqual(result.venues.find(({ id }) => id === a), initial.venues.find(({ id }) => id === a))
    await select.selectOption(a)
    assert.equal(await shown('Tresor: -120 Spielchips'), 1)
    await page.evaluate(() => window.qa.view.dispose())
    assert.equal(await panel.getByRole('heading').count(), 0)
    await page.reload()
    assert.deepEqual(await disk(), result)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await context.close()
  }
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    await check(browser)
    console.log(`Chrome ${browser.version()} offline: M2 venue vault view passed.`)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

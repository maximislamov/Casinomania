'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const owner = require('../../contracts/m0-v1.json').find(({ name }) => name === 'owner').legacy

const url = pathToFileURL(path.resolve(__dirname, '../../../dist/Lucky8-3D.html')).href
const area = (page, name) => page.locator(`[data-area="${name}"]`)
const action = (page, caption) => page.getByRole('button', { name: caption, exact: true })
const avatar = (page) => page.evaluate(() => window.testAvatar)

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

async function open(browser, { text = false } = {}) {
  const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } })
  await context.addInitScript(({ save, text }) => {
    localStorage.setItem('lucky8.v1', JSON.stringify(save))
    Object.defineProperty(document, 'hidden', { value: true })
    if (text) {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind.includes('webgl') ? null : getContext.call(this, kind, ...args)
      }
    }
  }, { save: owner, text })
  const page = await context.newPage()
  await page.goto(url)
  assert.equal(await page.evaluate(() => navigator.onLine), false)
  assert.equal(await area(page, 'street').getAttribute('data-renderer'), text ? 'text' : 'webgl')
  return page
}

async function expectOwner(page, id) {
  assert.equal(await area(page, 'owner').getAttribute('data-venue-id'), id)
}

async function expectDoor(page) {
  assert.equal(await area(page, 'street').getAttribute('data-venue-id'), null)
  assert.deepEqual(await avatar(page), [0, 13.5])
}

async function enterLucky7(page) {
  await walk(page, ['a', 'w'], 'Lucky 7 spielen')
  const position = await avatar(page)
  await page.keyboard.press('e')
  await page.locator('.spin-slot-button').waitFor()
  return position
}

async function changePlot(page, venueId, refresh) {
  await page.evaluate(({ venueId, refresh }) => {
    // Change the host snapshot without changing the saved fixture.
    worldSave.plots = worldSave.plots.map((plot) => plot.id === 'plot-08' ? { ...plot, venueId } : plot)
    if (refresh) worldView.refresh()
  }, { venueId, refresh })
}

async function addressChanges(browser) {
  const page = await open(browser)
  await page.evaluate(() => {
    const update = THREE.Scene.prototype.updateMatrixWorld
    THREE.Scene.prototype.updateMatrixWorld = function (...args) {
      const avatar = this.children.find((child) => child.isGroup)
      if (avatar) window.testAvatar = [avatar.position.x, avatar.position.z]
      return update.apply(this, args)
    }
  })

  await walk(page, ['s'], 'Privatcasino betreten')
  await page.keyboard.press('e')
  await expectOwner(page, 'club-08')
  const atTable = await enterLucky7(page)
  await page.locator('nav [data-page="world"]').click()
  await expectOwner(page, 'club-08')
  assert.deepEqual(await avatar(page), atTable)
  await walk(page, ['ArrowRight', 'ArrowDown'], 'Zur Straße')
  await page.keyboard.press('e')
  await expectDoor(page)

  await page.keyboard.press('e')
  await expectOwner(page, 'club-08')
  await changePlot(page, 'venue-example-2', true)
  await expectDoor(page)
  assert.equal(await page.locator('[data-world-interact]').getAttribute('aria-disabled'), 'true')
  assert.equal(await page.locator('.world-prompt strong').textContent(), 'Grundstück belegt')
  await page.keyboard.press('e')
  await expectDoor(page)
  assert.equal(await page.locator('.world-panel[open]').count(), 0)
  await changePlot(page, 'club-08', true)
  await page.keyboard.press('e')
  await expectOwner(page, 'club-08')
  await enterLucky7(page)
  await changePlot(page, null, false)
  await page.locator('nav [data-page="world"]').click()
  await expectDoor(page)
  await page.context().close()
}

async function oldHost(browser) {
  const page = await open(browser, { text: true })
  await action(page, 'Privatcasino betreten').click()
  await expectOwner(page, 'club-08')
  await changePlot(page, 'venue-example-2', true)
  assert.equal(await area(page, 'street').getAttribute('data-venue-id'), null)
  assert.equal(await page.locator('.world-fallback').getByText('Grundstück belegt', { exact: true }).count(), 1)
  assert.equal(await page.locator('[data-world-target="plot-08"]').count(), 0)
  await changePlot(page, 'club-08', true)
  await page.evaluate(() => {
    const mount = window.Lucky8World.mount
    window.Lucky8World.mount = (root, { readWorld, dispatch, ...legacy }) => mount(root, legacy)
    navigate('world')
  })
  await action(page, 'Privatcasino betreten').click()
  await expectOwner(page, 'club-08')
  await action(page, 'Lucky 7 spielen').click()
  await page.locator('nav [data-page="world"]').click()
  await expectOwner(page, 'club-08')
  await action(page, 'Zur Straße').click()
  assert.equal(await area(page, 'street').getAttribute('data-venue-id'), null)
  await page.context().close()
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    await addressChanges(browser)
    await oldHost(browser)
    console.log(`Chrome ${browser.version()} offline: venue identity, exact return point, reassignment, exit and legacy host passed.`)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

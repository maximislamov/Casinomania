'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const [fixturePath, migratedBuild] = process.argv.slice(2)
assert(fixturePath, 'Provide a path to the M0 v1 contract examples')
const fixtures = JSON.parse(fs.readFileSync(fixturePath, 'utf8').replace(/^\uFEFF/, ''))
assert.deepEqual(fixtures.map(({ name }) => name).sort(), ['guest', 'owner'])
const offlineFile = migratedBuild ? path.resolve(migratedBuild) : path.resolve(__dirname, '../../../dist/Lucky8-3D.html')
assert(fs.existsSync(offlineFile), 'Build the offline HTML with build.py first')
const url = pathToFileURL(offlineFile).href
const viewport = { width: 1440, height: 900 }

const area = (page, name) => page.locator(`[data-area="${name}"][data-renderer="webgl"]`)
const action = (page, caption) => page.getByRole('button', { name: caption, exact: true })

async function observeFrames(page) {
  await page.evaluate(() => {
    // Sample the rendered frame without changing the shipped game or its state.
    const sceneUpdate = window.THREE.Scene.prototype.updateMatrixWorld
    window.THREE.Scene.prototype.updateMatrixWorld = function (...args) {
      const avatar = this.children.find((child) => child.isGroup)
      if (avatar) window.baselineAvatar = { x: avatar.position.x, z: avatar.position.z }
      return sceneUpdate.apply(this, args)
    }
    const cameraUpdate = window.THREE.PerspectiveCamera.prototype.updateMatrixWorld
    window.THREE.PerspectiveCamera.prototype.updateMatrixWorld = function (...args) {
      window.baselineCamera = { x: this.position.x, y: this.position.y, z: this.position.z }
      return cameraUpdate.apply(this, args)
    }
  })
  await page.waitForFunction(() => window.baselineAvatar && window.baselineCamera)
}

const avatar = (page) => page.evaluate(() => window.baselineAvatar)

async function walkUntil(page, key, predicate, argument) {
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(predicate, argument, { timeout: 10000 })
  } finally {
    await page.keyboard.up(key)
  }
}

const hasAction = (text) => {
  const button = document.querySelector('[data-world-interact]')
  return button?.querySelector('span')?.textContent === text && button.getAttribute('aria-disabled') === 'false'
}

async function casinoRoundTrip(page) {
  await area(page, 'street').waitFor()
  await page.locator('.world-stage').focus()
  await observeFrames(page)
  const start = await avatar(page)
  await walkUntil(page, 'w', hasAction, 'Lucky8 betreten')
  assert((await avatar(page)).z < start.z - 4, 'W must move the avatar toward the door')
  await page.waitForFunction(() => {
    const { baselineCamera: camera, baselineAvatar: avatar } = window
    return camera.y > 0 && camera.z - avatar.z > 7 && camera.z < 11
  })
  await page.keyboard.press('e')
  await area(page, 'casino').waitFor()
  await walkUntil(page, 'ArrowUp', hasAction, 'Lucky 7 spielen')
  await page.waitForFunction(() => Math.abs(window.baselineAvatar.z - 4) <= 2.12)
  const before = await avatar(page)
  await page.keyboard.press('e')
  await page.locator('#board').waitFor()
  assert.match(await page.locator('#main').innerText(), /Lucky 7/)
  await page.locator('nav [data-page="world"]').click()
  await area(page, 'casino').waitFor()
  await action(page, 'Lucky 7 spielen').waitFor()
  const after = await avatar(page)
  assert.deepEqual(after, before, 'Return must restore the exact rendered X/Z position')
  await walkUntil(page, 'ArrowDown', hasAction, 'Zur Straße')
  await page.keyboard.press('e')
  await area(page, 'street').waitFor()
  await action(page, 'Lucky8 betreten').waitFor()
  return { before, after }
}

async function privateDoor(page) {
  await page.locator('.world-stage').focus()
  await walkUntil(page, 'd', () => window.baselineAvatar.x >= 6.8)
  await walkUntil(page, 'w', hasAction, 'Privatcasino betreten')
  await page.keyboard.press('e')
  await area(page, 'owner').waitFor()
  assert.match(await page.locator('.world-progress-copy').innerText(), /Direktor/)
}

const migratedSave = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
const readWorld = (page, save) => page.evaluate((state) => window.Lucky8Save.readWorld(state), save)

async function runCase(browser, { name, legacy, world }) {
  const context = await browser.newContext({ offline: true, viewport })
  const remoteRequests = new Set()
  context.on('request', (request) => {
    if (/^https?:/.test(request.url())) remoteRequests.add(request.url())
  })
  // Capture attempts even when the offline context cannot send a handshake.
  await context.routeWebSocket(/^wss?:/, (socket) => {
    remoteRequests.add(socket.url())
    return socket.close()
  })
  const errors = []
  async function open(seed) {
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('websocket', (socket) => remoteRequests.add(socket.url()))
    if (seed) {
      await page.addInitScript((save) => {
        localStorage.setItem('lucky8.v1', JSON.stringify(save))
      }, seed)
    }
    await page.goto(url)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    const balance = (legacy?.balance ?? 1000000) / 100
    const shown = await page.locator('#balance').innerText()
    assert.equal(Number(shown.replace(/\D/g, '')), balance)
    await area(page, 'street').waitFor()
    return page
  }
  try {
    const page = await open(legacy)
    if (migratedBuild && legacy) {
      assert.deepEqual(await readWorld(page, await migratedSave(page)), world)
    }
    const positions = await casinoRoundTrip(page)
    await page.close()
    const reopened = await open()
    await observeFrames(reopened)
    assert.deepEqual(await avatar(reopened), { x: 0, z: 7 }, 'A new document starts at the street spawn')
    assert.equal(await reopened.locator('[data-world-interact]').getAttribute('aria-disabled'), 'true')
    if (legacy) {
      const save = await reopened.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v1')))
      assert.equal(save.balance, legacy.balance)
      assert.equal(save.duelBalance, legacy.duelBalance)
      assert.equal(save.guestBalance, legacy.guestBalance)
      assert.equal(save.tycoon.owned, legacy.tycoon.owned)
      if (legacy.tycoon.owned) {
        assert.deepEqual(save.tycoon.slots, legacy.tycoon.slots)
        assert.equal(save.tycoon.staff, legacy.tycoon.staff)
      }
      if (migratedBuild) {
        assert.deepEqual(save, legacy, 'The original v1 save remains an untouched backup')
        const persisted = await migratedSave(reopened)
        assert.equal(persisted.balance, legacy.balance)
        assert.equal(persisted.duelBalance, legacy.duelBalance)
        assert.equal(persisted.guestBalance, legacy.guestBalance)
        const restoredWorld = await readWorld(reopened, persisted)
        assert.deepEqual(restoredWorld.plots, world.plots)
        const venueDetails = ({ id, slots, staff }) => ({ id, slots, staff })
        assert.deepEqual(restoredWorld.venues.map(venueDetails), world.venues.map(venueDetails))
      }
    }
    if (legacy?.tycoon.owned) await privateDoor(reopened)
    assert.deepEqual([...remoteRequests], [])
    assert.deepEqual(errors, [])
    console.log(`${name}: ${JSON.stringify(positions)}; restart on street; no remote requests`)
  } finally {
    await context.close()
  }
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    console.log(`Chrome ${browser.version()}, viewport ${viewport.width}×${viewport.height}, offline file: ${offlineFile}`)
    await runCase(browser, { name: 'fresh' })
    for (const fixture of fixtures) await runCase(browser, fixture)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

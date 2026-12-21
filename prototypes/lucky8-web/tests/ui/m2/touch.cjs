'use strict'

const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const offlineFile = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(__dirname, '../../../dist/Lucky8-3D.html')
const area = (page, name) => page.locator(`[data-area="${name}"][data-renderer="webgl"]`)
const save = (page) => page.evaluate(() => ['lucky8.v1', 'lucky8.v2'].map((key) => localStorage.getItem(key)))
const avatarZ = (page) => page.evaluate(() => window.touchAvatarZ)

async function observeFrames(page) {
  await page.evaluate(() => {
    const update = window.THREE.Scene.prototype.updateMatrixWorld
    window.touchFrame = 0
    window.THREE.Scene.prototype.updateMatrixWorld = function (...args) {
      const avatar = this.children.find((child) => child.isGroup)
      if (avatar) {
        window.touchAvatarZ = avatar.position.z
        window.touchFrame++
      }
      return update.apply(this, args)
    }
  })
  await page.waitForFunction(() => Number.isFinite(window.touchAvatarZ))
}

async function startTouch(page, session) {
  const up = page.locator('[data-world-move="up"]')
  await up.scrollIntoViewIfNeeded()
  const { x, y, width, height } = await up.boundingBox()
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
  })
  assert.equal(await up.evaluate((button) => button.hasAttribute('data-pressed')), true)
}

async function stopTouch(page, session, type) {
  await session.send('Input.dispatchTouchEvent', { type, touchPoints: [] })
  await page.waitForFunction(() => !document.querySelector('[data-world-move="up"]').hasAttribute('data-pressed'))
  const { z, frame } = await page.evaluate(() => ({ z: window.touchAvatarZ, frame: window.touchFrame }))
  await page.waitForFunction((frame) => window.touchFrame >= frame + 8, frame)
  assert.equal(await avatarZ(page), z, `${type} must stop the avatar`)
  return z
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const context = await browser.newContext({
      offline: true, viewport: { width: 320, height: 600 }, isMobile: true, hasTouch: true,
    })
    const remote = new Set()
    const errors = []
    context.on('request', (request) => {
      if (/^https?:/i.test(request.url())) remote.add(request.url())
    })
    await context.routeWebSocket(/^wss?:/i, (socket) => {
      remote.add(socket.url())
      return socket.close()
    })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(pathToFileURL(offlineFile).href)
    assert.deepEqual(await page.evaluate(() => [innerWidth, navigator.onLine, matchMedia('(pointer: coarse)').matches]),
      [320, false, true])
    await area(page, 'street').waitFor()
    const before = await save(page)
    const layout = await page.locator('.world-command').evaluate((bar) => ({
      stacked: bar.querySelector('.world-prompt').getBoundingClientRect().top >=
        bar.querySelector('.world-controls').getBoundingClientRect().bottom - 1,
      width: bar.clientWidth,
      scroll: bar.scrollWidth,
      buttons: Array.from(bar.querySelectorAll('[data-world-move]'), (button) => {
        const { width, height } = button.getBoundingClientRect()
        return [width, height]
      }),
    }))
    assert.equal(layout.stacked, true, 'Interaction controls must stack at 320 CSS pixels')
    assert.ok(layout.scroll <= layout.width + 1, 'The command bar must not overflow horizontally')
    assert.equal(layout.buttons.length, 4)
    assert.ok(layout.buttons.every(([width, height]) => width >= 44 && height >= 44), 'All directions must be touch-sized')

    await observeFrames(page)
    const session = await context.newCDPSession(page)
    const start = await avatarZ(page)
    await startTouch(page, session)
    await page.waitForFunction((start) => window.touchAvatarZ < start - 0.6, start)
    const cancelled = await stopTouch(page, session, 'touchCancel')
    await startTouch(page, session)
    const interact = page.locator('[data-world-interact]')
    await page.waitForFunction(() => {
      const button = document.querySelector('[data-world-interact]')
      return button?.querySelector('span')?.textContent === 'Lucky8 betreten' && button.getAttribute('aria-disabled') === 'false'
    })
    assert.ok(await stopTouch(page, session, 'touchEnd') < cancelled - 0.5, 'Movement must resume after cancellation')
    await interact.tap()
    await area(page, 'casino').waitFor()
    assert.deepEqual(await save(page), before)
    assert.deepEqual([...remote], [])
    assert.deepEqual(errors, [])
    console.log('Narrow offline 3D touch controls passed (320 CSS pixels)')
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

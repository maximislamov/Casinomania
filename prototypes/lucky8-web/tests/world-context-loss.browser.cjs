'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const saved = page => page.evaluate(() => localStorage.getItem('lucky8.v2'))
const focused = locator => locator.evaluate(node => document.activeElement === node)
const area = (page, name, renderer) => page.locator(`[data-area="${name}"][data-renderer="${renderer}"]`)

async function walk(page, key, caption) {
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(text => {
      const button = document.querySelector('[data-world-interact]')
      return button?.querySelector('span').textContent === text && button.getAttribute('aria-disabled') === 'false'
    }, caption)
  } finally {
    await page.keyboard.up(key)
  }
}

test('offline city dialogs restore the same target after live WebGL context loss', async t => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    for (const [name, owned] of [['building offer', false], ['office staff offer', true]]) {
      await t.test(name, async () => {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
        const remote = []
        context.on('request', request => {
          if (/^https?:/.test(request.url())) remote.push(request.url())
        })
        await context.routeWebSocket(/^wss?:/, socket => {
          remote.push(socket.url())
          return socket.close()
        })
        try {
          const page = await context.newPage()
          const errors = []
          page.on('pageerror', error => errors.push(error.message))
          await page.addInitScript(owned => {
            localStorage.setItem('lucky8.v1', JSON.stringify({ balance: 1510000, tycoon: { owned } }))
            // Freeze only the shift clock so the raw save can be compared while walking in 3D.
            const schedule = window.setInterval
            window.setInterval = (fn, delay, ...args) => delay === 3500 ? 0 : schedule(fn, delay, ...args)
          }, owned)
          await page.goto(url)
          await area(page, 'street', 'webgl').waitFor()
          const before = await saved(page)
          assert.ok(before)
          const dialog = page.getByRole('dialog')
          const interact = page.locator('[data-world-interact]')
          const close = dialog.locator('.world-close')
          const location = owned ? 'owner' : 'street'
          const key = owned ? 'office' : 'plot-08'
          await walk(page, 's', owned ? 'Privatcasino betreten' : 'Bauangebot ansehen')
          if (owned) {
            await page.keyboard.press('e')
            await area(page, 'owner', 'webgl').waitFor()
            await walk(page, 'w', 'Büro öffnen')
          }
          await page.keyboard.press('e')
          await dialog.waitFor()
          if (owned) {
            await dialog.getByRole('button', { name: 'Mitarbeiter einstellen', exact: true }).press('Enter')
            await dialog.getByRole('heading', { name: 'Mitarbeiter einstellen', exact: true }).waitFor()
          } else {
            await close.press('Enter')
            assert.equal(await focused(interact), true, 'Normal WebGL closure restores interaction focus')
            await page.keyboard.press('e')
            await dialog.waitFor()
          }
          const dialogFocus = await page.evaluate(() => document.activeElement.textContent)
          await area(page, location, 'webgl').locator('.world-stage canvas').evaluate(canvas => {
            const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
            const extension = gl?.getExtension('WEBGL_lose_context')
            if (!extension) throw new Error('Missing WEBGL_lose_context')
            canvas.addEventListener('webglcontextlost', event => { window.qaTrustedLoss = event.isTrusted }, { once: true })
            extension.loseContext()
          })
          await page.waitForFunction(() => window.qaTrustedLoss === true)
          const fallback = area(page, location, 'text')
          await fallback.waitFor()
          assert.equal(await dialog.isVisible(), true, 'Context loss must not dismiss the dialog')
          assert.equal(await page.evaluate(() => document.activeElement.textContent), dialogFocus)
          assert.equal(await saved(page), before)
          await page.keyboard.press('Escape')
          await dialog.waitFor({ state: 'hidden' })
          const target = fallback.locator(`button[data-world-target="${key}"]`)
          assert.equal(await focused(target), true, 'Closing should focus the same target in text mode')
          await page.keyboard.press('Enter')
          await dialog.waitFor()
          assert.equal(await saved(page), before)
          assert.deepEqual(errors, [])
          assert.deepEqual(remote, [])
        } finally {
          await context.close()
        }
      })
    }
  } finally {
    await browser.close()
  }
})

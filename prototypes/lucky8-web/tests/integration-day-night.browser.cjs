'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')
const { inflateSync } = require('node:zlib')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const url = pathToFileURL(path.resolve(process.env.LUCKY8_OFFLINE_FILE || path.join(__dirname, '../dist/Lucky8-3D.html'))).href
const area = (page, name, renderer) => page.locator(`[data-area="${name}"][data-renderer="${renderer}"]`)
const raw = (page) => page.evaluate(() => localStorage.getItem('lucky8.v2'))
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lucky8.v2')))
const reseedNight = (page) => page.evaluate(() => {
  const save = JSON.parse(localStorage.getItem('lucky8.v2'))
    || window.Lucky8Save.migrateV1({ balance: 1000000 }, () => true)
  save.clock = { day: 1, phase: 'day', elapsedMs: 900000, canSleep: false }
  save.revision += 1
  localStorage.setItem('lucky8.v2', JSON.stringify(save))
  window.dispatchEvent(new StorageEvent('storage', { key: 'lucky8.v2' }))
})

function pngPixels(buffer) {
  let offset = 8
  let width = 0
  let height = 0
  let channels = 0
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('latin1', offset + 4, offset + 8)
    if (type === 'IHDR') {
      width = buffer.readUInt32BE(offset + 8)
      height = buffer.readUInt32BE(offset + 12)
      channels = buffer[offset + 17] === 6 ? 4 : 3
    } else if (type === 'IDAT') idat.push(buffer.subarray(offset + 8, offset + 8 + length))
    offset += 12 + length
  }
  const rawData = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = rawData[y * (stride + 1)]
    const row = rawData.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const prev = y ? pixels.subarray((y - 1) * stride, y * stride) : null
    const out = pixels.subarray(y * stride, (y + 1) * stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[x - channels] : 0
      const b = prev ? prev[x] : 0
      const c = prev && x >= channels ? prev[x - channels] : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      const back = filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1
        : filter === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0
      out[x] = (row[x] + back) & 255
    }
  }
  return { width, height, channels, pixels }
}

function skyGap({ pixels, width, height, channels }) {
  const lumas = []
  for (let y = 0; y < height * 0.08; y++) {
    for (let x = Math.floor(width * 0.25); x < width * 0.75; x++) {
      const i = (y * width + x) * channels
      lumas.push(pixels[i] + pixels[i + 1] + pixels[i + 2])
    }
  }
  lumas.sort((a, b) => a - b)
  return lumas[lumas.length - 1] - lumas[Math.floor(lumas.length / 2)]
}

function stripMean({ pixels, width, height, channels }, y0, y1) {
  let sum = 0
  let n = 0
  for (let y = Math.floor(height * y0); y < height * y1; y++) {
    for (let x = Math.floor(width * 0.3); x < width * 0.7; x++) {
      const i = (y * width + x) * channels
      sum += pixels[i] + pixels[i + 1] + pixels[i + 2]
      n += 1
    }
  }
  return sum / n
}

const groundMean = (frame) => stripMean(frame, 0.62, 0.85)

async function canvasPixels(page) {
  const box = await page.locator('.world-canvas').boundingBox()
  return pngPixels(await page.screenshot({ clip: box }))
}

async function offlineContext(browser, errors, remote, blockWebGL) {
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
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

test('night toggling between 3D and text keeps clock, position, corners and writes nothing', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote, false)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await page.goto(url)
    const mode = page.locator('.world-view-mode')
    const clockLine = page.locator('.world-clock')
    const corner = page.locator('.world-fallback [data-world-target="corner-west"]')
    await area(page, 'street', 'webgl').waitFor()
    await reseedNight(page)
    await page.waitForFunction(() => document.querySelector('.world-clock')?.textContent.includes('Nacht'))
    await page.clock.runFor(100)
    const nightText = await clockLine.textContent()
    const night = await canvasPixels(page)
    const beforeToggle = await raw(page)
    assert.ok(skyGap(night) > 200, `night sky keeps moon or stars (gap ${skyGap(night)})`)

    await mode.click()
    await area(page, 'street', 'text').waitFor()
    assert.equal(await clockLine.textContent(), nightText, 'Text mode keeps the same clock text')
    assert.equal(await raw(page), beforeToggle, 'Toggling to text writes nothing')
    assert.equal(await corner.textContent(), 'Hier schlafen')

    await mode.click()
    await area(page, 'street', 'webgl').waitFor()
    await page.clock.runFor(100)
    assert.equal(await clockLine.textContent(), nightText, 'Back in 3D keeps the same clock text')
    assert.equal(await raw(page), beforeToggle, 'Toggling back to 3D writes nothing')
    const nightAgain = await canvasPixels(page)
    assert.ok(skyGap(nightAgain) > 200, `night sky is back after toggling (gap ${skyGap(nightAgain)})`)

    await mode.click()
    await area(page, 'street', 'text').waitFor()
    await corner.focus()
    await page.keyboard.down('Enter')
    try {
      await page.keyboard.down('Enter')
    } finally {
      await page.keyboard.up('Enter')
    }
    const day2 = await saved(page)
    assert.deepEqual([day2.clock.day, day2.clock.phase, day2.clock.elapsedMs], [2, 'day', 0])
    assert.equal(await page.locator('.world-feedback').textContent(), 'Guten Morgen! Tag 2 beginnt.')

    await mode.click()
    await area(page, 'street', 'webgl').waitFor()
    await page.clock.runFor(100)
    assert.equal(await clockLine.textContent(), 'Tag 2 · 06:00 Uhr')
    const morning = await canvasPixels(page)
    assert.ok(skyGap(morning) < 100, `the night sky is gone after waking (gap ${skyGap(morning)})`)
    assert.ok(groundMean(morning) > groundMean(night) * 1.2,
      `morning ground ${groundMean(morning)} vs night ${groundMean(night)}`)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

test('a live WebGL context loss at night shows the sleepable corner in text', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote, false)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await page.goto(url)
    await area(page, 'street', 'webgl').waitFor()
    await reseedNight(page)
    await page.waitForFunction(() => document.querySelector('.world-clock')?.textContent.includes('Nacht'))
    const night = await raw(page)
    await page.locator('.world-canvas').evaluate(canvas => {
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      const extension = gl?.getExtension('WEBGL_lose_context')
      if (!extension) throw new Error('Missing WEBGL_lose_context')
      extension.loseContext()
    })
    await area(page, 'street', 'text').waitFor()
    assert.equal(await page.locator('.world-clock').textContent(), 'Tag 1 · 22:00 Uhr · Nacht')
    const corner = page.locator('.world-fallback [data-world-target="corner-west"]')
    assert.equal(await corner.textContent(), 'Hier schlafen')
    assert.equal(await raw(page), night, 'Losing the context writes nothing')

    await corner.focus()
    await page.keyboard.down('Enter')
    try {
      await page.keyboard.down('Enter')
    } finally {
      await page.keyboard.up('Enter')
    }
    const day2 = await saved(page)
    assert.deepEqual(day2, { ...JSON.parse(night), revision: JSON.parse(night).revision + 1,
      clock: { day: 2, phase: 'day', elapsedMs: 0, canSleep: false } })
    assert.equal(await page.locator('.world-feedback').textContent(), 'Guten Morgen! Tag 2 beginnt.')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

test('a clock tick during a pending duel settlement keeps the result hidden and settles once', async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const errors = []
    const remote = []
    const context = await offlineContext(browser, errors, remote, true)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'lucky8.v2' && window.failV2Write) throw new DOMException('test quota', 'QuotaExceededError')
        return setItem.call(this, key, value)
      }
      const random = Crypto.prototype.getRandomValues
      Crypto.prototype.getRandomValues = function (array) {
        if (!(array instanceof Uint32Array) || array.length !== 1) return random.call(this, array)
        return array.fill(window.qaDuelSample ?? 0xffffffff)
      }
    })
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    await page.goto(url)
    const target = (key) => page.locator(`.world-fallback [data-world-target="${key}"]`)
    await area(page, 'street', 'text').waitFor()
    await target('entrance').click()
    await target('coin').click()
    const board = page.locator('#board')
    const action = (name) => board.getByRole('button', { name, exact: typeof name === 'string' })
    await action('Ein Gerät').click()
    await action('Kopf').click()
    await action('Ich bin Spieler 2').click()
    const debited = await raw(page)
    assert.deepEqual([JSON.parse(debited).balance, JSON.parse(debited).duelBalance, JSON.parse(debited).guestBalance],
      [1000000, 990000, 990000])

    await page.evaluate(() => { window.failV2Write = true })
    await action('Münze werfen').click()
    const retry = page.locator('#retry-settlement button')
    await retry.waitFor()
    assert.equal(await action('Revanche').count(), 0, 'A failed save must not offer a rematch')
    assert.equal(await board.getByRole('heading', { name: 'Abrechnung ausstehend' }).count(), 1)
    assert.equal(await raw(page), debited)

    await page.evaluate(() => { window.failV2Write = false })
    await page.clock.runFor(3500)
    const ticked = JSON.parse(await raw(page))
    assert.equal(ticked.revision, JSON.parse(debited).revision + 1, 'The clock tick still writes while a settlement is pending')
    assert.deepEqual(ticked.clock, { day: 1, phase: 'day', elapsedMs: 3500, canSleep: false })
    assert.equal(ticked.duelBalance, 990000, 'The tick does not touch the reserved stake')
    assert.equal(await action('Revanche').count(), 0, 'The result stays hidden after the tick')
    assert.equal(await board.getByRole('heading', { name: 'Abrechnung ausstehend' }).count(), 1)
    assert.equal(await retry.isVisible(), true)

    await retry.click()
    await action('Revanche').waitFor()
    assert.equal(await board.getByRole('heading', { name: 'Spieler 2 gewinnt!' }).count(), 1)
    const settled = await saved(page)
    assert.equal(settled.revision, ticked.revision + 1, 'The settlement commits exactly one revision')
    assert.deepEqual([settled.balance, settled.duelBalance, settled.guestBalance], [1000000, 990000, 1010000])
    assert.deepEqual(settled.clock, ticked.clock, 'The settlement keeps the clock progress')
    assert.equal(await retry.isVisible(), false)
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await browser.close()
  }
})

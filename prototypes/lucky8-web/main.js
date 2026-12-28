'use strict'

const $ = (selector) => document.querySelector(selector)
const sprite = $('#i-house') ? '' : 'icons.svg'
const icon = (name) => `<svg class="ico" aria-hidden="true"><use href="${sprite}#i-${name}"/></svg>`
// Reuse a short URL for each embedded image, especially in the 50-round history.
const imageUrls = new Map()
function art(id) {
  if (imageUrls.has(id)) return imageUrls.get(id)
  const data = window.luckyArt?.[id]
  if (!data) return `assets/${id}.webp`
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }))
  imageUrls.set(id, url)
  delete window.luckyArt[id]
  return url
}
const catalog = {
  slots: { name: 'Lucky 7', type: 'Klassiker' },
  roulette: { name: 'Roulette', type: 'Klassiker' },
  blackjack: { name: 'Blackjack', type: 'Karten' },
  crash: { name: 'Crash', type: 'Arcade' },
  plinko: { name: 'Plinko', type: 'Arcade' },
  mines: { name: 'Mines', type: 'Arcade' },
  dice: { name: 'Dice', type: 'Klassiker' },
  hilo: { name: 'Hi-Lo', type: 'Karten' },
  coin: { name: 'Coin Clash', type: 'Multiplayer', host: 'slots' },
  duel: { name: 'Dice Duel', type: 'Multiplayer', host: 'dice' },
  blitz: { name: '21 Blitz', type: 'Multiplayer', host: 'blackjack' },
  gold: { name: 'Gold Rush', type: 'Multiplayer', host: 'mines' },
}
const featured = [
  ['blackjack', 'Schlag den Dealer und knack die 21.', '#27105a', '#771ce6aa'],
  ['crash', 'Steig aus, bevor die Rakete abstürzt.', '#0a1341', '#313adfaa'],
  ['roulette', 'Rot oder Schwarz? Die Kugel entscheidet.', '#032b26', '#00956499'],
]
const filters = { Alle: 'grid-2x2', Multiplayer: 'users', Karten: 'spade', Klassiker: 'layers', Arcade: 'rocket' }
const digits = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
const compact = new Intl.NumberFormat('de-DE', { notation: 'compact', maximumFractionDigits: 1 })
const fmt = (n) => digits.format(n)
const main = $('#main')
const modal = $('#modal')
const tycoon = window.Lucky8Tycoon
const saveDomain = window.Lucky8Save
const property = window.Lucky8Property
const operations = window.Lucky8Operations
const shifts = window.Lucky8Shifts
const clock = window.Lucky8Clock
const bar = window.Lucky8Bar
const START_CHIPS = 1000000 // Existing wallet uses hundredths of a chip.
const isGame = (id) => Object.hasOwn(catalog, id)
const storage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
}
function randomSample() {
  const sample = new Uint32Array(1)
  crypto.getRandomValues(sample)
  return sample[0] / 4294967296
}
let state
let worldSave
let savedRevision
let saveBlocked
function loadState() {
  const { state: loaded, status } = saveDomain.loadOrMigrate(storage, isGame)
  worldSave = loaded ?? saveDomain.migrateV1({ balance: START_CHIPS }, isGame)
  state = saveDomain.toRuntime(worldSave)
  savedRevision = status === 'v2' || status === 'migrated' ? worldSave.revision : null
  saveBlocked = status === 'blocked' || status === 'unavailable'
  $('#save-warning').hidden = status === 'empty' || savedRevision !== null
}
loadState()
let page = 'world'
let category = 'Alle'
let slide = 0
let activeGame
let worldView
let toastTimer
let audio

document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))

function displayBalance() {
  const isDuel = !!activeGame?.multiplayer
  const chips = state[isDuel ? 'duelBalance' : 'balance'] / 100
  $('#balance').textContent = chips >= 1000000 ? compact.format(chips) : fmt(chips)
  const label = isDuel ? 'Duellchips' : 'Spielchips'
  $('#wallet').title = `${fmt(chips)} ${label}`
  $('#wallet').ariaLabel = `${fmt(chips)} ${label}`
  $('#wallet .plus').hidden = !isDuel && (state.tycoon.owned || state.balance >= 100)
}

function save(next = state, previous = worldSave) {
  const written = !saveBlocked && saveDomain.saveRuntime(storage, previous, savedRevision, next, isGame)
  $('#save-warning').hidden = !!written
  if (written) {
    state = next
    worldSave = written
    savedRevision = written.revision
  }
  displayBalance()
  return !!written
}

function sound(effect) {
  if (!state.sound) return
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume().catch(() => {})
    const tones = {
      tick: [530],
      flip: [320, 405],
      pop: [715],
      win: [523, 659, 784, 1046],
      lost: [392, 294],
    }
    const notes = tones[effect] || tones.tick
    notes.forEach((pitch, i) => {
      const start = audio.currentTime + i * 0.075
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.frequency.value = pitch
      osc.type = 'sine'
      gain.gain.setValueAtTime(0.055, start)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18)
      osc.connect(gain).connect(audio.destination)
      osc.start(start)
      osc.stop(start + 0.2)
    })
  } catch {}
}

function toast(message, tone = '') {
  const box = $('#toast')
  if (tone === 'won') $('#balance').classList.add('collect')
  box.textContent = message
  box.className = `visible ${tone}`
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (box.className = ''), 2600)
}

function dialog(title, html, action) {
  $('#modal-title').textContent = title
  $('#modal-body').innerHTML = html
  if (action)
    $('#confirm').onclick = () => {
      modal.close()
      action()
    }
  if (!modal.open) modal.showModal()
}

function wallet() {
  const isDuel = !!activeGame?.multiplayer
  const key = isDuel ? 'duelBalance' : 'balance'
  const canRestart = !state.tycoon.owned && state.balance < 100
  const label = isDuel ? 'Duellchips' : 'Spielchips'
  let detail = '<p>Spiele mit deinem Startkapital und spare f\u00fcr die Casino-Lizenz. Die Chips haben keinen Geldwert.</p>'
  if (isDuel) detail = '<p>Duellchips sind getrennt vom Guthaben f\u00fcr dein Casino und haben keinen Geldwert.</p>'
  else if (state.tycoon.owned) detail = '<p>Einnahmen kannst du im eigenen Casino am Empfang abholen.</p>'
  else if (canRestart) detail = '<p>Dein Einsatzbudget ist aufgebraucht. Du kannst wieder mit Startkapital beginnen.</p>'
  const total = `<p>Du hast <b>${fmt(state[key] / 100)} ${label}</b>.</p>`
  if (!isDuel && !canRestart) {
    dialog('Spielguthaben', total + detail)
    return
  }
  dialog(isDuel ? 'Duellchips' : 'Neuer Anlauf', total + detail +
    `<button class="primary" id="confirm">${icon('plus')}${isDuel ? '10.000 Duellchips holen' : 'Mit 10.000 Chips neu starten'}</button>`, () => {
      if (!isDuel && (state.balance >= 100 || state.tycoon.owned)) return
      const next = { ...state, [key]: isDuel ? state.duelBalance + START_CHIPS : START_CHIPS }
      if (!save(next)) return
      worldView?.refresh()
      sound('win')
      toast(isDuel ? '+10.000 Duellchips' : '10.000 Chips Startkapital', 'won')
    })
}

function syncSound() {
  const button = $('#sound')
  button.innerHTML = icon(state.sound ? 'volume-2' : 'volume-x')
  button.title = button.ariaLabel = state.sound ? 'Ton aus' : 'Ton an'
}

function heart(id) {
  return `<button data-heart="${id}" class="circle heart" aria-label="${catalog[id].name} als Favorit" aria-pressed="${state.favorites.includes(id)}">${icon('heart')}</button>`
}

function showSlide(index) {
  slide = (index + featured.length) % featured.length
  const [id, text, color, glow] = featured[slide]
  const hero = $('.hero')
  hero.style.setProperty('--hero', color)
  hero.style.setProperty('--glow', glow)
  hero.querySelector('.hero-art').outerHTML = `<img class="hero-art" alt="" src="${art('hero-' + id)}">`
  hero.querySelector('h1').textContent = catalog[id].name
  hero.querySelector('p').textContent = text
  hero.querySelector('.primary').dataset.page = id
  for (const dot of hero.querySelectorAll('[data-slide]')) {
    const current = Number(dot.dataset.slide) === slide
    dot.classList.toggle('selected', current)
    dot.setAttribute('aria-current', current)
  }
}

function empty(symbol, text) {
  return `<div class="empty">${icon(symbol)}<p>${text}</p><button class="primary" data-page="lobby">Zur Lobby</button></div>`
}

function renderGrid() {
  const saved = page === 'favorites'
  const ids = Object.keys(catalog).filter((id) =>
    saved ? state.favorites.includes(id) : category === 'Alle' || catalog[id].type === category,
  )
  const listing = $('#listing')
  if (!$('#listing-results')) {
    listing.innerHTML = `
      <div class="section-head">
        <h2>${icon(saved ? 'heart' : 'gamepad-2')}${saved ? 'Favoriten' : 'Casino-Spiele'}</h2>
        ${saved ? '' : `<div class="filters">${Object.entries(filters)
          .map(([type, symbol]) => `<button data-filter="${type}">${icon(symbol)}${type}</button>`)
          .join('')}</div>`}
      </div>
      <div id="listing-results"></div>`
  }
  for (const button of listing.querySelectorAll('[data-filter]')) {
    const current = button.dataset.filter === category
    button.classList.toggle('selected', current)
    button.setAttribute('aria-pressed', current)
  }
  $('#listing-results').innerHTML = `
    ${
      ids.length
        ? `<div class="catalog">${ids
            .map(
              (id) => `
      <article class="tile">
        <button class="cover" aria-label="${catalog[id].name} spielen" data-page="${id}">
          <img src="${art(id)}" alt="${catalog[id].name}">
          ${catalog[id].type === 'Multiplayer' ? '<span class="duo-badge">' + icon('users') + ' 1v1</span>' : ''}
          <span class="tile-play">${icon('play')}</span>
        </button>${heart(id)}
      </article>`,
            )
            .join('')}</div>`
        : empty('heart', 'Tippe auf das Herz an einem Spiel, um es hier zu speichern.')
    }`
}

function showLobby() {
  main.innerHTML = `
    <section class="hero" aria-label="Empfohlene Spiele">
      <img class="hero-art" alt="">
      <div class="hero-copy">
        <div class="eyebrow">${icon('flame')} Im Spotlight</div>
        <h1 aria-live="polite"></h1>
        <p></p>
        <button class="primary">${icon('play')}Jetzt spielen</button>
      </div>
      <div class="dots">${featured.map(([key], i) => `<button aria-label="${catalog[key].name} anzeigen" data-slide="${i}"></button>`).join('')}</div>
      <div class="arrows">
        <button class="circle" aria-label="Vorheriges Spiel" data-step="-1">${icon('chevron-left')}</button>
        <button class="circle" aria-label="Nächstes Spiel" data-step="1">${icon('chevron-right')}</button>
      </div>
    </section>
    <section id="listing"></section>`
  showSlide(slide)
  let start
  $('.hero').ontouchstart = (e) => (start = e.touches[0].clientX)
  $('.hero').ontouchend = (e) => {
    const distance = start - e.changedTouches[0].clientX
    if (Math.abs(distance) > 48) showSlide(slide + Math.sign(distance))
  }
  renderGrid()
}

function showHistory() {
  const content = state.history
    .filter((entry) => entry && typeof entry.id === 'string' && isGame(entry.id)
      && [entry.time, entry.stake, entry.net].every(Number.isFinite))
    .map(({ id, time, stake, net }) => {
      const date = new Date(time).toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
      const key = encodeURIComponent(JSON.stringify([id, time, stake, net]))
      return `<button class="row" data-page="${id}" data-history-key="${key}">
      <img src="${art(id)}" alt="">
      <span><b>${catalog[id].name}</b><small>${date}</small></span>
      <span>Einsatz <b>${fmt(stake)}</b></span>
      <strong class="${net > 0 ? 'won' : net < 0 ? 'lost' : ''}">${net > 0 ? '+' : ''}${fmt(net / 100)}</strong>
      ${icon('chevron-right')}</button>`
    })
    .join('')
  main.innerHTML = `<div class="section-head"><h2>${icon('history')}Verlauf</h2></div>
    ${content || empty('history', 'Deine letzten 50 Runden erscheinen hier.')}`
}

function refreshHistory(previous) {
  if (JSON.stringify(previous) === JSON.stringify(state.history)) return

  const focused = document.activeElement
  const previousRows = [...main.querySelectorAll('[data-history-key]')]
  const index = previousRows.indexOf(focused)
  const emptyActionFocused = focused === main.querySelector('.empty button')
  showHistory()
  if (index === -1 && !emptyActionFocused) return

  const rows = [...main.querySelectorAll('[data-history-key]')]
  if (emptyActionFocused) {
    rows[0]?.focus()
    return
  }
  const key = focused.dataset.historyKey
  // Count identical entries from the end so prepended rounds do not change their rank.
  const rank = previousRows.slice(index).filter(row => row.dataset.historyKey === key).length
  const matches = rows.filter(row => row.dataset.historyKey === key)
  const next = matches.at(-rank) || matches[0] || rows[Math.min(index, rows.length - 1)] || main.querySelector('.empty button')
  next?.focus()
}

function showGame(id) {
  const game = window.games[id]
  main.innerHTML = `
    <div class="table-heading">
      <button class="circle" data-page="world" aria-label="Zur 3D-Welt">${icon('arrow-left')}</button>
      <h1>${catalog[id].name}</h1>
      <div class="actions">${heart(id)}<button class="secondary" id="rules">${icon('circle-help')}Regeln</button></div>
    </div>
    <div class="table">
      <aside class="stake">
        <img class="host" alt="" src="${art('host-' + (catalog[id].host || id))}">
        <label for="bet">Einsatz</label>
        ${catalog[id].type === 'Multiplayer' ? '<small>Duellchips zählen nicht für den Casino-Aufbau.</small>' : ''}
        <div class="adjust">
          <button class="circle" data-factor=".5" aria-label="Einsatz halbieren">${icon('minus')}</button>
          <input id="bet" type="text" inputmode="numeric" maxlength="5" value="${state.bet}" autocomplete="off">
          <button class="circle" data-factor="2" aria-label="Einsatz verdoppeln">${icon('plus')}</button>
        </div>
        <div class="quick">${[10, 50, 100, 500].map((value) => `<button data-value="${value}">${value}</button>`).join('')}</div>
        <div class="result" role="status" tabindex="-1">Bereit zum Spielen</div>
        <div id="retry-settlement" hidden><button type="button" class="secondary">Abrechnung erneut speichern</button></div>
      </aside>
      <section id="board" aria-label="${catalog[id].name}"></section>
    </div>`
  const input = $('#bet')
  const stake = $('.stake')
  const result = $('.result')
  const retry = $('#retry-settlement')
  const retryButton = retry.querySelector('button')
  const board = $('#board')
  const animated = ['slots', 'dice', 'plinko', 'roulette'].includes(id)
  if (animated) {
    board.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.repeat && event.target instanceof HTMLButtonElement) event.preventDefault()
    })
  }
  const session = { id, wager: 0, multiplayer: catalog[id].type === 'Multiplayer' }
  activeGame = session
  const walletKey = session.multiplayer ? 'duelBalance' : 'balance'
  function setBet(value) {
    if (session.wager || session.fixedBet) return
    const bet = Math.min(10000, Math.max(1, Math.round(Number(value)) || 1))
    const changed = bet !== worldSave.bet
    state.bet = bet
    input.value = bet
    stake
      .querySelectorAll('[data-value]')
      .forEach((b) => b.classList.toggle('chosen', Number(b.dataset.value) === bet))
    if (changed) save()
  }
  function lock(playing) {
    stake.querySelectorAll('[data-value],[data-factor],input').forEach((el) => (el.disabled = playing || !!session.fixedBet))
    stake.classList.toggle('playing', playing)
    if (playing) window.addEventListener('beforeunload', confirmLeave)
    else window.removeEventListener('beforeunload', confirmLeave)
  }
  function confirmLeave(event) {
    event.preventDefault()
    event.returnValue = true
  }

  function settle() {
    if (session !== activeGame || !session.settlement) return
    const { payout, message, history, onSaved } = session.settlement
    const soloRound = !session.multiplayer && !session.leaveTo
    const wager = session.wager
    const next = { ...state, [walletKey]: state[walletKey] + payout }
    if (session.localDuel) next.guestBalance += 2 * wager * 100 - payout
    if (history) {
      next.count++
      if (history.net > 0) next.wins++
      next.best = Math.max(state.best, history.net)
      next.history = [history, ...state.history].slice(0, 50)
    }
    if (!save(next)) {
      result.className = 'result'
      result.removeAttribute('title')
      result.textContent = 'Abrechnung nicht gespeichert. Bitte erneut versuchen.'
      retry.hidden = false
      const focused = document.activeElement
      if ((session.localDuel && board.contains(focused)) ||
          (soloRound && !modal.open && (focused === document.body || board.contains(focused)))) {
        retryButton.focus()
      }
      return
    }

    session.settlement = null
    session.wager = 0
    const retryHadFocus = (session.localDuel || soloRound) && document.activeElement === retryButton
    retry.hidden = true
    lock(false)
    // Reclaim focus only when disabling the round button displaced it to the page.
    if (!retryHadFocus && session.roundButton?.isConnected && document.activeElement === document.body) {
      session.roundButton.focus({ preventScroll: true })
    }
    session.roundButton = null
    if (!history) {
      result.textContent = message
      if (retryHadFocus) result.focus()
      return
    }
    const tone = history.net > 0 ? 'won' : history.net < 0 ? 'lost' : ''
    const amount = `${history.net > 0 ? '+' : ''}${fmt(history.net / 100)} Chips`
    result.className = 'result ' + tone
    result.textContent = `${message} · ${amount}`
    result.title = result.textContent
    sound(history.net > 0 ? 'win' : history.net < 0 ? 'lost' : 'pop')
    toast(amount, tone)
    if (retryHadFocus) result.focus()
    onSaved?.()
  }

  retryButton.onclick = () => {
    settle()
    completeLeave(session)
  }
  retryButton.onkeydown = (event) => {
    if ((!session.multiplayer || session.localDuel || session.leaveTo) && event.key === 'Enter' && event.repeat) event.preventDefault()
  }
  setBet(state.bet)
  input.onfocus = () => input.select()
  input.onchange = () => setBet(input.value)
  input.onkeydown = (e) => {
    if (e.key === 'Enter') input.blur()
  }
  stake.onclick = (e) => {
    const b = e.target.closest('button[data-value],button[data-factor]')
    if (b) setBet(b.dataset.value || state.bet * Number(b.dataset.factor))
  }
  $('#rules').onclick = () => {
    dialog(
      catalog[id].name + ' – Regeln',
      '<p class="rules"></p><button class="primary" id="confirm">Verstanden</button>',
      () => {},
    )
    $('.rules').textContent = game.rules
  }

  const api = {
    title: catalog[id].name,
    icon,
    art,
    room: invitation?.[1] === id && location.hash ? invitation[2] : null,
    random: randomSample,
    sound: (name) => {
      if (session === activeGame) sound(name)
    },
    bet: () => state.bet,
    tableBet(value) {
      if (session !== activeGame || session.wager) return
      session.fixedBet = false
      if (value) setBet(value)
      session.fixedBet = !!value
      lock(false)
    },
    guestChips: () => state.guestBalance / 100,
    start(localDuel = false) {
      if (session !== activeGame || session.wager) return 0
      setBet(input.value)
      if (state.bet * 100 > state[walletKey]) {
        if (!session.multiplayer && state.balance >= 100) {
          toast('Nicht genug Chips f\u00fcr diesen Einsatz. W\u00e4hle einen kleineren Einsatz.', 'lost')
        } else wallet()
        return 0
      }
      $('#toast').className = ''
      const wager = state.bet
      const next = { ...state, [walletKey]: state[walletKey] - wager * 100 }
      let guestToppedUp = false
      if (localDuel) {
        if (next.guestBalance < wager * 100) {
          next.guestBalance += START_CHIPS
          guestToppedUp = true
        }
        next.guestBalance -= wager * 100
      }
      if (!save(next)) return 0
      const focused = document.activeElement
      if (animated && focused instanceof HTMLButtonElement && board.contains(focused)) session.roundButton = focused
      session.wager = wager
      session.localDuel = localDuel
      if (guestToppedUp) toast('Spieler 2 erhält 10.000 Chips', 'won')
      lock(true)
      result.className = 'result'
      result.removeAttribute('title')
      result.textContent = 'Runde läuft'
      sound('flip')
      return session.wager
    },
    refund() {
      if (session !== activeGame || !session.wager || session.settlement) return
      session.settlement = { payout: session.wager * 100, message: 'Einsatz zurück' }
      settle()
    },
    finish(multiplier, message, onSaved) {
      if (session !== activeGame || !session.wager || session.settlement) return
      const wager = session.wager
      const payout = Math.round(multiplier * wager * 100)
      if (!Number.isSafeInteger(payout) || payout < 0) throw new Error('Ungültige Auszahlung')
      session.settlement = {
        payout, message, onSaved,
        history: { id, time: Date.now(), stake: wager, net: payout - wager * 100 },
      }
      settle()
    },
  }
  session.abandon = session.multiplayer ? api.refund : () => api.finish(0, 'Abgebrochen')
  session.cleanup = game.mount(board, api)
}

function dispatch(command) {
  if (command?.type === 'collect') {
    return operations.collect(worldSave, command, (next) =>
      save({ ...state, balance: next.balance, tycoon: saveDomain.toRuntime(next).tycoon }, next))
  }
  if (command?.type === 'sleep') {
    return clock.sleep(worldSave, command, (next) => save(state, next))
  }
  if (command?.type === 'bed') {
    return clock.buyBed(worldSave, command, (next) => save({ ...state, balance: next.balance }, next))
  }
  if (bar.handles(command)) {
    return bar.dispatch(worldSave, command, (next) => save({ ...state, balance: next.balance }, next))
  }
  return property.dispatch(worldSave, command, (updates, buildReceipt) =>
    save({ ...state, ...updates }, { ...worldSave, buildReceipt }))
}

function showWorld(focusTarget) {
  worldView = window.Lucky8World.mount(main, {
    allowTextNavigation: true,
    games: Object.entries(catalog).map(([id, game]) => ({
      id, name: game.name, type: game.type, usesDuelChips: game.type === 'Multiplayer',
    })),
    tycoon,
    clock: true,
    bar: true,
    focusTarget,
    read: () => ({ balance: state.balance, tycoon: state.tycoon }),
    readWorld() {
      const offers = [...property.offers(worldSave), ...bar.offers(worldSave)]
      return {
        ...saveDomain.readWorld(worldSave),
        clock: clock.normalize(worldSave.clock),
        bar: bar.read(worldSave),
        offers: saveBlocked ? offers.map((offer) => offer.reason === 'PLOT_OCCUPIED' ? offer
          : { ...offer, enabled: false, reason: 'SAVE_BLOCKED' }) : offers,
      }
    },
    dispatch,
    act(action) {
      if (action?.type === 'buy') {
        const result = dispatch({
          commandId: `legacy-buy-${worldSave.revision}`,
          expectedRevision: worldSave.revision,
          type: 'build',
          payload: { plotId: saveDomain.LEGACY_PLOT, kind: 'casino' },
        })
        if (result.ok) {
          sound('pop')
          return null
        }
        if (result.error === 'PLOT_OCCUPIED') return 'Du besitzt bereits ein Casino.'
        if (result.error === 'INSUFFICIENT_FUNDS') return 'Nicht genug Spielchips.'
        return 'Die Aktion wurde nicht gespeichert.'
      }
      if (action?.type === 'collect') {
        const result = dispatch({
          commandId: `legacy-collect-${worldSave.revision}`,
          expectedRevision: worldSave.revision,
          type: 'collect',
          payload: { venueId: action.venueId ?? saveDomain.LEGACY_VENUE },
        })
        if (result.ok) {
          sound('win')
          return null
        }
        if (result.error === 'EMPTY_VAULT') return 'Kein Guthaben im Tresor.'
        if (result.error === 'INVALID_VENUE') return 'Kaufe zuerst das Casino.'
        if (result.error === 'BALANCE_LIMIT') return 'Der Kontostand w\u00e4re zu hoch.'
        return 'Die Aktion wurde nicht gespeichert.'
      }
      const result = tycoon.transact(state.tycoon, state.balance, action)
      if (result.error) return result.error
      if (!save({ ...state, tycoon: result.state, balance: result.balance })) {
        return 'Die Aktion wurde nicht gespeichert.'
      }
      sound('pop')
      return null
    },
    play(id, targetKey) {
      navigate(id)
      activeGame.worldTarget = targetKey
      $('.table-heading [data-page="world"]').focus({ preventScroll: true })
    },
    format: (amount) => fmt(amount / 100),
  })
}

function openPage(next) {
  const focusTarget = activeGame?.worldTarget
  if (activeGame) {
    activeGame.cleanup?.()
    activeGame = null
  }
  worldView?.dispose?.()
  worldView = null
  page = next
  document
    .querySelectorAll('nav button')
    .forEach((b) => b.classList.toggle('current', b.dataset.page === page))
  if (page === 'world') showWorld(focusTarget)
  else if (page === 'lobby') showLobby()
  else if (page === 'history') showHistory()
  else if (page === 'favorites') {
    main.innerHTML = '<section id="listing"></section>'
    renderGrid()
  } else showGame(page)
  displayBalance()
  window.scrollTo(0, 0)
}

function completeLeave(session) {
  if (session === activeGame && session.leaveTo && !session.wager) openPage(session.leaveTo)
}

function navigate(next) {
  if (activeGame?.settlement) {
    $('#retry-settlement button').focus()
    return
  }
  if (activeGame?.wager) {
    const session = activeGame
    dialog(
      'Runde verlassen?',
      `<p>${activeGame.multiplayer ? 'Das Duell wird abgebrochen. Beide bekommen ihren Einsatz zurück.' :
        'Dein Einsatz von ' + fmt(activeGame.wager) + ' Chips verfällt, wenn du die laufende Runde verlässt.'}</p>
      <button class="primary" id="stay">Weiterspielen</button>
      <button class="secondary" id="confirm">Verlassen</button>`,
      () => {
        session.leaveTo = next
        session.abandon()
        if (session.wager) $('#retry-settlement button').focus()
        else completeLeave(session)
      },
    )
    const stay = $('#stay')
    stay.onclick = () => modal.close()
    stay.focus()
    return
  }
  openPage(next)
}

main.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.repeat && event.target.matches('.table-heading [data-page="world"]')) {
    event.preventDefault()
  }
})

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.repeat || !activeGame) return
  const button = event.target.closest('button')
  if (button?.dataset.page || (button && modal.open && $('#stay') && modal.contains(button))) {
    event.preventDefault()
  }
})

main.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.repeat) return
  if (event.target.matches('button[data-heart]') ||
      (page === 'favorites' && event.target.matches('#listing .empty button[data-page="lobby"]'))) {
    event.preventDefault()
  }
})

main.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.repeat && event.target.matches('button[data-step], button[data-slide], button[data-filter]')) {
    event.preventDefault()
  }
})

document.addEventListener('click', (e) => {
  const button = e.target.closest('button')
  if (!button) return
  const data = button.dataset
  if (data.page) {
    if (page === 'lobby' && data.page === 'lobby') category = 'Alle'
    navigate(data.page)
  } else if (data.filter) {
    if (category === data.filter) return
    category = data.filter
    renderGrid()
  } else if (data.slide !== undefined) showSlide(Number(data.slide))
  else if (data.step) showSlide(slide + Number(data.step))
  else if (data.heart) {
    const id = data.heart
    const favorites = state.favorites.includes(id)
      ? state.favorites.filter((item) => item !== id)
      : [...state.favorites, id]
    if (!save({ ...state, favorites })) return
    sound('pop')
    if (page === 'favorites') {
      const restore = document.activeElement === button
      const position = restore ? [...document.querySelectorAll('#listing [data-heart]')].indexOf(button) : -1
      renderGrid()
      if (position !== -1) {
        const remaining = document.querySelectorAll('#listing [data-heart]')
        const next = remaining[position] || remaining[position - 1] || $('#listing .empty button')
        next?.focus()
      }
    } else button.setAttribute('aria-pressed', state.favorites.includes(id))
  }
})
$('#wallet').onclick = wallet
$('#balance').onanimationend = () => $('#balance').classList.remove('collect')
$('#close').onclick = () => modal.close()
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.repeat && event.target.matches('#modal button, #rules, #profile, #wallet')) {
    event.preventDefault()
  }
})
modal.addEventListener('click', (e) => {
  if (e.target !== modal || e.detail === 0) return
  const rect = modal.getBoundingClientRect()
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
    modal.close()
})
$('#sound').onclick = () => {
  if (!save({ ...state, sound: !state.sound })) return
  syncSound()
  sound('pop')
}
$('#profile').onclick = () =>
  dialog(
    'Meine Statistik',
    `
  <div class="stat">${icon('gamepad-2')} Runden <strong>${fmt(state.count)}</strong></div>
  <div class="stat">${icon('trophy')} Siege <strong>${fmt(state.wins)}</strong></div>
  <div class="stat">${icon('coins')} Höchster Gewinn <strong>${fmt(state.best / 100)} Chips</strong></div>
  <button class="primary" id="confirm">Verlauf ansehen</button>`,
    () => navigate('history'),
  )

window.addEventListener('storage', (event) => {
  if (event.key !== saveDomain.V2_KEY) return
  const bet = state.bet
  const history = state.history
  loadState()
  if (activeGame) state.bet = bet
  displayBalance()
  syncSound()
  if (page === 'world') worldView?.refresh()
  else if (page === 'history') refreshHistory(history)
  else if (page === 'favorites' || page === 'lobby') renderGrid()
  else $('.actions .heart').setAttribute('aria-pressed', state.favorites.includes(page))
})
displayBalance()
syncSound()
const invitation = /^#(coin|duel|blitz|gold)-([A-Z2-9]{6})$/.exec(location.hash)
openPage(invitation ? invitation[1] : 'world')
window.setInterval(() => {
  if (document.hidden) return
  if (saveBlocked) return
  const next = shifts.step(clock.step(worldSave, tycoon.SHIFT_MS), randomSample)
  if (next.world === worldSave) return
  const legacyRound = next.rounds.find(({ venueId }) => venueId === saveDomain.LEGACY_VENUE)
  if (save({ ...state, tycoon: saveDomain.toRuntime(next.world).tycoon }, next.world)) {
    worldView?.refresh(legacyRound)
  }
}, tycoon.SHIFT_MS)

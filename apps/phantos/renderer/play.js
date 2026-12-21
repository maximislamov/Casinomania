;(function () {
  'use strict'

  const byId = (id) => document.getElementById(id)
  const input = byId('wager')
  const status = byId('wallet-status')
  const goBack = byId('return')
  const restartGuest = byId('restart-guest')
  const topUpDuel = byId('top-up-duel')
  const { isDuel } = window.CasinoManiaCity
  const city = window.CasinoManiaCity.open()
  const unavailable = 'Der Spielstand ist nicht verfügbar und wird nicht überschrieben.'
  const notice = byId('save-notice')
  if (city.blocked) {
    notice.hidden = false
    notice.textContent = `${unavailable} Angezeigte Spielchips sind nur eine Vorschau.`
    input.disabled = true
    byId('station-controls').disabled = true
  }
  const tycoon = window.Lucky8Tycoon
  const stations = [
    { id: 'slots', name: 'Lucky 7', type: 'Automat', mount: window.PhantosGames.lucky7.mount },
    { id: 'dice', name: 'Dice', type: 'Automat', mount: window.games.dice.mount },
    { id: 'plinko', name: 'Plinko', type: 'Automat', mount: window.games.plinko.mount },
    { id: 'roulette', name: 'Roulette', type: 'Tisch', mount: window.games.roulette.mount },
    { id: 'coin', name: 'Coin Clash', type: 'Offline-Duell', mount: mountCoinClash },
    { id: 'duel', name: 'Dice Duel', type: 'Offline-Duell', mount: mountDiceDuel },
    { id: 'gold', name: 'Gold Rush', type: 'Offline-Duell', mount: mountGoldRush },
    { id: 'blitz', name: '21 Blitz', type: 'Offline-Duell', mount: mountBlitz },
  ]
  const machines = Object.create(tycoon.MACHINES)
  for (const { id } of stations) {
    if (!Object.hasOwn(tycoon.MACHINES, id)) continue
    Object.defineProperty(machines, id, { value: tycoon.MACHINES[id], enumerable: true })
  }
  const playableTycoon = { ...tycoon, MACHINES: machines }
  const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
  const format = (n) => number.format(n / 100)
  let stationId
  let returnTarget
  let worldView
  let disposeGame

  function render(id) {
    const { balance, duelBalance, history } = city.read()
    const duel = isDuel(id)
    byId('wallet-label').textContent = duel ? 'Deine Duellchips:' : 'Deine Spielchips:'
    byId('balance').textContent = format(duel ? duelBalance : balance)
    restartGuest.hidden = duel || !city.canRestartGuest()
    topUpDuel.hidden = !duel || city.blocked
    const last = history.find((entry) => entry?.id === id && typeof entry.label === 'string'
      && Number.isSafeInteger(entry.wager) && entry.wager > 0
      && Number.isSafeInteger(entry.payout) && entry.payout >= 0)
    byId('last-round').textContent = last ? `Letzte Runde: ${last.label}. Einsatz ${format(last.wager)}, Auszahlung ${format(last.payout)}.` : ''
  }

  const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296

  function preventRepeatedEnter(event) {
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
  }

  function mountCoinClash(root) {
    root.innerHTML = `<p>Wähle Kopf oder Zahl. Der Computer übernimmt die andere Seite und wirft die Münze.
      Wer richtig liegt, gewinnt den Pot. Duellchips zählen nicht für den Casino-Aufbau.</p>
      <button type="button" data-coin-side="0">Kopf</button>
      <button type="button" data-coin-side="1">Zahl</button>`
    return bindDuel(root, 'coin', 'coinSide')
  }

  function mountDiceDuel(root) {
    root.innerHTML = `<p>Wähle deinen Würfelmix. Sicher: 6 Punkte plus ein W6. Duo: zwei W8. Risiko: ein W18.
      Der Computer wählt unabhängig eine der drei Varianten. Die höhere Summe gewinnt; bei Gleichstand erhält jeder seinen Einsatz zurück.</p>
      <button type="button" data-dice-move="0">Sicher · 7–12</button>
      <button type="button" data-dice-move="1">Duo · 2–16</button>
      <button type="button" data-dice-move="2">Risiko · 1–18</button>`
    return bindDuel(root, 'duel', 'diceMove')
  }

  function mountGoldRush(root) {
    root.innerHTML = `<p>Wähle eine bis fünf Truhen. Jede Truhe enthält mit 25 % Wahrscheinlichkeit eine Falle.
      Eine Falle kostet deine gesamte Beute. Der Computer wählt unabhängig. Mehr Gold gewinnt, bei Gleichstand gibt es den Einsatz zurück.</p>
      <button type="button" data-gold-move="0">1 Truhe</button>
      <button type="button" data-gold-move="1">2 Truhen</button>
      <button type="button" data-gold-move="2">3 Truhen</button>
      <button type="button" data-gold-move="3">4 Truhen</button>
      <button type="button" data-gold-move="4">5 Truhen</button>`
    return bindDuel(root, 'gold', 'goldMove')
  }

  function mountBlitz(root) {
    root.innerHTML = `<p>Du und der Computer erhalten je zwei offene Karten. Halte oder ziehe genau eine Karte.
      Wer näher an 21 bleibt, gewinnt. Über 21 verliert; überziehen beide, gibt es ein Unentschieden.</p>
      <button type="button" data-blitz-deal>Karten geben</button>
      <p id="blitz-hands" data-blitz-cards hidden></p>
      <button type="button" data-blitz-move="0" aria-describedby="blitz-hands" hidden>Halten</button>
      <button type="button" data-blitz-move="1" aria-describedby="blitz-hands" hidden>Ziehen</button>`
    const deal = root.querySelector('[data-blitz-deal]')
    const hands = root.querySelector('[data-blitz-cards]')
    const moves = Array.from(root.querySelectorAll('[data-blitz-move]'))
    let round

    // Repeating Enter must not activate the next button after focus moves.
    for (const button of [deal, ...moves]) {
      button.addEventListener('keydown', preventRepeatedEnter)
    }

    function setDealt(dealt) {
      input.disabled = city.blocked || dealt
      topUpDuel.disabled = dealt
      deal.disabled = dealt
      hands.hidden = !dealt
      if (!dealt) hands.textContent = ''
      for (const button of moves) button.hidden = !dealt
    }

    deal.onclick = () => {
      if (round || city.blocked) return
      const wager = duelWager()
      if (!wager) return
      const cards = window.Lucky8Duels.deal('blitz', random)
      round = { wager, cards, samples: null }
      status.textContent = ''
      hands.textContent = `Du: ${cards[0]} + ${cards[1]} · Computer: ${cards[2]} + ${cards[3]}`
      setDealt(true)
      moves[0].focus()
    }
    for (const button of moves) {
      button.onclick = () => {
        if (!round) return
        round.samples ??= Array.from({ length: 10 }, random)
        let index = 0
        const label = city.settleDuel('blitz', round.wager, Number(button.dataset.blitzMove),
          () => round.samples[index++], round.cards)
        status.textContent = label || 'Die Runde wurde nicht gespeichert. Es wurden keine Chips gebucht.'
        if (!label) return
        round = null
        setDealt(false)
        render('blitz')
        deal.focus()
      }
    }
    return () => {
      round = null
      setDealt(false)
      root.replaceChildren()
    }
  }

  function duelWager() {
    const chips = input.valueAsNumber
    if (!Number.isInteger(chips) || chips < 1 || chips > 10000) {
      status.textContent = 'Wähle einen ganzen Einsatz von 1 bis 10.000 Chips.'
      return 0
    }
    const wager = chips * 100
    if (wager > city.read().duelBalance) {
      status.textContent = 'Nicht genug Duellchips.'
      return 0
    }
    return wager
  }

  function bindDuel(root, id, moveAttribute) {
    for (const button of root.querySelectorAll('button')) {
      button.addEventListener('keydown', preventRepeatedEnter)
      button.onclick = () => {
        const wager = duelWager()
        if (!wager) return
        const label = city.settleDuel(id, wager, Number(button.dataset[moveAttribute]), random)
        status.textContent = label || 'Die Runde wurde nicht gespeichert. Es wurden keine Chips gebucht.'
        if (label) render(id)
      }
    }
    return () => root.replaceChildren()
  }

  function tableFor(id) {
    let wager = 0
    let roundButton
    return {
      random,
      start() {
        if (city.blocked) return false
        const chips = input.valueAsNumber
        if (!Number.isInteger(chips) || chips < 1 || chips > 10000) {
          status.textContent = 'Wähle einen ganzen Einsatz von 1 bis 10.000 Chips.'
          return false
        }
        wager = chips * 100
        if (wager > city.read().balance) {
          status.textContent = 'Nicht genug Spielchips.'
          return false
        }
        status.textContent = ''
        return wager
      },
      commit(multiplier, label) {
        if (!city.settle(id, wager, multiplier, label)) {
          status.textContent = 'Die Runde wurde nicht gespeichert. Es wurden keine Chips gebucht.'
          return false
        }
        const focused = document.activeElement
        roundButton = focused instanceof HTMLButtonElement && byId('board').contains(focused) ? focused : null
        wager = 0
        input.disabled = true
        goBack.disabled = true
        restartGuest.hidden = true
        return true
      },
      finish() {
        render(id)
        input.disabled = false
        goBack.disabled = false
        if (roundButton?.isConnected && !roundButton.disabled && document.activeElement === document.body) {
          roundButton.focus()
        }
        roundButton = null
      },
    }
  }

  function showCity() {
    disposeGame?.()
    disposeGame = undefined
    byId('game').hidden = true
    byId('city').hidden = false
    worldView = window.Lucky8World.mount(byId('city-world'), {
      ...city, format, tycoon: playableTycoon,
      games: stations.map((game) => ({ ...game, usesDuelChips: isDuel(game.id) })),
      focusTarget: returnTarget,
      play: showGame,
    })
    returnTarget = undefined
  }

  function showGame(id, targetKey) {
    const station = stations.find((item) => item.id === id)
    if (!station) return
    returnTarget = targetKey
    worldView?.dispose()
    worldView = undefined
    byId('city').hidden = true
    byId('game').hidden = false
    status.textContent = city.blocked ? unavailable : ''
    stationId = station.id
    byId('station-name').textContent = station.name
    render(id)
    disposeGame = station.mount(byId('board'), tableFor(id))
    goBack.focus()
  }

  topUpDuel.addEventListener('click', () => {
    if (!isDuel(stationId)) return
    if (!city.topUpDuel()) {
      status.textContent = 'Die Duellchips wurden nicht gespeichert.'
      return
    }
    render(stationId)
    status.textContent = '10.000 Duellchips erhalten.'
    input.focus()
  })
  restartGuest.addEventListener('click', () => {
    if (!city.restartGuest()) {
      status.textContent = 'Der Neuanlauf wurde nicht gespeichert. Bitte versuche es erneut.'
      return
    }
    render(stationId)
    status.textContent = '10.000 Chips Startkapital.'
    input.focus()
  })
  byId('city-world').addEventListener('keydown', (event) => {
    if (event.target.matches('.world-fallback button[data-world-target], .world-panel button')) preventRepeatedEnter(event)
  })
  goBack.addEventListener('keydown', preventRepeatedEnter)
  goBack.addEventListener('click', showCity)
  showCity()
  let shiftActive = true
  let checkingWindow = false
  const shiftTimer = window.setInterval(async () => {
    if (document.hidden || checkingWindow) return
    checkingWindow = true
    try {
      if (!await window.casinoManiaWindow.isVisible() || !shiftActive || document.hidden) return
      const rounds = city.shift(random)
      if (!rounds.length) return
      const round = rounds.find(({ venueId }) => venueId === window.Lucky8Save.LEGACY_VENUE)
      worldView?.refresh(round)
    } finally {
      checkingWindow = false
    }
  }, tycoon.SHIFT_MS)
  window.addEventListener('pagehide', () => {
    shiftActive = false
    window.clearInterval(shiftTimer)
    worldView?.dispose()
    disposeGame?.()
  }, { once: true })
})()

;(function () {
  'use strict'

  const byId = (id) => document.getElementById(id)
  const input = byId('wager')
  const status = byId('wallet-status')
  const goBack = byId('return')
  const restartGuest = byId('restart-guest')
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
  let worldView
  let disposeGame

  function render(id) {
    const { balance, history } = city.read()
    byId('balance').textContent = format(balance)
    restartGuest.hidden = !city.canRestartGuest()
    const last = history.find((entry) => entry.id === id)
    byId('last-round').textContent = last ? `Letzte Runde: ${last.label}. Einsatz ${format(last.wager)}, Auszahlung ${format(last.payout)}.` : ''
  }

  const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296

  function tableFor(id) {
    let wager = 0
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
      games: stations,
      play: showGame,
    })
  }

  function showGame(id) {
    const station = stations.find((item) => item.id === id)
    if (!station) return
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

  restartGuest.addEventListener('click', () => {
    if (!city.restartGuest()) {
      status.textContent = 'Der Neuanlauf wurde nicht gespeichert. Bitte versuche es erneut.'
      return
    }
    render(stationId)
    status.textContent = '10.000 Chips Startkapital.'
    input.focus()
  })
  goBack.addEventListener('click', showCity)
  showCity()
  const shiftTimer = window.setInterval(() => {
    if (document.hidden) return
    const rounds = city.shift(random)
    if (!rounds.length) return
    const round = rounds.find(({ venueId }) => venueId === window.Lucky8Save.LEGACY_VENUE)
    worldView?.refresh(round)
  }, tycoon.SHIFT_MS)
  window.addEventListener('pagehide', () => {
    window.clearInterval(shiftTimer)
    worldView?.dispose()
    disposeGame?.()
  }, { once: true })
})()

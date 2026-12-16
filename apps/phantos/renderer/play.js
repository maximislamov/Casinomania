;(function () {
  'use strict'

  const byId = (id) => document.getElementById(id)
  const input = byId('wager')
  const status = byId('wallet-status')
  const format = (n) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(n / 100)
  const wallet = window.PhantosWallet.open({
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  })
  let wager = 0

  function render() {
    const state = wallet.read()
    byId('balance').textContent = state ? format(state.balance) : '–'
    const last = state?.lastRound
    byId('last-round').textContent = last ? `Letzte Runde: ${last.label}. Einsatz ${format(last.wager)}, Auszahlung ${format(last.payout)}.` : ''
  }

  render()
  if (!wallet.read()) status.textContent = 'Der Spielstand ist nicht verfügbar und wird nicht überschrieben.'
  const dispose = window.PhantosGames.lucky7.mount(byId('board'), {
    random: () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296,
    start() {
      const state = wallet.read()
      const chips = input.valueAsNumber
      if (!state) return false
      if (!Number.isInteger(chips) || chips < 1 || chips > 10000) {
        status.textContent = 'Wähle einen ganzen Einsatz von 1 bis 10.000 Chips.'
        return false
      }
      wager = chips * 100
      if (wager > state.balance) {
        status.textContent = 'Nicht genug Spielchips.'
        return false
      }
      status.textContent = ''
      return true
    },
    commit(multiplier, label) {
      const result = wallet.play(wager, multiplier, label)
      if (!result.ok) {
        status.textContent = 'Die Runde wurde nicht gespeichert. Es wurden keine Chips gebucht.'
        return false
      }
      input.disabled = true
      return true
    },
    finish() {
      render()
      input.disabled = false
    },
  })
  window.addEventListener('pagehide', dispose, { once: true })
})()

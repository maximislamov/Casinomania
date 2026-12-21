;(function () {
  'use strict'

  const KEY = 'phantos.wallet.v1'
  const START = 1000000
  const amount = (value) => Number.isSafeInteger(value) && value >= 0
  const copy = (value) => JSON.parse(JSON.stringify(value))
  const validRound = (round) => round === null || (round && amount(round.wager) && round.wager > 0
    && amount(round.payout) && typeof round.label === 'string')

  function load(storage) {
    try {
      const raw = storage.getItem(KEY)
      if (raw === null) return { version: 1, balance: START, lastRound: null }
      const saved = JSON.parse(raw)
      return saved?.version === 1 && amount(saved.balance) && validRound(saved.lastRound) ? saved : null
    } catch {
      return null
    }
  }

  function open(storage) {
    let state = load(storage)
    const fail = (error) => ({ ok: false, error })
    return {
      read: () => copy(state),
      play(wager, multiplier, label) {
        if (!state) return fail('UNAVAILABLE')
        if (!amount(wager) || !wager || wager > state.balance) return fail('INVALID_WAGER')
        if (!Number.isFinite(multiplier) || multiplier < 0 || typeof label !== 'string') return fail('INVALID_RESULT')
        const payout = Math.round(wager * multiplier)
        const balance = state.balance - wager + payout
        if (!amount(payout) || !amount(balance)) return fail('INVALID_RESULT')
        const next = { ...state, balance, lastRound: { wager, payout, label } }
        try {
          storage.setItem(KEY, JSON.stringify(next))
        } catch {
          return fail('SAVE_FAILED')
        }
        state = next
        return { ok: true }
      },
    }
  }

  window.PhantosWallet = Object.freeze({ open })
})()

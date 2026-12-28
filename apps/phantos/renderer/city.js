;(function () {
  'use strict'

  const tycoon = window.Lucky8Tycoon
  const saves = window.Lucky8Save
  const property = window.Lucky8Property
  const operations = window.Lucky8Operations
  const shifts = window.Lucky8Shifts
  const clock = window.Lucky8Clock
  const bar = window.Lucky8Bar
  const isDuel = (id) => id === 'coin' || id === 'duel' || id === 'gold' || id === 'blitz'
  const isGame = (id) => id === 'slots' || id === 'dice' || id === 'plinko' || id === 'roulette' || isDuel(id)
  const diceChoices = Object.freeze(['Sicher', 'Duo', 'Risiko'])
  const KEY = 'casino-mania.city.v2'
  const PREVIOUS_WALLET = 'phantos.wallet.v1'
  const START_CHIPS = 1000000
  const storage = {
    getItem(key) {
      if (key === saves.V2_KEY) return localStorage.getItem(KEY)
      if (key !== 'lucky8.v1' || localStorage.getItem(PREVIOUS_WALLET) === null) return null
      const old = window.PhantosWallet.open(localStorage).read()
      if (!old) throw new Error('Unreadable previous Casino Mania demo save')
      const { balance, lastRound } = old
      return JSON.stringify({ balance, history: lastRound ? [{ id: 'slots', ...lastRound }] : [] })
    },
    setItem(key, value) {
      if (key !== saves.V2_KEY) throw new Error('Unsupported save key')
      localStorage.setItem(KEY, value)
    },
  }

  function open() {
    const loaded = saves.loadOrMigrate(storage, isGame)
    let world = loaded.state ?? saves.migrateV1({ balance: START_CHIPS }, isGame)
    let revision = ['v2', 'migrated'].includes(loaded.status) ? world.revision : null
    const blocked = ['blocked', 'unavailable'].includes(loaded.status)
    const read = () => saves.toRuntime(world)
    function accept(next) {
      if (!next) return false
      world = next
      revision = next.revision
      return true
    }
    function persist(player, previous = world) {
      return !blocked && accept(saves.saveRuntime(storage, previous, revision, player, isGame))
    }
    function persistWorld(next) {
      return !blocked && accept(saves.saveWorld(storage, next, revision))
    }
    function shift(rng) {
      if (blocked) return []
      const { world: next, rounds } = shifts.step(clock.step(world, tycoon.SHIFT_MS), rng)
      if (next === world) return []
      return persistWorld(next) ? rounds : []
    }
    function dispatch(command) {
      if (command?.type === 'sleep') {
        return clock.sleep(world, command, persistWorld)
      }
      if (command?.type === 'bed') {
        return clock.buyBed(world, command, persistWorld)
      }
      if (bar.handles(command)) {
        return bar.dispatch(world, command, persistWorld)
      }
      if (command?.type === 'collect') {
        return operations.collect(world, command, persistWorld)
      }
      return property.dispatch(world, command, (next, receipt) =>
        persist({ ...read(), ...next }, { ...world, buildReceipt: receipt }))
    }
    function act(action) {
      if (action.type === 'place' && (!isGame(action.machine) || !Object.hasOwn(tycoon.MACHINES, action.machine))) {
        return 'Dieser Automat ist hier noch nicht verfügbar.'
      }
      if (action.type === 'collect') {
        const result = dispatch({
          type: 'collect', commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
          expectedRevision: world.revision, payload: { venueId: action.venueId ?? saves.LEGACY_VENUE },
        })
        if (result.ok) return null
        return result.error === 'EMPTY_VAULT' ? 'Kein Guthaben im Tresor.' : 'Die Aktion wurde nicht gespeichert.'
      }
      const player = read()
      const result = tycoon.transact(player.tycoon, player.balance, action)
      if (result.error) return result.error
      return persist({ ...player, balance: result.balance, tycoon: result.state }) ? null : 'Die Aktion wurde nicht gespeichert.'
    }
    function canRestartGuest() {
      return !blocked && world.balance < 100 && !world.venues.length
        && world.plots.every(({ venueId }) => venueId === null)
    }
    function restartGuest() {
      return canRestartGuest() && persistWorld({ ...world, balance: START_CHIPS })
    }
    function settleDuel(id, wager, move, rng, cards = []) {
      const maxMove = id === 'gold' ? 4 : id === 'duel' ? 2 : 1
      if (blocked || !isDuel(id) || !Number.isSafeInteger(wager) || wager <= 0 || wager > 1000000
        || wager > world.duelBalance || !Number.isInteger(move) || move < 0 || move > maxMove) return null
      if (id === 'blitz' && (cards.length !== 4 || !cards.every((card) => Number.isInteger(card) && card >= 2 && card <= 10))) return null
      const bot = id === 'coin' ? 0 : id === 'blitz' ? Number(cards[2] + cards[3] <= 15) : Math.floor(rng() * (maxMove + 1))
      const samples = Array.from({ length: 10 }, () => rng())
      const { results, winner, multipliers } = window.Lucky8Duels.resolve(id, [move, bot], cards, samples)
      const payout = wager * multipliers[0]
      const duelBalance = world.duelBalance - wager + payout
      const reserve = world.guestBalance < wager ? world.guestBalance + START_CHIPS : world.guestBalance
      const guestBalance = reserve - wager + wager * multipliers[1]
      if (!Number.isSafeInteger(duelBalance) || !Number.isSafeInteger(guestBalance)) return null
      const outcome = winner === 0 ? 'Du gewinnst!' : winner === 1 ? 'Computer gewinnt' : 'Unentschieden'
      let detail = results[0].detail
      if (id === 'duel') {
        detail = `Du: ${diceChoices[move]} (${results[0].detail} = ${results[0].points}) · Computer: ${diceChoices[bot]} (${results[1].detail} = ${results[1].points})`
      } else if (id === 'gold') {
        detail = `Du: ${move + 1} (${results[0].value}, ${results[0].detail}) · Computer: ${bot + 1} (${results[1].value}, ${results[1].detail})`
      } else if (id === 'blitz') {
        const hand = ({ detail, value }) => `${detail} = ${value}${value > 21 ? ' (über 21)' : ''}`
        detail = `Du: ${hand(results[0])} · Computer: ${hand(results[1])}`
      }
      const history = [{ id, wager, payout, label: `${detail} · ${outcome}` }, ...read().history].slice(0, 50)
      return persistWorld({ ...world, duelBalance, guestBalance, history }) ? history[0].label : null
    }
    function topUpDuel() {
      const duelBalance = world.duelBalance + START_CHIPS
      return Number.isSafeInteger(duelBalance) && persistWorld({ ...world, duelBalance })
    }
    function settle(id, wager, multiplier, label) {
      const player = read()
      if (isDuel(id) || !isGame(id) || !Number.isSafeInteger(wager) || wager <= 0 || wager > player.balance
        || !Number.isFinite(multiplier) || multiplier < 0 || typeof label !== 'string') return false
      const payout = Math.round(wager * multiplier)
      const balance = player.balance - wager + payout
      if (!Number.isSafeInteger(payout) || !Number.isSafeInteger(balance)) return false
      const history = [{ id, wager, payout, label }, ...player.history].slice(0, 50)
      return persistWorld({ ...world, balance, history })
    }
    return {
      blocked, read, dispatch, act, settle, shift, canRestartGuest, restartGuest, settleDuel, topUpDuel,
      readWorld() {
        const offers = [...property.offers(world), ...bar.offers(world)]
        return {
          ...saves.readWorld(world),
          clock: clock.normalize(world.clock),
          bar: bar.read(world),
          offers: blocked ? offers.map((offer) => offer.reason === 'PLOT_OCCUPIED' ? offer
            : { ...offer, enabled: false, reason: 'SAVE_BLOCKED' }) : offers,
        }
      },
    }
  }

  window.CasinoManiaCity = Object.freeze({ open, isDuel })
})()

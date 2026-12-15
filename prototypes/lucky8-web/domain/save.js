;(function () {
  'use strict'

  const V1_KEY = 'lucky8.v1'
  const V2_KEY = 'lucky8.v2'
  const START_CHIPS = 1000000
  const LEGACY_PLOT = 'plot-08'
  const LEGACY_VENUE = 'club-08'
  const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  const isWallet = (value) => Number.isSafeInteger(value) && value >= 0
  const copy = (value) => JSON.parse(JSON.stringify(value))

  function parse(text) {
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  function migrateV1(raw, isGame) {
    if (!isRecord(raw) || !isWallet(raw.balance)) return null

    const tycoon = window.Lucky8Tycoon.normalize(raw.tycoon)
    const venues = tycoon.owned ? [{
      id: LEGACY_VENUE,
      plotId: LEGACY_PLOT,
      kind: 'casino',
      staff: tycoon.staff ? [{ role: 'legacy', count: tycoon.staff }] : [],
      slots: tycoon.slots,
      guests: tycoon.guests,
      vault: tycoon.vault,
      lastNet: tycoon.lastNet,
      protection: [],
    }] : []

    return {
      schemaVersion: 2,
      revision: 0,
      balance: raw.balance,
      duelBalance: isWallet(raw.duelBalance) ? raw.duelBalance : START_CHIPS,
      guestBalance: isWallet(raw.guestBalance) ? raw.guestBalance : START_CHIPS,
      bet: Math.max(1, Math.min(10000, Math.round(raw.bet) || 100)),
      favorites: (Array.isArray(raw.favorites) ? raw.favorites : []).filter((id) => typeof id === 'string' && isGame(id)),
      history: (Array.isArray(raw.history) ? raw.history : [])
        .filter((entry) => isRecord(entry) && typeof entry.id === 'string' && isGame(entry.id))
        .slice(0, 50)
        .map(copy),
      sound: typeof raw.sound === 'boolean' ? raw.sound : true,
      count: isWallet(raw.count) ? raw.count : 0,
      wins: isWallet(raw.wins) ? raw.wins : 0,
      best: isWallet(raw.best) ? raw.best : 0,
      plots: [{ id: LEGACY_PLOT, venueId: tycoon.owned ? LEGACY_VENUE : null }],
      venues,
      clock: { day: 1, phase: 'day', elapsedMs: 0, canSleep: false },
      raid: null,
      goals: { ownsLucky8: false, allPlotsBuilt: false },
    }
  }

  function isV2(save) {
    return isRecord(save) && save.schemaVersion === 2
      && isWallet(save.revision) && isWallet(save.balance)
      && isWallet(save.duelBalance) && isWallet(save.guestBalance)
      && Array.isArray(save.plots) && Array.isArray(save.venues)
      && isRecord(save.clock) && (save.raid === null || isRecord(save.raid))
      && isRecord(save.goals) && Array.isArray(save.favorites) && Array.isArray(save.history)
  }

  function loadOrMigrate(storage, isGame) {
    let existing
    let legacy
    try {
      existing = storage.getItem(V2_KEY)
      const v2 = parse(existing)
      if (isV2(v2)) return { state: v2, status: 'v2' }
      legacy = migrateV1(parse(storage.getItem(V1_KEY)), isGame)
    } catch {
      return { state: null, status: 'unavailable' }
    }
    // Do not replace an unrecognized newer or damaged save with an older backup.
    if (existing !== null) return { state: legacy, status: 'blocked' }
    if (!legacy) return { state: null, status: 'empty' }
    try {
      storage.setItem(V2_KEY, JSON.stringify(legacy))
      return { state: legacy, status: 'migrated' }
    } catch {
      return { state: legacy, status: 'write-failed' }
    }
  }

  function readWorld({ revision, balance, plots, venues, clock, raid, goals }) {
    return copy({ revision, balance, plots, venues, clock, raid, goals })
  }

  window.Lucky8Save = Object.freeze({ migrateV1, loadOrMigrate, readWorld })
})()

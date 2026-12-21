;(function () {
  'use strict'

  const V1_KEY = 'lucky8.v1'
  const V2_KEY = 'lucky8.v2'
  const START_CHIPS = 1000000
  const LEGACY_PLOT = 'plot-08'
  const LEGACY_VENUE = 'club-08'
  const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  const isHistoryEntry = (entry) => isRecord(entry) && typeof entry.id === 'string'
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
        .filter((entry) => isHistoryEntry(entry) && isGame(entry.id))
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
      && save.plots.every((plot) => isRecord(plot) && typeof plot.id === 'string')
      && save.plots.some((plot) => plot.id === LEGACY_PLOT)
      && save.venues.every((venue) => isRecord(venue) && typeof venue.id === 'string'
        && Array.isArray(venue.staff) && venue.staff.every(isRecord) && Array.isArray(venue.slots))
      && isRecord(save.clock) && (save.raid === null || isRecord(save.raid))
      && isRecord(save.goals) && Array.isArray(save.favorites) && Array.isArray(save.history)
      && Number.isSafeInteger(save.bet) && save.bet >= 1 && save.bet <= 10000
      && typeof save.sound === 'boolean'
      && [save.count, save.wins, save.best].every(isWallet)
  }

  function loadOrMigrate(storage, isGame) {
    let existing
    let legacyRaw
    let legacy
    try {
      existing = storage.getItem(V2_KEY)
      const v2 = parse(existing)
      if (isV2(v2)) return { state: v2, status: 'v2' }
      legacyRaw = storage.getItem(V1_KEY)
      legacy = migrateV1(parse(legacyRaw), isGame)
    } catch {
      return { state: null, status: 'unavailable' }
    }
    // Do not replace an unrecognized save with an older backup or a fresh game.
    if (existing !== null) return { state: legacy, status: 'blocked' }
    if (!legacy) return { state: null, status: legacyRaw === null ? 'empty' : 'blocked' }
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

  function toRuntime(save) {
    const { schemaVersion, revision, plots, venues, clock, raid, goals, buildReceipt, collectReceipts, ...player } = copy(save)
    const venue = venues.find((item) => item?.id === LEGACY_VENUE)
    const staff = venue?.staff?.find((item) => item?.role === 'legacy')?.count
    return {
      ...player,
      history: player.history.filter(isHistoryEntry),
      tycoon: window.Lucky8Tycoon.normalize(venue ? {
        owned: true,
        slots: venue.slots,
        staff,
        guests: venue.guests,
        vault: venue.vault,
        lastNet: venue.lastNet,
      } : null),
    }
  }

  function matchesRevision(storage, expectedRevision) {
    const raw = storage.getItem(V2_KEY)
    if (raw === null) return expectedRevision === null
    const existing = parse(raw)
    return isV2(existing) && existing.revision === expectedRevision
  }

  function saveWorld(storage, previous, expectedRevision) {
    try {
      if (!matchesRevision(storage, expectedRevision)) return null
      const next = { ...previous, revision: previous.revision + 1 }
      if (!isV2(next)) return null
      storage.setItem(V2_KEY, JSON.stringify(next))
      return next
    } catch {
      return null
    }
  }

  function saveRuntime(storage, previous, expectedRevision, runtime, isGame) {
    try {
      if (!matchesRevision(storage, expectedRevision)) return null

      const imported = migrateV1(runtime, isGame)
      if (!imported || !isWallet(previous.revision + 1)) return null
      const { plots, venues, clock, raid, goals, ...player } = imported
      const venue = venues[0]
      const next = {
        ...player,
        // A v2 history entry may come from a station this build does not offer.
        history: expectedRevision === null || !Array.isArray(runtime.history) ? player.history : runtime.history
          .filter((entry) => isRecord(entry) && typeof entry.id === 'string')
          .slice(0, 50)
          .map(copy),
        revision: previous.revision + 1,
        plots: previous.plots,
        venues: previous.venues.slice(),
        clock: previous.clock,
        raid: previous.raid,
        goals: previous.goals,
        ...(previous.buildReceipt ? { buildReceipt: previous.buildReceipt } : {}),
        ...(Array.isArray(previous.collectReceipts) ? { collectReceipts: previous.collectReceipts } : {}),
      }
      // The legacy projection may create Club 08, but it cannot reassign existing plots.
      if (venue) {
        const index = next.venues.findIndex((item) => item.id === LEGACY_VENUE)
        if (index < 0) {
          const plot = previous.plots.find((item) => item.id === LEGACY_PLOT)
          if (!plot || plot.venueId !== null) return null
          next.plots = previous.plots.map((item) => item === plot ? { ...item, venueId: plots[0].venueId } : item)
          next.venues.push(venue)
        } else {
          const prior = next.venues[index]
          next.venues[index] = {
            ...prior, ...venue,
            plotId: prior.plotId,
            staff: [...prior.staff.filter((item) => item.role !== 'legacy'), ...venue.staff],
            protection: prior.protection,
          }
        }
      }
      storage.setItem(V2_KEY, JSON.stringify(next))
      return next
    } catch {
      return null
    }
  }

  window.Lucky8Save = Object.freeze({
    V2_KEY, LEGACY_PLOT, LEGACY_VENUE, migrateV1, loadOrMigrate, readWorld, toRuntime, saveRuntime, saveWorld,
  })
})()

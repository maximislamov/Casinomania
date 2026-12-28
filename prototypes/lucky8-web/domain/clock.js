;(function () {
  'use strict'

  const DAY_MS = 15 * 60 * 1000
  const BED_PRICE = 500000
  const SLEEP_PLACES = Object.freeze(['corner-west', 'corner-south'])
  const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

  function normalize(clock) {
    const record = isRecord(clock) ? { ...clock } : {}
    const day = Number.isSafeInteger(record.day) && record.day >= 1 ? record.day : 1
    const elapsedMs = Number.isFinite(record.elapsedMs)
      ? Math.min(DAY_MS, Math.max(0, record.elapsedMs)) : 0
    const phase = elapsedMs >= DAY_MS ? 'night' : 'day'
    return { ...record, day, elapsedMs, phase, canSleep: phase === 'night' }
  }

  function step(world, ms) {
    if (!Number.isFinite(ms) || ms <= 0) return world
    const current = normalize(world?.clock)
    if (current.elapsedMs >= DAY_MS) return world
    const elapsedMs = Math.min(DAY_MS, current.elapsedMs + ms)
    return {
      ...world,
      clock: {
        ...current, elapsedMs,
        phase: elapsedMs >= DAY_MS ? 'night' : 'day',
        canSleep: elapsedMs >= DAY_MS,
      },
    }
  }

  function sleep(world, command, commit) {
    const fail = (error) => ({ ok: false, revision: world.revision, events: [], error })
    const { commandId, expectedRevision, payload } = command
    const placeId = payload?.placeId
    if (typeof commandId !== 'string' || !commandId.trim() || commandId.length > 128
      || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
      || typeof placeId !== 'string' || !placeId) return fail('INVALID_COMMAND')
    if (expectedRevision !== world.revision) return fail('STALE_REVISION')
    if (!SLEEP_PLACES.includes(placeId) && !sleepBed(world, placeId)) return fail('INVALID_PLACE')
    const clock = normalize(world.clock)
    if (clock.phase !== 'night') return fail('NOT_NIGHT')
    const next = { ...clock, day: clock.day + 1, elapsedMs: 0, phase: 'day', canSleep: false }
    if (!commit({ ...world, clock: next })) return fail('SAVE_FAILED')
    return { ok: true, revision: world.revision + 1, events: [{ kind: 'morning', day: next.day }], error: null }
  }

  function ownedVenue(world, venueId) {
    const index = world.venues.findIndex((venue) => venue.id === venueId && venue.id === window.Lucky8Save?.LEGACY_VENUE)
    const venue = world.venues[index]
    const owned = index >= 0 && world.plots.some((plot) => plot.id === venue.plotId && plot.venueId === venue.id)
    return { index, venue: owned ? venue : null }
  }

  function sleepBed(world, placeId) {
    if (typeof placeId !== 'string' || !placeId.startsWith('bed:')) return false
    const { venue } = ownedVenue(world, placeId.slice(4))
    return venue?.bed === true
  }

  function buyBed(world, command, commit) {
    const fail = (error) => ({ ok: false, revision: world.revision, events: [], error })
    const { commandId, expectedRevision, payload } = command
    const venueId = payload?.venueId
    if (typeof commandId !== 'string' || !commandId.trim() || commandId.length > 128
      || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
      || typeof venueId !== 'string' || !venueId) return fail('INVALID_COMMAND')
    if (expectedRevision !== world.revision) return fail('STALE_REVISION')
    const { index, venue } = ownedVenue(world, venueId)
    if (!venue) return fail('INVALID_VENUE')
    if (venue.bed === true) return fail('ALREADY_OWNED')
    if (!Number.isSafeInteger(world.balance) || world.balance < BED_PRICE) return fail('INSUFFICIENT_FUNDS')
    const venues = world.venues.slice()
    venues[index] = { ...venue, bed: true }
    if (!commit({ ...world, balance: world.balance - BED_PRICE, venues })) return fail('SAVE_FAILED')
    return { ok: true, revision: world.revision + 1, events: [{ kind: 'bed', venueId }], error: null }
  }

  window.Lucky8Clock = Object.freeze({ DAY_MS, BED_PRICE, normalize, step, sleep, buyBed })
})()

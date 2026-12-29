;(function () {
  'use strict'

  const PLOT = 'plot-09'
  const VENUE = 'bar-09'
  const PRICE = 3000000
  const DRINK_PRICE = 5000
  const BARTENDER_PRICE = 500000
  const WAGE = DRINK_PRICE / 5
  // The bartender serves one guest in every second shift, half the player's pace.
  const BARTENDER_SHIFTS = 2
  const DRINKS = Object.freeze({ beer: 'Bier', wine: 'Wein', lemonade: 'Limonade' })
  const isDrink = (id) => typeof id === 'string' && Object.hasOwn(DRINKS, id)
  const count = (value) => Number.isSafeInteger(value) && value > 0 ? value : 0

  // Saves from before the bar have no plot-09; a missing plot is a vacant one.
  const plotVenueId = (world) => world.plots.find(({ id }) => id === PLOT)?.venueId ?? null

  function find(world) {
    const index = world.venues.findIndex(({ id }) => id === VENUE)
    const venue = world.venues[index]
    const owned = venue?.kind === 'bar' && venue.plotId === PLOT && plotVenueId(world) === VENUE
    return { index, venue: owned ? venue : null }
  }

  function read(world) {
    const { venue } = find(world)
    return venue && {
      order: isDrink(venue.order) ? venue.order : null,
      bartender: hasBartender(venue),
      guests: count(venue.guests),
      vault: count(venue.vault),
      lastNet: count(venue.lastNet),
    }
  }

  function hasBartender(venue) {
    return venue.staff.some(({ role }) => role === 'bartender')
  }

  function offers(world) {
    const reason = plotVenueId(world) !== null ? 'PLOT_OCCUPIED'
      : world.balance < PRICE ? 'INSUFFICIENT_FUNDS' : null
    return [{ type: 'build', targetId: PLOT, kind: 'bar', price: PRICE, enabled: reason === null, reason }]
  }

  function earn(venue, amount) {
    const vault = count(venue.vault) + amount
    if (!Number.isSafeInteger(vault)) return null
    return { ...venue, vault, guests: Math.min(Number.MAX_SAFE_INTEGER, count(venue.guests) + 1), lastNet: amount }
  }

  function step(venue, rng) {
    let next = venue
    if (!isDrink(venue.order)) {
      const ids = Object.keys(DRINKS)
      next = { ...next, order: ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))] }
    }
    if (hasBartender(venue)) {
      const shifts = count(venue.bartenderShifts) + 1
      const served = shifts < BARTENDER_SHIFTS ? null : earn(next, DRINK_PRICE - WAGE)
      next = { ...(served ? { ...served, order: null } : next), bartenderShifts: shifts % BARTENDER_SHIFTS }
    }
    return next
  }

  const handles = (command) => ['serve', 'bartender'].includes(command?.type)
    || (command?.type === 'build' && command.payload?.plotId === PLOT)

  function dispatch(world, command, commit) {
    const fail = (error) => ({ ok: false, revision: world.revision, events: [], error })
    const finish = (next, event) => commit(next)
      ? { ok: true, revision: world.revision + 1, events: [event], error: null } : fail('SAVE_FAILED')
    const { commandId, expectedRevision, type, payload } = command
    if (typeof commandId !== 'string' || !commandId.trim() || commandId.length > 128
      || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
      || !handles(command)) return fail('INVALID_COMMAND')
    if (expectedRevision !== world.revision) return fail('STALE_REVISION')

    if (type === 'build') {
      if (payload.kind !== 'bar') return fail('INVALID_BUILD')
      const [offer] = offers(world)
      if (!offer.enabled) return fail(offer.reason)
      if (world.venues.some(({ id }) => id === VENUE)) return fail('INVALID_BUILD')
      const venue = { id: VENUE, plotId: PLOT, kind: 'bar', staff: [], slots: [], guests: 0, vault: 0,
        lastNet: 0, protection: [], order: null }
      const plots = [...world.plots.filter(({ id }) => id !== PLOT), { id: PLOT, venueId: VENUE }]
      return finish({ ...world, balance: world.balance - PRICE, plots, venues: [...world.venues, venue] },
        { kind: 'built', venueId: VENUE })
    }

    const { index, venue } = find(world)
    if (!venue || payload?.venueId !== VENUE) return fail('INVALID_VENUE')
    const replace = (updated, balance = world.balance) => {
      const venues = world.venues.slice()
      venues[index] = updated
      return { ...world, balance, venues }
    }
    if (type === 'bartender') {
      if (hasBartender(venue)) return fail('ALREADY_HIRED')
      if (world.balance < BARTENDER_PRICE) return fail('INSUFFICIENT_FUNDS')
      const hired = { ...venue, staff: [...venue.staff, { role: 'bartender', count: 1 }], bartenderShifts: 0 }
      return finish(replace(hired, world.balance - BARTENDER_PRICE), { kind: 'bartender', venueId: VENUE })
    }

    if (!isDrink(payload.drink)) return fail('INVALID_COMMAND')
    if (!isDrink(venue.order)) return fail('NO_ORDER')
    const correct = payload.drink === venue.order
    const served = correct ? earn(venue, DRINK_PRICE) : venue
    if (!served) return fail('BALANCE_LIMIT')
    return finish(replace({ ...served, order: null }),
      { kind: 'served', venueId: VENUE, correct, amount: correct ? DRINK_PRICE : 0 })
  }

  window.Lucky8Bar = Object.freeze({
    PLOT, VENUE, PRICE, DRINK_PRICE, BARTENDER_PRICE, WAGE, DRINKS, read, offers, step, handles, dispatch,
  })
})()

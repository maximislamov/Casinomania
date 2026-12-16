;(function () {
  'use strict'

  const tycoon = window.Lucky8Tycoon
  const { LEGACY_VENUE } = window.Lucky8Save

  function step(world, rng) {
    const rounds = []
    const venues = world.venues.map((venue) => {
      if (venue.kind !== 'casino') return venue
      const model = tycoon.normalize({
        owned: true,
        slots: venue.slots,
        staff: venue.staff.find(({ role }) => role === 'legacy')?.count,
        guests: venue.guests,
        vault: venue.vault,
        lastNet: venue.lastNet,
      }, { starter: venue.id === LEGACY_VENUE })
      const { state, served, net } = tycoon.shift(model, rng)
      if (!served.length) return venue
      const lastShift = { venueId: venue.id, served, net }
      rounds.push(lastShift)
      return { ...venue, guests: state.guests, vault: state.vault, lastNet: net, lastShift }
    })
    return { world: rounds.length ? { ...world, venues } : world, rounds }
  }

  window.Lucky8Shifts = Object.freeze({ step })
})()

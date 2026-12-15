;(function () {
  'use strict'

  const tycoon = window.Lucky8Tycoon

  function collect(world, command, commit) {
    const fail = (error) => ({ ok: false, revision: world.revision, events: [], error })
    const success = (revision, { venueId, amount }) =>
      ({ ok: true, revision, events: [{ kind: 'collected', venueId, amount }], error: null })
    const { commandId, expectedRevision, payload } = command
    const venueId = payload?.venueId
    if (typeof commandId !== 'string' || !commandId.trim() || commandId.length > 128
      || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
      || typeof venueId !== 'string' || !venueId) return fail('INVALID_COMMAND')

    const receipts = Array.isArray(world.collectReceipts) ? world.collectReceipts : []
    const replay = receipts.find((receipt) => receipt?.commandId === commandId)
    if (replay) return replay.venueId === venueId ? success(world.revision, replay) : fail('COMMAND_ID_REUSED')
    if (expectedRevision !== world.revision) return fail('STALE_REVISION')

    const index = world.venues.findIndex((venue) => venue.id === venueId)
    if (index < 0) return fail('INVALID_VENUE')
    const venue = world.venues[index]
    if (!Number.isSafeInteger(venue.vault) || venue.vault <= 0) return fail('EMPTY_VAULT')
    const result = tycoon.transact({ owned: true, vault: venue.vault }, world.balance, { type: 'collect' })
    if (result.error) return fail('BALANCE_LIMIT')

    const receipt = { commandId, venueId, amount: venue.vault }
    const venues = world.venues.slice()
    venues[index] = { ...venue, vault: result.state.vault }
    // An older retry still fails its revision check after its receipt is replaced.
    const collectReceipts = [...receipts.filter((prior) => prior?.venueId !== venueId), receipt]
    if (!commit({ ...world, balance: result.balance, venues, collectReceipts })) return fail('SAVE_FAILED')
    return success(world.revision + 1, receipt)
  }

  function place(world, command, commit) {
    const fail = (error) => ({ ok: false, revision: world.revision, events: [], error })
    const success = (revision, { venueId, index, machine }) =>
      ({ ok: true, revision, events: [{ kind: 'placed', venueId, index, machine }], error: null })
    const { commandId, expectedRevision, payload } = command
    const { venueId, index, machine } = payload ?? {}
    if (typeof commandId !== 'string' || !commandId.trim() || commandId.length > 128
      || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
      || typeof venueId !== 'string' || !venueId
      || !Number.isInteger(index) || typeof machine !== 'string') return fail('INVALID_COMMAND')

    const receipts = Array.isArray(world.placeReceipts) ? world.placeReceipts : []
    const replay = receipts.find((receipt) => receipt?.commandId === commandId)
    if (replay) {
      return replay.venueId === venueId && replay.index === index && replay.machine === machine
        ? success(world.revision, replay) : fail('COMMAND_ID_REUSED')
    }
    if (expectedRevision !== world.revision) return fail('STALE_REVISION')

    const venueIndex = world.venues.findIndex((venue) => venue.id === venueId)
    if (venueIndex < 0) return fail('INVALID_VENUE')
    const venue = world.venues[venueIndex]
    if (venue.kind !== 'casino') return fail('UNSUPPORTED_VENUE')
    const slots = venue.slots.slice()
    while (slots.length < tycoon.tier(venue).capacity) slots.push(null)
    const result = tycoon.transact({ owned: true, guests: venue.guests, slots }, world.balance,
      { type: 'place', index, machine })
    if (result.error) return fail(result.code)

    const receipt = { commandId, venueId, index, machine }
    const venues = world.venues.slice()
    venues[venueIndex] = { ...venue, slots: result.state.slots }
    const placeReceipts = [...receipts.filter((prior) => prior?.venueId !== venueId || prior.index !== index), receipt]
    if (!commit({ ...world, balance: result.balance, venues, placeReceipts })) return fail('SAVE_FAILED')
    return success(world.revision + 1, receipt)
  }

  window.Lucky8Operations = Object.freeze({ collect, place })
})()

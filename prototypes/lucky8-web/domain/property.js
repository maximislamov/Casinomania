;(function () {
  'use strict'

  const tycoon = window.Lucky8Tycoon
  const { LEGACY_PLOT, LEGACY_VENUE } = window.Lucky8Save

  function offers(world) {
    const plot = world.plots.find(({ id }) => id === LEGACY_PLOT)
    if (!plot) return []
    const price = tycoon.COST
    const reason = plot.venueId !== null ? 'PLOT_OCCUPIED'
      : world.balance < price ? 'INSUFFICIENT_FUNDS' : null
    return [{ type: 'build', targetId: plot.id, kind: 'casino', price, enabled: reason === null, reason }]
  }

  function dispatch(world, command, commit) {
    const fail = (error) => ({ ok: false, revision: world.revision, events: [], error })
    const success = (revision, venueId) => ({ ok: true, revision, events: [{ kind: 'built', venueId }], error: null })
    const { commandId, expectedRevision, type, payload } = command ?? {}
    if (type !== 'build' || typeof commandId !== 'string' || !commandId.trim() || commandId.length > 128
      || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
      || typeof payload?.plotId !== 'string' || typeof payload?.kind !== 'string') {
      return fail('INVALID_COMMAND')
    }
    const { plotId, kind } = payload
    const receipt = world.buildReceipt
    if (receipt?.commandId === commandId) {
      if (receipt.plotId !== plotId || receipt.kind !== kind) return fail('COMMAND_ID_REUSED')
      return success(world.revision, receipt.venueId)
    }
    if (expectedRevision !== world.revision) return fail('STALE_REVISION')
    const offer = offers(world).find(({ targetId, kind: offeredKind }) => targetId === plotId && offeredKind === kind)
    if (!offer) return fail('INVALID_BUILD')
    if (!offer.enabled) return fail(offer.reason)

    // Keep the first price and starter slot identical to the existing license.
    const result = tycoon.transact(tycoon.normalize(null), world.balance, { type: 'buy' })
    if (result.error) return fail('INVALID_BUILD')
    const nextReceipt = { commandId, plotId, kind, venueId: LEGACY_VENUE }
    if (!commit({ balance: result.balance, tycoon: result.state }, nextReceipt)) return fail('SAVE_FAILED')
    return success(world.revision + 1, LEGACY_VENUE)
  }

  window.Lucky8Property = Object.freeze({ offers, dispatch })
})()

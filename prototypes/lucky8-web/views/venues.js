;(function () {
  'use strict'

  const ERRORS = Object.freeze({
    EMPTY_VAULT: 'In diesem Tresor liegt kein Guthaben zum Abholen.',
    INVALID_VENUE: 'Dieser Betrieb ist nicht mehr verfügbar.',
    STALE_REVISION: 'Der Tresorstand wurde aktualisiert. Prüfe den Betrag und versuche es erneut.',
    BALANCE_LIMIT: 'Dein Spielchip-Guthaben würde zu hoch.',
    SAVE_FAILED: 'Die Abholung wurde nicht gespeichert. Bitte versuche es erneut.',
  })

  function mount(root, { readWorld, dispatch, format }) {
    const panel = document.createElement('section')
    const title = document.createElement('h2')
    title.textContent = 'Betriebstresor'

    const label = document.createElement('label')
    const selection = document.createElement('select')
    label.append('Betrieb ', selection)

    const balance = document.createElement('p')
    const collect = document.createElement('button')
    collect.type = 'button'
    collect.className = 'world-action'
    collect.textContent = 'Chips abholen'

    const status = document.createElement('p')
    status.setAttribute('role', 'status')
    panel.append(title, label, balance, collect, status)
    root.append(panel)

    let world
    let choicesKey
    const selectedVenue = () => world.venues.find(({ id }) => id === selection.value)

    function refresh() {
      world = readWorld()
      const choices = world.venues.map(({ id, name }) => [id, name || id])
      const key = JSON.stringify(choices)
      if (key !== choicesKey) {
        const previous = selection.value
        selection.replaceChildren(...choices.map(([id, name]) => new Option(name, id)))
        if (world.venues.some(({ id }) => id === previous)) selection.value = previous
        choicesKey = key
      }

      const venue = selectedVenue()
      const vault = venue?.vault
      const available = Number.isSafeInteger(vault)
      selection.disabled = !venue
      balance.textContent = available ? `Tresor: ${format(vault)} Spielchips`
        : venue ? 'Tresorstand nicht verfügbar.' : 'Kein Betrieb verfügbar.'
      collect.disabled = !available || vault <= 0
    }

    selection.onchange = () => {
      status.textContent = ''
      refresh()
    }
    collect.onclick = () => {
      const venue = selectedVenue()
      if (!Number.isSafeInteger(venue?.vault) || venue.vault <= 0) return

      const result = dispatch({
        commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        expectedRevision: world.revision,
        type: 'collect',
        payload: { venueId: venue.id },
      })
      if (result.ok || result.error === 'STALE_REVISION' || result.error === 'INVALID_VENUE') refresh()
      const receipt = result.events.find(({ kind, venueId }) => kind === 'collected' && venueId === venue.id)
      status.textContent = result.ok
        ? receipt ? `${format(receipt.amount)} Spielchips abgeholt.` : 'Spielchips abgeholt.'
        : ERRORS[result.error] || 'Die Spielchips konnten nicht abgeholt werden.'
    }

    refresh()
    return {
      refresh,
      dispose() {
        selection.onchange = null
        collect.onclick = null
        panel.remove()
      },
    }
  }

  window.Lucky8Views ||= {}
  window.Lucky8Views.venues = { mount }
})()

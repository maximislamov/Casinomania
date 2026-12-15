;(function () {
  'use strict'

  const COST = 1500000
  const SHIFT_MS = 3500
  const STAFF_LIMIT = 3
  const TIERS = Object.freeze([
    Object.freeze({ level: 0, name: 'Betreiber', guests: 0, capacity: 3 }),
    Object.freeze({ level: 1, name: 'Direktor', guests: 20, capacity: 5 }),
    Object.freeze({ level: 2, name: 'CEO', guests: 60, capacity: 8 }),
  ])
  const PAD_COUNT = TIERS[TIERS.length - 1].capacity
  const MACHINES = Object.freeze({
    slots: Object.freeze({ name: 'Lucky 7', price: 220000, stake: 10000, winRate: 0.25, multiplier: 3, minLevel: 0 }),
    dice: Object.freeze({ name: 'Dice', price: 330000, stake: 15000, winRate: 0.42, multiplier: 2, minLevel: 0 }),
    plinko: Object.freeze({ name: 'Plinko', price: 540000, stake: 25000, winRate: 0.25, multiplier: 3, minLevel: 1 }),
  })
  const PLACEMENT_ERRORS = Object.freeze({
    INVALID_PAD: 'Ung\u00fcltiger Stellplatz.',
    MACHINE_UNAVAILABLE: 'Dieser Automat ist nicht verf\u00fcgbar.',
    PAD_OCCUPIED: 'Der Stellplatz ist bereits belegt.',
    INSUFFICIENT_FUNDS: 'Nicht genug Spielchips.',
  })

  function isMachine(id) {
    return typeof id === 'string' && Object.hasOwn(MACHINES, id)
  }

  function unlocked(id, level) {
    return isMachine(id) && MACHINES[id].minLevel <= level
  }

  function tier(state) {
    for (let i = TIERS.length - 1; i > 0; i--) {
      if (state.guests >= TIERS[i].guests) return TIERS[i]
    }
    return TIERS[0]
  }

  function safeInteger(value) {
    return Number.isSafeInteger(value) ? value : 0
  }

  function normalize(raw) {
    const state = {
      owned: false,
      slots: Array(PAD_COUNT).fill(null),
      staff: 0,
      guests: 0,
      vault: 0,
      lastNet: 0,
    }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !Object.hasOwn(raw, 'owned') || raw.owned !== true) return state

    state.owned = true
    state.staff = Math.min(STAFF_LIMIT, Math.max(0, safeInteger(raw.staff)))
    state.guests = Math.max(0, safeInteger(raw.guests))
    state.vault = safeInteger(raw.vault)
    state.lastNet = safeInteger(raw.lastNet)
    const { capacity, level } = tier(state)
    const savedSlots = raw.slots
    if (Array.isArray(savedSlots)) {
      for (let index = 0; index < capacity; index++) {
        if (!Object.hasOwn(savedSlots, index)) continue
        const id = savedSlots[index]
        if (unlocked(id, level)) state.slots[index] = id
      }
    }
    state.slots[0] ??= 'slots'
    return state
  }

  function hireCost(state) {
    return 130000 + 70000 * state.staff
  }

  function transact(state, balance, action) {
    const fail = (error) => ({ state, balance, error })
    if (!action || typeof action !== 'object' || Array.isArray(action) || !Object.hasOwn(action, 'type')) return fail('Ung\u00fcltige Aktion.')
    if (!Number.isSafeInteger(balance) || balance < 0) return fail('Ung\u00fcltiger Kontostand.')

    const type = action.type
    if (type === 'buy') {
      if (state.owned) return fail('Du besitzt bereits ein Casino.')
      if (balance < COST) return fail('Nicht genug Spielchips.')
      return { state: normalize({ owned: true }), balance: balance - COST, error: null }
    }
    if (!state.owned) return fail('Kaufe zuerst das Casino.')

    switch (type) {
      case 'place': {
        const { capacity, level } = tier(state)
        const { index, machine } = action
        const reject = (code) => ({ ...fail(PLACEMENT_ERRORS[code]), code })
        if (!Object.hasOwn(action, 'index') || !Number.isInteger(index) || index < 0 || index >= capacity) return reject('INVALID_PAD')
        if (!Object.hasOwn(action, 'machine') || !unlocked(machine, level)) return reject('MACHINE_UNAVAILABLE')
        if (state.slots[index] !== null) return reject('PAD_OCCUPIED')
        const { price } = MACHINES[machine]
        if (balance < price) return reject('INSUFFICIENT_FUNDS')

        const slots = state.slots.slice()
        slots[index] = machine
        return { state: { ...state, slots }, balance: balance - price, error: null }
      }
      case 'hire': {
        if (state.staff >= STAFF_LIMIT) return fail('Das Team ist bereits voll.')
        const price = hireCost(state)
        if (balance < price) return fail('Nicht genug Spielchips.')
        return { state: { ...state, staff: state.staff + 1 }, balance: balance - price, error: null }
      }
      case 'collect': {
        if (state.vault <= 0) return fail('Kein Guthaben im Tresor.')
        const nextBalance = balance + state.vault
        if (!Number.isSafeInteger(nextBalance)) return fail('Der Kontostand w\u00e4re zu hoch.')
        return { state: { ...state, vault: 0 }, balance: nextBalance, error: null }
      }
      default:
        return fail('Unbekannte Aktion.')
    }
  }

  function shift(state, rng) {
    const served = []
    if (!state.owned) return { state, served, net: 0 }
    const occupied = []
    state.slots.forEach((id, index) => {
      if (isMachine(id)) occupied.push(index)
    })
    if (occupied.length === 0) return { state, served, net: 0 }

    const count = Math.min(occupied.length, 1 + state.staff)
    const cursor = state.guests % occupied.length
    let net = -900 * (count - 1)
    for (let i = 0; i < count; i++) {
      const index = occupied[(cursor + i) % occupied.length]
      const { stake, winRate, multiplier } = MACHINES[state.slots[index]]
      served.push(index)
      net += rng() < winRate ? stake * (1 - multiplier) : stake
    }

    // Saturate only at the safe-integer limits; ordinary losses remain debt.
    const next = Object.freeze({
      ...state,
      guests: Math.min(Number.MAX_SAFE_INTEGER, state.guests + count),
      vault: Math.max(Number.MIN_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, state.vault + net)),
      lastNet: net,
    })
    return { state: next, served, net }
  }

  window.Lucky8Tycoon = Object.freeze({ COST, SHIFT_MS, STAFF_LIMIT, MACHINES, PLACEMENT_ERRORS, normalize, tier, hireCost, transact, shift })
})()

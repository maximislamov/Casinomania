(() => {
  'use strict'

  const roll = (sample, sides) => 1 + Math.floor(sample * sides)
  const sides = Object.freeze(['Kopf', 'Zahl'])
  const scores = {
    coin(seat, moves, cards, random) {
      const side = seat ? 1 - moves[0] : moves[0]
      const face = roll(random[0], 2) - 1
      return { points: Number(side === face), value: sides[side], detail: 'Wurf · ' + sides[face] }
    },
    duel(seat, moves, cards, random) {
      const a = random[seat * 2]
      const b = random[seat * 2 + 1]
      const dice = [[6, roll(a, 6)], [roll(a, 8), roll(b, 8)], [roll(a, 18)]][moves[seat]]
      const points = dice.reduce((sum, die) => sum + die)
      return { points, value: points, detail: dice.length === 1 ? 'Risiko · W18' : dice.join(' + ') }
    },
    blitz(seat, moves, cards, random) {
      const hand = cards.slice(seat * 2, seat * 2 + 2)
      if (moves[seat]) hand.push(roll(random[seat], 9) + 1)
      const sum = hand.reduce((total, value) => total + value)
      return { points: sum > 21 ? 0 : sum, value: sum, detail: hand.join(' + ') }
    },
    gold(seat, moves, cards, random) {
      const count = moves[seat] + 1
      const trap = random.slice(seat * 5, seat * 5 + count).findIndex(n => n < 0.25)
      const points = trap < 0 ? count : 0
      return { points, value: points + ' Gold', detail: trap < 0 ? 'Alle sicher' : 'Falle in Truhe ' + (trap + 1) }
    },
  }

  function deal(id, random) {
    return id === 'blitz' ? Array.from({ length: 4 }, () => roll(random(), 9) + 1) : []
  }

  function resolve(id, moves, cards, random) {
    const results = [0, 1].map(i => scores[id](i, moves, cards, random))
    const difference = Math.sign(results[0].points - results[1].points)
    const winner = difference === 0 ? -1 : difference > 0 ? 0 : 1
    return { results, winner, multipliers: [1 + difference, 1 - difference] }
  }

  window.Lucky8Duels = Object.freeze({ deal, resolve, sides })
})()

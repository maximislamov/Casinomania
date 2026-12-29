'use strict'

const { copyFileSync, mkdirSync } = require('node:fs')
const { dirname, join, resolve } = require('node:path')

const source = resolve(__dirname, '../../prototypes/lucky8-web')
const target = join(__dirname, 'renderer', 'shared')
const files = [
  'vendor/three.min.js', 'assets/three-license.txt', 'tycoon.js',
  'domain/save.js', 'domain/bar.js', 'domain/property.js', 'domain/operations.js', 'domain/shifts.js',
  'domain/clock.js',
  'domain/duels.js',
  'world.js', 'world.css', 'games/bounce.js', 'games/bounce.css',
  'games/spin.js', 'games/spin.css',
]
for (const file of files) {
  const destination = join(target, file)
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(join(source, file), destination)
}

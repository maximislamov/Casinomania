;(function () {
  'use strict'

  const STATIONS = {
    slots: [0, 4], roulette: [-6, 4], blackjack: [6, 4],
    crash: [-9, 0], plinko: [-4.5, 0], mines: [4.5, 0], dice: [9, 0],
    hilo: [-9, -5], coin: [-4.5, -5], duel: [0, -5], blitz: [4.5, -5], gold: [9, -5],
  }
  const PADS = [[-3.6, 4.1], [3.6, 4.1], [-7.6, 4.1], [7.6, 4.1],
    [-3.6, -3], [3.6, -3], [-7.6, -3], [7.6, -3]]
  const AREAS = {
    street: { code: '01', name: 'Mitternachtsmeile', bounds: [-18.5, 12.2, 0.12, 20.2],
      guide: 'Lucky8 im Norden · Grundstücke 08 und 09 gegenüber',
      hint: 'W / ↑ führt zu Lucky8. S / ↓ führt über die Straße zu Grundstück 08 und weiter westlich zu 09.' },
    casino: { code: '02', name: 'Lucky8 Spielhalle', bounds: [-11.3, 11.3, -7.7, 10.75],
      guide: 'Klassiker vorn · Arcade und Duelle dahinter',
      hint: 'Geh zu einem Tisch oder Automaten, um das Spiel zu öffnen.' },
    owner: { code: '03', name: 'Dein Privatcasino', bounds: [-11.3, 11.3, -7.7, 10.75],
      guide: 'Büro in der Mitte · Stellplätze links und rechts',
      hint: 'Am Büro verwaltest du das Casino. Freie Stellplätze lassen sich bebauen.' },
    bar: { code: '04', name: 'Bar 09', bounds: [-7.6, 7.6, -6.9, 8.4],
      guide: 'Theke hinten · Kasse vorn rechts',
      hint: 'An der Theke bedienst du Gäste. An der Kasse holst du Chips ab und stellst einen Barkeeper ein.' },
  }
  const MILESTONES = [null, { name: 'Direktor', guests: 20 }, { name: 'CEO', guests: 60 }]
  const xzTarget = (key, kind, x, z, labelY) => ({ key, kind, x, z, labelY })
  const ENTRANCE = xzTarget('entrance', 'entrance', 0, 0, 2.35)
  const PLOT_ID = 'plot-08'
  const LEGACY_VENUE_ID = 'club-08'
  const PARCEL = xzTarget(PLOT_ID, 'parcel', 0, 14.2, 1.65)
  const PARCEL_FOOTPRINT = { x: 0, z: 17.15, w: 4.4, d: 4.15 }
  const PARCEL_RETURN = { area: 'street', x: PARCEL.x, z: PARCEL.z - 0.7, facing: 0 }
  const BAR_PARCEL = xzTarget('plot-09', 'bar-parcel', -14.5, 14.2, 1.65)
  const BAR_PARCEL_FOOTPRINT = { x: -14.5, z: 17.15, w: 5, d: 4.15 }
  const BAR_RETURN = { area: 'street', x: BAR_PARCEL.x, z: BAR_PARCEL.z - 0.7, facing: 0 }
  const BUILD_MESSAGES = Object.freeze({
    PLOT_OCCUPIED: 'Dieses Grundstück ist bereits bebaut.',
    INSUFFICIENT_FUNDS: 'Dir fehlen Spielchips für den Bau. Spiele in der Lucky8-Halle, um mehr zu verdienen.',
    STALE_REVISION: 'Das Angebot wurde aktualisiert. Prüfe den Preis und versuche es erneut.',
    SAVE_BLOCKED: 'Der Spielstand ist nicht verfügbar. Bauen ist gesperrt.',
    SAVE_FAILED: 'Der Bau wurde nicht gespeichert. Bitte versuche es erneut.',
  })
  const EXIT = xzTarget('exit', 'exit', 0, 10, 0.72)
  const OFFICE = xzTarget('office', 'office', 0, 1, 2.23)
  const CORNER_TARGETS = [xzTarget('corner-west', 'corner', -11.1, 1.0, 1.0),
    xzTarget('corner-south', 'corner', 9.5, 17.2, 1.0)]
  const BED_TARGET = xzTarget('bed', 'bed', 9.2, -5.6, 1.0)
  const BAR_COUNTER = xzTarget('bar-counter', 'bar-counter', 0, -6.4, 1.5)
  const BAR_TILL = xzTarget('bar-till', 'bar-till', 5.0, 5.2, 1.2)
  const BAR_EXIT = xzTarget('exit', 'exit', 0, 7.4, 0.72)
  const PAD_TARGETS = PADS.map(([x, z], index) => ({ ...xzTarget(`pad-${index + 1}`, 'pad', x, z, 2.1), index }))
  const thresholdFor = (index) => MILESTONES[index < 5 ? 1 : 2]
  const distance = (position, target) => Math.hypot(position.x - target.x, position.z - target.z)
  function canReach(position, target) {
    if (target.kind === 'exit') return position.z >= target.z - 1.95 && Math.abs(position.x - target.x) <= 3
    return distance(position, target) <= (['entrance', 'parcel', 'bar-parcel'].includes(target.kind) ? 1.95 : 2.12)
  }
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const number = new Intl.NumberFormat('de-DE')
  let locationInWorld = { area: 'street', x: 0, z: 7, facing: 0 }
  let preferTextNavigation = false
  let introSeen = false

  // Art direction is shared between the strip, the public floor and the private floor.
  const INK = 0x132126
  const TEAL = 0x225653
  const WINE = 0x552938
  const BRASS = 0xb58a4e
  const WOOD = 0x502f28
  const GOLD = 0xffce82
  const MINT = 0x86ead1
  const ROSE = 0xffa18f
  const TABLES = new Set(['roulette', 'blackjack', 'hilo', 'coin', 'duel', 'blitz'])
  const ACCENTS = { blackjack: MINT, plinko: MINT, hilo: MINT, duel: MINT, crash: ROSE, mines: ROSE, gold: ROSE }
  const hex = (color) => `#${color.toString(16).padStart(6, '0')}`

  function element(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  // All models use this small palette and shared primitives. Static repetitions are
  // instanced per material; each route mount owns and disposes its own GPU resources.
  function makeKit(T, textures) {
    const resources = new Set()
    const keep = (resource) => { resources.add(resource); return resource }
    const geometry = {
      box: keep(new T.BoxGeometry(1, 1, 1)),
      cylinder: keep(new T.CylinderGeometry(0.5, 0.5, 1, 24)),
      hexagon: keep(new T.CylinderGeometry(0.5, 0.5, 1, 6)),
      sphere: keep(new T.SphereGeometry(0.5, 12, 8)),
      gem: keep(new T.OctahedronGeometry(0.5)),
      plane: keep(new T.PlaneGeometry(1, 1)),
      ring: keep(new T.TorusGeometry(0.5, 0.022, 6, 32)),
    }
    const palette = new Map()
    function paint(color, style = 'solid') {
      const key = `${color}-${style}`
      if (!palette.has(key)) {
        const params = { color, roughness: style === 'metal' ? 0.42 : 0.79, metalness: style === 'metal' ? 0.43 : 0.04 }
        if (style === 'lit') Object.assign(params, { emissive: color, emissiveIntensity: 1.04 })
        palette.set(key, keep(new T.MeshStandardMaterial(params)))
      }
      return palette.get(key)
    }
    function group(parent, x = 0, y = 0, z = 0) {
      const node = new T.Group()
      node.position.set(x, y, z)
      if (parent) parent.add(node)
      return node
    }
    function model(parent, shape, material, x, y, z, width, height, depth) {
      const node = new T.Mesh(geometry[shape], typeof material === 'number' ? paint(material) : material)
      node.position.set(x, y, z)
      node.scale.set(width, height, depth)
      parent.add(node)
      return node
    }
    const box = (parent, material, x, y, z, w, h, d) => model(parent, 'box', material, x, y, z, w, h, d)
    function ground(parent, material, x, y, z, w, d) {
      const node = model(parent, 'plane', material, x, y, z, w, d, 1)
      node.rotation.x = -Math.PI / 2
      return node
    }
    function map(key, width, height, draw, params = {}) {
      if (!textures.has(key)) {
        const canvas = element('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas 2D unavailable')
        draw(ctx, width, height)
        const texture = keep(new T.CanvasTexture(canvas))
        texture.colorSpace = T.SRGBColorSpace
        const material = keep(new T.MeshBasicMaterial({ map: texture, ...params }))
        textures.set(key, { material, redraw: () => { draw(ctx, width, height); texture.needsUpdate = true } })
      }
      return textures.get(key).material
    }
    function sign(parent, title, subtitle, tint, x, y, z, w, h) {
      const material = map(`sign:${title}:${subtitle}:${tint}`, 512, 160, (ctx, width, height) => {
        ctx.fillStyle = '#102125'
        ctx.fillRect(0, 0, width, height)
        ctx.strokeStyle = hex(tint)
        ctx.lineWidth = 2
        ctx.strokeRect(7, 7, width - 14, height - 14)
        ctx.strokeStyle = '#977446'
        ctx.strokeRect(13, 13, width - 26, height - 26)
        ctx.fillStyle = hex(tint)
        for (const px of [26, width - 26]) {
          ctx.save()
          ctx.translate(px, height / 2)
          ctx.rotate(Math.PI / 4)
          ctx.fillRect(-4.5, -4.5, 9, 9)
          ctx.restore()
        }
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = '900 70px Archivo, sans-serif'
        ctx.fillStyle = '#fbedd6'
        ctx.fillText(title, width / 2, subtitle ? 70 : 84, width - 84)
        if (subtitle) {
          ctx.font = '800 23px Barlow, sans-serif'
          ctx.fillStyle = hex(tint)
          ctx.fillText(subtitle, width / 2, 119, width - 70)
        }
      })
      return model(parent, 'plane', material, x, y, z, w, h, 1)
    }
    const umbra = map('shadow', 64, 64, (ctx) => {
      const gradient = ctx.createRadialGradient(32, 32, 7, 32, 32, 31)
      gradient.addColorStop(0, '#080b10b8')
      gradient.addColorStop(1, '#080b1000')
      ctx.clearRect(0, 0, 64, 64)
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, 64, 64)
    }, { transparent: true, depthWrite: false })
    const shadow = (parent, x, z, w, d) => ground(parent, umbra, x, 0.043, z, w, d)
    function batch(root) {
      root.updateMatrixWorld(true)
      const buckets = new Map()
      root.traverse((mesh) => {
        if (!mesh.isMesh || mesh.material.transparent) return
        const key = `${mesh.geometry.id}/${mesh.material.id}`
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(mesh)
      })
      const local = root.matrixWorld.clone().invert()
      const matrix = new T.Matrix4()
      for (const meshes of buckets.values()) {
        if (meshes.length < 2) continue
        const instances = new T.InstancedMesh(meshes[0].geometry, meshes[0].material, meshes.length)
        meshes.forEach((mesh, index) => {
          instances.setMatrixAt(index, matrix.multiplyMatrices(local, mesh.matrixWorld))
          mesh.removeFromParent()
        })
        instances.computeBoundingSphere()
        root.add(instances)
        keep(instances)
      }
      return root
    }
    function removeBatch(root) {
      root.removeFromParent()
      root.traverse((mesh) => {
        if (mesh.isInstancedMesh) {
          mesh.dispose()
          resources.delete(mesh)
        }
      })
    }
    return { box, group, model, ground, sign, map, paint, shadow, batch, removeBatch, keep,
      dispose: () => { for (const item of resources) item.dispose(); resources.clear(); textures.clear() } }
  }

  function diamond(kit, parent, material, x, y, z, size, floor = false) {
    const piece = kit.box(parent, material, x, y, z, size, floor ? 0.016 : size, floor ? size : 0.06)
    if (floor) piece.rotation.y = Math.PI / 4
    else piece.rotation.z = Math.PI / 4
    return piece
  }

  function light(T, parent, color, power, distance, x, y, z) {
    const lamp = new T.PointLight(color, power, distance)
    lamp.position.set(x, y, z)
    parent.add(lamp)
  }

  function makeStreet(T, kit, corners = false, bar = false) {
    const { box, model, group, ground, sign, paint, map } = kit
    const fixed = group()
    const brass = paint(BRASS, 'metal')
    const gold = paint(GOLD, 'lit')
    const mint = paint(MINT, 'lit')
    const blockers = []
    const block = (x, z, w, d) => blockers.push({ x, z, w, d })
    const asphalt = map('street-asphalt', 512, 192, (ctx, w, h) => {
      ctx.fillStyle = '#24333d'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = ['#1e2c34', '#30414a', '#46515a'][i % 3]
        ctx.globalAlpha = (i % 7) * 0.044
        ctx.fillRect((i * 1549) % w, (i * 1039 + Math.floor(i / 8)) % h, 2 + i % 5, 1)
      }
      ctx.globalAlpha = 1
    })
    asphalt.map.wrapS = T.RepeatWrapping
    asphalt.map.repeat.x = 62 / 44
    box(fixed, INK, -7, -0.23, 3.5, 66, 0.32, 58)
    ground(fixed, asphalt, -9, -0.081, 8.82, 62, 8.52)
    box(fixed, 0x455459, -9, -0.097, 1.97, 62, 0.17, 5.36)
    box(fixed, 0x75807a, -9, -0.044, 4.63, 62, 0.13, 0.19)
    box(fixed, 0x35474c, -9, -0.075, 14.1, 62, 0.12, 2.1)
    for (let i = -40; i <= 21; i++) {
      box(fixed, 0x34454b, i, -0.005, 1.92, 0.023, 0.015, 5.22)
    }
    for (const z of [0.26, 1.32, 2.38, 3.44, 4.48]) box(fixed, 0x314249, -13.3, -0.004, z, 53.4, 0.015, 0.022)
    for (let i = -16; i <= 8; i++) {
      if (i !== 0) box(fixed, 0xa3936e, i * 2.4, -0.072, 9.26, 1.32, 0.02, 0.055)
    }
    for (let i = -2; i <= 2; i++) box(fixed, 0xa5a291, i * 0.46, -0.071, 8.83, 0.22, 0.02, 8.36)
    for (const side of [-1, 1]) {
      box(fixed, 0x8e7c58, side * 3.22, -0.069, 6.33, 3.24, 0.016, 0.052)
      box(fixed, 0x8e7c58, side * 4.82, -0.069, 5.55, 0.052, 0.016, 1.55)
    }
    for (const z of [0.36, 1.1, 1.84, 2.58, 3.32, 4.06]) {
      box(fixed, WINE, 0, 0.009, z, 2.64, 0.024, 0.7)
      for (const x of [-1.30, 1.30]) box(fixed, brass, x, 0.021, z, 0.031, 0.012, 0.69)
    }
    const skyline = [4.7, 6.3, 3.8, 5.5, 4.1, 6.7, 4.9, 3.7, 6.2, 4.9, 3.6, 5.5, 4.5]
    const tower = (x, z, h, i, south) => {
      const windowsZ = z + (south ? -1.083 : 1.083)
      box(fixed, i % 2 ? 0x1b303d : 0x223747, x, h / 2 - 0.12, z, 2.54, h, 2.15)
      box(fixed, 0x233743, x, h - 0.12, z, 1.9, 0.23, 1.72)
      for (let j = 1; j < h - 0.4; j += 0.55) {
        for (let col = -1; col <= 1; col++) {
          if ((Math.round(j * 19) + col + i) % 4 === 0) {
            box(fixed, (i + col) % 3 === 0 ? 0x61543d : 0x3b6667, x + col * 0.58, j, windowsZ, 0.23, 0.24, 0.016)
          }
        }
      }
    }
    const westTower = (x, z, h, i) => {
      box(fixed, i % 2 ? 0x1b303d : 0x223747, x, h / 2 - 0.12, z, 2.54, h, 2.15)
      box(fixed, 0x233743, x, h - 0.12, z, 1.9, 0.23, 1.72)
      for (let j = 1; j < h - 0.4; j += 0.55) {
        for (let col = -1; col <= 1; col++) {
          if ((Math.round(j * 19) + col + i) % 4 === 0) {
            box(fixed, (i + col) % 3 === 0 ? 0x61543d : 0x3b6667, x + 1.28, j, z + col * 0.58, 0.016, 0.24, 0.23)
          }
        }
      }
    }
    for (const south of [false, true]) {
      for (const [i, height] of skyline.entries()) {
        tower((i - 6) * 2.8, south ? 25 + i % 3 : -13 - i % 3, south ? height * 0.77 : height, i, south)
      }
      for (const [j, height] of [5.9, 4.4, 6.4, 5.3, 6.2, 4.8, 5.6, 4.5].entries()) {
        tower(-19.6 - j * 2.8, south ? 25 + (j + 1) % 3 : -13 - (j + 1) % 3,
          south ? height * 0.77 : height, j + 13, south)
      }
    }
    for (const [k, height] of [5.4, 6.3, 4.5, 5.9, 4.2, 6.0, 5.1, 4.7, 6.5, 5.6, 4.4, 5.2, 6.1].entries()) {
      westTower(-34, -16 + k * 3.33, height, k + 30)
    }
    const night = group()
    const moon = kit.keep(new T.MeshBasicMaterial({ color: 0xffdfaf }))
    model(night, 'sphere', moon, -10.6, 7.35, -20, 1.57, 1.57, 1.57)
    for (let i = 0; i < 25; i++) {
      const size = i % 6 === 0 ? 0.077 : 0.039
      box(night, i % 6 === 0 ? gold : mint, ((i * 463) % 410) / 10 - 20, 4.9 + ((i * 379) % 100) / 19, -22, size, size, size)
    }
    if (corners) {
      for (const [x, z] of [[-11.1, 1.0], [9.5, 17.2]]) {
        const corner = group(fixed, x, 0, z)
        box(corner, 0x8a6f4d, 0, 0.012, 0, 0.86, 0.024, 0.62)
        box(corner, 0x9a7f5c, 0.29, 0.017, 0.34, 0.46, 0.02, 0.3)
        box(corner, 0x4f5b63, -0.12, 0.05, -0.05, 0.72, 0.06, 0.5)
        box(corner, 0x6d7f88, -0.11, 0.087, -0.05, 0.62, 0.035, 0.42)
        box(corner, 0x7a6244, 0.44, 0.13, -0.18, 0.3, 0.26, 0.3)
        kit.shadow(corner, 0, 0, 1.4, 1)
      }
    }

    function facade(x, w, h, trim) {
      box(fixed, 0x244048, x, h / 2, -2.58, w, h, 4)
      box(fixed, 0x182930, x, 0.39, -0.52, w + 0.15, 0.78, 0.12)
      for (const y of [0.75, h - 0.36, h - 0.05]) box(fixed, brass, x, y, -0.49, w + 0.21, 0.071, 0.25)
      for (const side of [-1, 1]) {
        const lx = x + side * (w / 2 - 0.22)
        box(fixed, TEAL, lx, h / 2, -0.43, 0.42, h, 0.24)
        for (const offset of [-0.11, 0.11]) box(fixed, brass, lx + offset, h / 2, -0.29, 0.035, h, 0.071)
        box(fixed, trim, lx, h / 2, -0.246, 0.044, h - 0.5, 0.05)
        box(fixed, brass, lx, 0.19, -0.23, 0.49, 0.38, 0.19)
      }
      block(x, -2.5, w, 4.26)
    }
    function door(x, width, tint) {
      box(fixed, brass, x, 1.23, -0.45, width + 0.16, 2.47, 0.16)
      box(fixed, INK, x, 1.18, -0.35, width, 2.35, 0.09)
      for (const side of [-1, 1]) {
        box(fixed, 0x2d5755, x + side * width * 0.247, 1.23, -0.29, width * 0.447, 2.10, 0.048)
        box(fixed, 0x437c76, x + side * width * 0.247, 1.42, -0.26, width * 0.38, 1.61, 0.022)
        box(fixed, brass, x + side * width * 0.075, 1.05, -0.21, 0.045, 0.36, 0.083)
        diamond(kit, fixed, tint, x + side * width * 0.247, 1.57, -0.23, 0.135)
      }
    }
    facade(0, 8.7, 4.56, gold)
    for (const side of [-1, 1]) {
      const x = side * 2.94
      box(fixed, brass, x, 1.74, -0.477, 1.64, 2.25, 0.22)
      box(fixed, 0x24575b, x, 1.74, -0.337, 1.51, 2.12, 0.071)
      box(fixed, mint, x, 2.72, -0.29, 1.46, 0.029, 0.023)
      for (const offset of [-0.47, 0, 0.47]) box(fixed, brass, x + offset, 1.74, -0.28, 0.034, 2.12, 0.043)
      diamond(kit, fixed, brass, x, 1.79, -0.23, 0.36)
      diamond(kit, fixed, mint, x, 1.79, -0.185, 0.23)
    }
    door(0, 2.26, gold)
    box(fixed, TEAL, 0, 4.57, -0.67, 6.21, 1.12, 0.64)
    box(fixed, brass, 0, 5.16, -0.6, 4.55, 0.16, 0.65)
    box(fixed, TEAL, 0, 5.30, -0.58, 2.48, 0.19, 0.55)
    diamond(kit, fixed, brass, 0, 5.46, -0.26, 0.64)
    diamond(kit, fixed, gold, 0, 5.46, -0.216, 0.37)
    box(fixed, brass, 0, 4.29, -0.13, 6.45, 1.72, 0.43)
    sign(fixed, 'LUCKY8', 'CASINO  ·  SPIELHALLE', GOLD, 0, 4.29, 0.098, 6.29, 1.56)
    box(fixed, WINE, 0, 2.99, 0.62, 5.09, 0.48, 2.44)
    box(fixed, brass, 0, 3.21, 1.84, 5.13, 0.14, 0.17)
    box(fixed, gold, 0, 2.79, 1.84, 5.07, 0.066, 0.16)
    for (let i = -10; i <= 10; i++) model(fixed, 'sphere', gold, i * 0.221, 2.99, 1.895, 0.099, 0.099, 0.099)
    for (const x of [-1.53, 1.53]) {
      model(fixed, 'cylinder', brass, x, 0.75, 1.7, 0.12, 1.5, 0.12)
      model(fixed, 'cylinder', INK, x, 0.045, 1.7, 0.37, 0.09, 0.37)
      model(fixed, 'sphere', gold, x, 1.52, 1.7, 0.18, 0.18, 0.18)
      block(x, 1.7, 0.3, 0.3)
    }
    light(T, fixed, GOLD, 25, 8, 0, 2.54, 1.8)

    facade(7, 4.4, 3.64, mint)
    door(7, 1.57, mint)
    sign(fixed, 'ARKADEN', '', MINT, 7, 2.98, -0.229, 3.35, 0.88)
    facade(-7.65, 5.17, 3.81, mint)
    sign(fixed, 'NACHTLINIE', 'L O U N G E', MINT, -7.65, 2.96, -0.318, 3.91, 1.04)
    box(fixed, 0x284e53, -7.65, 1.44, -0.41, 4.12, 1.73, 0.13)
    for (let i = -3; i <= 3; i++) {
      box(fixed, brass, -7.65 + i * 0.57, 1.44, -0.33, 0.066, 1.77, 0.076)
      box(fixed, i % 2 ? gold : mint, -7.65 + i * 0.57 + 0.14, 1.05, -0.31, 0.22, 0.061, 0.09)
    }
    facade(11.55, 3.72, 4.32, gold)
    sign(fixed, 'MEILE', 'MITTERNACHT', GOLD, 11.55, 3.42, -0.31, 2.8, 1.16)
    facade(-13.6, 4.7, 3.9, mint)
    door(-13.6, 1.5, mint)
    sign(fixed, 'TAVERNE', 'FRISCHE KÜCHE', MINT, -13.6, 3.05, -0.32, 3.6, 0.95)
    facade(-18.5, 4.1, 3.5, gold)
    door(-18.5, 1.45, gold)
    sign(fixed, 'BARON', 'NACHTKELLER', GOLD, -18.5, 2.78, -0.31, 3.3, 0.92)

    for (const x of [-16.55, -10.35, -4.55, 4.65, 10.43]) {
      const z = 4.18
      model(fixed, 'cylinder', INK, x, 0.135, z, 0.40, 0.27, 0.40)
      model(fixed, 'cylinder', brass, x, 1.3, z, 0.103, 2.56, 0.103)
      box(fixed, INK, x, 2.56, z + 0.22, 0.13, 0.12, 0.58)
      box(fixed, INK, x, 2.53, z + 0.51, 0.43, 0.17, 0.42)
      box(fixed, gold, x, 2.43, z + 0.51, 0.32, 0.065, 0.33)
      block(x, z, 0.44, 0.44)
    }
    // A stationary cab defines the curbside drop-off, clear of the entrance approach.
    const taxi = group(fixed, -5.65, 0, 6.56)
    kit.shadow(taxi, 0, 0, 4.7, 2.4)
    box(taxi, INK, 0, 0.38, 0, 3.68, 0.42, 1.67)
    box(taxi, 0xa97743, 0, 0.67, 0, 3.81, 0.44, 1.61)
    box(taxi, INK, -0.25, 1, 0, 1.92, 0.45, 1.43)
    box(taxi, 0x416a70, -0.26, 1.04, 0, 1.78, 0.38, 1.44)
    box(taxi, 0xa97743, -0.25, 1.27, 0, 1.65, 0.12, 1.5)
    box(taxi, gold, -0.24, 1.38, 0, 0.59, 0.16, 0.32)
    for (const side of [-1, 1]) {
      box(taxi, gold, 1.94, 0.69, side * 0.53, 0.05, 0.13, 0.26)
      box(taxi, paint(ROSE, 'lit'), -1.94, 0.69, side * 0.53, 0.05, 0.1, 0.23)
      box(taxi, INK, -0.24, 1.04, side * 0.734, 0.076, 0.43, 0.042)
      for (const x of [-1.22, 1.18]) {
        model(taxi, 'cylinder', INK, x, 0.32, side * 0.73, 0.62, 0.27, 0.62).rotation.x = Math.PI / 2
        model(taxi, 'cylinder', brass, x, 0.32, side * 0.88, 0.33, 0.041, 0.33).rotation.x = Math.PI / 2
      }
    }
    block(-5.65, 6.56, 4, 1.8)

    const { x, z, w, d } = PARCEL_FOOTPRINT
    const front = z - d / 2
    block(x, z, w, d)
    box(fixed, 0x455459, x, -0.092, z, 6.1, 0.18, 5.94)
    box(fixed, 0x75807a, -13.25, -0.045, 13.04, 53.5, 0.13, 0.19)
    box(fixed, WINE, x, 0.007, 14, 1.92, 0.022, 1.94)
    if (bar) {
      const bx = BAR_PARCEL_FOOTPRINT.x
      const bz = BAR_PARCEL_FOOTPRINT.z
      block(bx, bz, BAR_PARCEL_FOOTPRINT.w, BAR_PARCEL_FOOTPRINT.d)
      box(fixed, 0x455459, bx, -0.092, bz, 6.5, 0.18, 5.94)
      box(fixed, WINE, bx, 0.007, 14, 1.92, 0.022, 1.94)
    }
    kit.batch(fixed)

    const vacant = group()
    box(vacant, 0x263e3a, x, 0.015, z, w, 0.04, d)
    for (const edge of [front, z + d / 2]) {
      box(vacant, brass, x, 0.41, edge, w, 0.07, 0.08)
      for (const post of [-1, 0, 1]) box(vacant, TEAL, x + post * w / 2, 0.39, edge, 0.12, 0.78, 0.12)
    }
    for (const side of [-1, 1]) box(vacant, brass, x + side * w / 2, 0.41, z, 0.08, 0.07, d)
    sign(vacant, 'GRUNDSTÜCK 08', 'FREIE BAUFLÄCHE', MINT, x, 0.82, front - 0.06, 2.48, 0.68).rotation.y = Math.PI

    const club = group()
    box(club, 0x244048, x, 1.59, z, w, 3.18, d)
    box(club, brass, x, 3.16, z, w + 0.12, 0.13, d + 0.12)
    box(club, TEAL, x, 3.24, z, w + 0.06, 0.06, d + 0.06)
    box(club, brass, x, 1.08, front - 0.03, 1.57, 2.16, 0.12)
    box(club, INK, x, 1.08, front - 0.11, 1.42, 2.05, 0.075)
    for (const side of [-1, 1]) {
      box(club, TEAL, x + side * 0.37, 1.08, front - 0.16, 0.67, 1.98, 0.06)
      box(club, brass, x + side * 0.13, 1.04, front - 0.203, 0.047, 0.31, 0.06)
      box(club, brass, x + side * 1.8, 1.58, front - 0.07, 0.11, 2.85, 0.16)
      box(club, mint, x + side * 1.8, 1.76, front - 0.16, 0.071, 0.93, 0.05)
    }
    const clubSign = sign(club, 'CLUB 08', 'DEIN PRIVATCASINO', MINT, x, 2.67, front - 0.115, 3.19, 0.84)
    const occupiedSign = sign(club, 'GRUNDSTÜCK 08', 'BELEGT', MINT, x, 2.67, front - 0.115, 3.19, 0.84)
    clubSign.rotation.y = occupiedSign.rotation.y = Math.PI
    let vacantBar
    let barBuilding
    let barSign
    let barOccupied
    if (bar) {
      const { x: bx, z: bz, w: bw, d: bd } = BAR_PARCEL_FOOTPRINT
      const bFront = bz - bd / 2
      vacantBar = group()
      box(vacantBar, 0x3a2c26, bx, 0.015, bz, bw, 0.04, bd)
      for (const edge of [bFront, bz + bd / 2]) {
        box(vacantBar, brass, bx, 0.41, edge, bw, 0.07, 0.08)
        for (const post of [-1, 0, 1]) box(vacantBar, WINE, bx + post * bw / 2, 0.39, edge, 0.12, 0.78, 0.12)
      }
      for (const side of [-1, 1]) box(vacantBar, brass, bx + side * bw / 2, 0.41, bz, 0.08, 0.07, bd)
      sign(vacantBar, 'GRUNDSTÜCK 09', 'FREIE BAUFLÄCHE', ROSE, bx, 0.82, bFront - 0.06, 2.48, 0.68).rotation.y = Math.PI

      barBuilding = group()
      box(barBuilding, 0x3a2a24, bx, 1.42, bz, bw, 2.84, bd)
      box(barBuilding, brass, bx, 2.86, bz, bw + 0.12, 0.13, bd + 0.12)
      box(barBuilding, WINE, bx, 2.94, bz, bw + 0.06, 0.06, bd + 0.06)
      box(barBuilding, brass, bx, 1.0, bFront - 0.03, 1.57, 2.0, 0.12)
      box(barBuilding, INK, bx, 1.0, bFront - 0.11, 1.42, 1.9, 0.075)
      for (const side of [-1, 1]) {
        box(barBuilding, WINE, bx + side * 0.37, 1.0, bFront - 0.16, 0.67, 1.82, 0.06)
        box(barBuilding, brass, bx + side * 0.13, 0.96, bFront - 0.203, 0.047, 0.31, 0.06)
        box(barBuilding, brass, bx + side * 1.95, 1.5, bFront - 0.07, 0.11, 2.7, 0.16)
        box(barBuilding, ROSE, bx + side * 1.95, 1.68, bFront - 0.16, 0.071, 0.9, 0.05)
      }
      for (const side of [-1, 1]) {
        const barrel = group(barBuilding, bx + side * (bw / 2 - 0.55), 0, bFront - 0.75)
        model(barrel, 'cylinder', 0x4a332a, 0, 0.42, 0, 0.62, 0.84, 0.62)
        model(barrel, 'cylinder', brass, 0, 0.2, 0, 0.66, 0.07, 0.66)
        model(barrel, 'cylinder', brass, 0, 0.64, 0, 0.66, 0.07, 0.66)
      }
      barSign = sign(barBuilding, 'BAR 09', 'DEINE BAR', ROSE, bx, 2.5, bFront - 0.115, 3.19, 0.84)
      barOccupied = sign(barBuilding, 'GRUNDSTÜCK 09', 'BELEGT', ROSE, bx, 2.5, bFront - 0.115, 3.19, 0.84)
      barSign.rotation.y = barOccupied.rotation.y = Math.PI
    }
    fixed.add(kit.batch(vacant), kit.batch(club), kit.batch(night),
      ...(vacantBar ? [kit.batch(vacantBar)] : []), ...(barBuilding ? [kit.batch(barBuilding)] : []))
    const barrels = [-1, 1].map((side) => ({ x: BAR_PARCEL_FOOTPRINT.x + side * (BAR_PARCEL_FOOTPRINT.w / 2 - 0.55),
      z: BAR_PARCEL_FOOTPRINT.z - BAR_PARCEL_FOOTPRINT.d / 2 - 0.75, w: 0.62, d: 0.62 }))
    return { group: fixed, blockers, solids: () => barBuilding?.visible ? barrels : [], update(venueId, plot) {
      vacant.visible = venueId === null
      club.visible = venueId !== null
      clubSign.visible = venueId === LEGACY_VENUE_ID
      occupiedSign.visible = !clubSign.visible
      if (vacantBar && barBuilding) {
        vacantBar.visible = plot == null
        barBuilding.visible = plot != null
        barSign.visible = plot === 'bar-09'
        barOccupied.visible = plot != null && plot !== 'bar-09'
      }
    }, setNight(visible) {
      night.visible = visible
    } }
  }

  function carpet(kit) {
    return kit.map('salon-carpet', 768, 768, (ctx, w, h) => {
      ctx.fillStyle = '#451f2d'
      ctx.fillRect(0, 0, w, h)
      for (let y = 8; y < h; y += 32) {
        for (let x = 8; x < w; x += 32) {
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(Math.PI / 4)
          ctx.strokeStyle = '#643241'
          ctx.strokeRect(-9, -9, 18, 18)
          ctx.strokeStyle = '#793e48'
          ctx.strokeRect(-4, -4, 8, 8)
          ctx.fillStyle = '#9c5a50'
          ctx.fillRect(-1, -1, 2, 2)
          ctx.restore()
        }
      }
      ctx.strokeStyle = '#997347'
      ctx.lineWidth = 1.5
      ctx.strokeRect(7, 7, w - 14, h - 14)
      ctx.strokeRect(14, 14, w - 28, h - 28)
    })
  }

  function screen(kit, id, accent) {
    return kit.map(`screen:${id}`, 256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#0f252a'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = hex(accent)
      ctx.lineWidth = 3
      ctx.strokeRect(6, 6, w - 12, h - 12)
      ctx.fillStyle = hex(accent)
      ctx.strokeStyle = hex(accent)
      if (id === 'slots') {
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = '900 58px Archivo, sans-serif'
        for (let i = 0; i < 3; i++) {
          const x = 26 + i * 71
          ctx.fillStyle = '#fae9bb'
          ctx.fillRect(x, 49, 62, 94)
          ctx.fillStyle = '#963d42'
          ctx.fillText('7', x + 31, 104)
        }
      } else if (id === 'plinko') {
        for (let row = 0; row < 5; row++) {
          for (let i = 0; i <= row; i++) {
            ctx.beginPath()
            ctx.arc(128 + (i - row / 2) * 33, 38 + row * 25, 4, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        for (let i = 0; i < 5; i++) ctx.fillRect(40 + i * 36, 155, 31, 14)
      } else if (id === 'crash') {
        ctx.beginPath()
        ctx.moveTo(28, 147)
        ctx.bezierCurveTo(92, 153, 145, 112, 212, 43)
        ctx.lineWidth = 7
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(187, 43); ctx.lineTo(221, 32); ctx.lineTo(211, 68); ctx.fill()
        ctx.fillRect(25, 158, 191, 2)
      } else {
        for (let i = 0; i < 12; i++) {
          const x = 48 + i % 4 * 53
          const y = 48 + Math.floor(i / 4) * 47
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(Math.PI / 4)
          if ((i + id.length) % 3 === 0) ctx.fillRect(-11, -11, 22, 22)
          else ctx.strokeRect(-10, -10, 20, 20)
          ctx.restore()
        }
      }
    })
  }

  function station(kit, parent, x, z, id, name) {
    const { group, model, box, shadow, sign, paint } = kit
    const accent = ACCENTS[id] || GOLD
    const brass = paint(BRASS, 'metal')
    const lamp = paint(accent, 'lit')
    const item = group(parent, x, 0, z)
    if (TABLES.has(id)) {
      shadow(item, 0, 0, 3.27, 2.53)
      model(item, 'cylinder', INK, 0, 0.12, 0, 1.92, 0.24, 1.39)
      model(item, 'cylinder', WOOD, 0, 0.54, 0, 1.94, 0.71, 1.45)
      model(item, 'cylinder', brass, 0, 0.94, 0, 2.73, 0.19, 1.84)
      model(item, 'cylinder', id === 'coin' ? WINE : TEAL, 0, 1.041, 0, 2.56, 0.065, 1.67)
      model(item, 'ring', brass, 0, 1.083, 0, 2.35, 1.44, 0.28).rotation.x = -Math.PI / 2
      for (const col of [-1, 1]) {
        model(item, 'cylinder', brass, col * 0.88, 1.1, 0.22, 0.18, 0.08, 0.18)
        model(item, 'cylinder', lamp, col * 0.88, 1.15, 0.22, 0.145, 0.039, 0.145)
      }
      if (id === 'roulette' || id === 'coin') {
        model(item, 'cylinder', WOOD, 0, 1.126, -0.03, 1.17, 0.12, 1.10)
        model(item, 'cylinder', brass, 0, 1.201, -0.03, 1.05, 0.043, 0.99)
        model(item, 'cylinder', WINE, 0, 1.231, -0.03, 0.91, 0.036, 0.86)
        model(item, 'sphere', lamp, 0.13, 1.286, -0.25, 0.079, 0.079, 0.079)
        for (let i = 0; i < 12; i++) {
          const r = i * Math.PI / 6
          box(item, i % 2 ? 0xf7d898 : INK, 0.39 * Math.cos(r), 1.255, -0.03 + 0.37 * Math.sin(r), 0.086, 0.032, 0.086)
        }
      } else if (id === 'duel') {
        for (const sx of [-1, 1]) box(item, 0xf5dfa9, sx * 0.21, 1.185, 0, 0.232, 0.231, 0.232).rotation.y = sx * 0.45
      } else {
        for (let i = 0; i < 3; i++) {
          const card = group(item, (i - 1) * 0.245, 1.09, 0.06)
          card.rotation.y = (i - 1) * 0.19
          box(card, 0xf4dec3, 0, 0, 0, 0.225, 0.025, 0.329)
          diamond(kit, card, i % 2 ? WINE : INK, 0, 0.017, 0, 0.064, true)
        }
      }
      for (const sx of [-1, 1]) box(item, brass, sx * 0.76, 1.47, -0.58, 0.048, 0.85, 0.048)
      box(item, INK, 0, 1.9, -0.58, 1.86, 0.53, 0.13)
      sign(item, name, '', accent, 0, 1.9, -0.506, 1.82, 0.49)
      return { x, z, w: 2.65, d: 1.7 }
    }
    shadow(item, 0, 0, 2.35, 2)
    const enamel = id === 'slots' ? WINE : id === 'mines' || id === 'gold' ? WOOD : TEAL
    box(item, INK, 0, 0.104, 0, 1.57, 0.21, 1.15)
    box(item, brass, 0, 0.23, 0, 1.39, 0.09, 0.99)
    box(item, enamel, 0, 0.68, -0.05, 1.29, 0.92, 0.88)
    box(item, INK, 0, 0.58, 0.412, 0.9, 0.53, 0.069)
    diamond(kit, item, brass, 0, 0.59, 0.463, 0.155)
    box(item, brass, 0, 1.055, 0.143, 1.47, 0.174, 0.91)
    box(item, INK, 0, 1.14, 0.273, 1.34, 0.052, 0.57)
    for (const bx of [-0.35, -0.17, 0.26]) model(item, 'cylinder', bx > 0 ? lamp : brass, bx, 1.18, 0.38, bx > 0 ? 0.19 : 0.101, 0.045, bx > 0 ? 0.19 : 0.101)
    box(item, enamel, 0, 1.62, -0.16, 1.3, 1.05, 0.7)
    box(item, INK, 0, 1.585, 0.215, 1.145, 0.779, 0.11)
    model(item, 'plane', screen(kit, id, accent), 0, 1.585, 0.279, 1.062, 0.716, 1)
    for (const sx of [-1, 1]) box(item, lamp, sx * 0.62, 1.606, 0.219, 0.04, 0.79, 0.09)
    box(item, brass, 0, 2.17, -0.12, 1.52, 0.45, 0.73)
    sign(item, name, '', accent, 0, 2.17, 0.259, 1.455, 0.385)
    box(item, lamp, 0, 2.423, -0.105, 1.28, 0.067, 0.45)
    if (id === 'slots') {
      box(item, brass, 0.78, 1.25, 0.01, 0.055, 0.47, 0.063).rotation.z = -0.37
      model(item, 'sphere', paint(ROSE, 'lit'), 0.865, 1.47, 0.01, 0.17, 0.17, 0.17)
    }
    if (id === 'dice' || id === 'mines' || id === 'gold') {
      const die = group(item, 0, 2.64, -0.10)
      die.rotation.set(0.18, 0.51, 0.17)
      if (id === 'dice') {
        box(die, 0xf5dfb1, 0, 0, 0, 0.365, 0.365, 0.365)
        for (const n of [-1, 0, 1]) model(die, 'sphere', INK, n * 0.098, n * 0.098, 0.181, 0.051, 0.051, 0.034)
      } else model(die, 'gem', lamp, 0, 0, 0, 0.5, 0.47, 0.5)
    }
    return { x, z, w: 1.63, d: 1.2 }
  }

  function character(kit, outfit, isPlayer = false) {
    const { group, model, box, paint, shadow } = kit
    const root = group()
    shadow(root, 0, 0, isPlayer ? 1.43 : 1.05, 1.04)
    if (isPlayer) model(root, 'ring', paint(MINT, 'lit'), 0, 0.052, 0, 1.07, 0.89, 0.33).rotation.x = -Math.PI / 2
    const body = group(root)
    const [coat, cap, scarf, skin] = outfit
    const pants = 0x19242b
    box(body, coat, 0, 1.038, 0, 0.56, 0.64, 0.343)
    box(body, coat, 0, 1.303, 0, 0.626, 0.174, 0.348)
    box(body, scarf, 0, 1.36, 0, 0.484, 0.117, 0.364)
    box(body, scarf, 0.136, 1.227, 0.19, 0.088, 0.27, 0.052)
    box(body, BRASS, 0, 0.973, 0.189, 0.48, 0.041, 0.055)
    if (isPlayer) diamond(kit, body, paint(GOLD, 'lit'), -0.061, 1.186, 0.185, 0.1)
    box(body, skin, 0, 1.533, -0.02, 0.33, 0.326, 0.302)
    box(body, skin, 0, 1.525, -0.184, 0.105, 0.087, 0.077)
    box(body, cap, 0, 1.713, -0.018, 0.408, 0.156, 0.355)
    box(body, cap, 0, 1.65, -0.145, 0.436, 0.064, 0.384)
    box(body, BRASS, 0, 1.669, 0.165, 0.273, 0.035, 0.026)
    for (const sx of [-1, 1]) box(body, skin, sx * 0.179, 1.521, -0.01, 0.062, 0.083, 0.073)
    const limbs = [-1, 1].map((sx) => {
      const arm = group(body, sx * 0.357, 1.295, 0)
      box(arm, coat, 0, -0.199, 0, 0.161, 0.42, 0.164)
      box(arm, skin, 0, -0.435, -0.006, 0.126, 0.13, 0.145)
      const leg = group(body, sx * 0.136, 0.778, 0)
      box(leg, coat, 0, -0.108, 0.073, 0.245, 0.32, 0.242)
      box(leg, pants, 0, -0.418, 0, 0.168, 0.59, 0.18)
      box(leg, 0x382826, 0, -0.703, -0.052, 0.211, 0.129, 0.315)
      return { arm, leg }
    })
    let phase = 0
    let swing = 0
    return { root, animate(dt, moving, reduced) {
      if (moving) phase += dt * 12
      swing += ((moving && !reduced ? 1 : 0) - swing) * Math.min(1, dt * 15)
      body.position.y = Math.abs(Math.cos(phase)) * swing * 0.055
      limbs.forEach(({ arm, leg }, i) => {
        const stride = Math.sin(phase) * swing * (i ? 1 : -1)
        leg.rotation.x = stride * 0.59
        arm.rotation.x = -stride * 0.5
      })
    } }
  }

  const STAFF = [0x315e61, 0x5b342c, 0xd4a96c, 0xc58868]
  const VISITORS = [
    [0x865644, 0x3d2520, 0x97beb1, 0xe6b28e],
    [0x606853, 0x374247, 0xc6a46c, 0x965f4a],
    [0x654557, 0x463452, 0xbb9961, 0xdfaa80],
    [0x42726c, 0x293e40, 0xb77967, 0xb87f60],
  ]

  function walkPath(actor, points, travel, dt, reduced, faceEnd = 0) {
    let remaining = travel
    for (let i = 1; i < points.length; i++) {
      const [x0, z0] = points[i - 1]
      const [x1, z1] = points[i]
      const dx = x1 - x0
      const dz = z1 - z0
      const length = Math.hypot(dx, dz)
      if (remaining < length) {
        actor.root.position.set(x0 + dx * remaining / length, 0, z0 + dz * remaining / length)
        actor.root.rotation.y = Math.atan2(-dx, -dz)
        actor.animate(dt, true, reduced)
        return
      }
      remaining -= length
    }
    const [x, z] = points[points.length - 1]
    actor.root.position.set(x, 0, z)
    actor.root.rotation.y = faceEnd
    actor.animate(dt, false, reduced)
  }

  function makeInterior(T, kit, area, games) {
    const { box, model, group, ground, sign, paint } = kit
    const owner = area === 'owner'
    const fixed = group()
    const brass = paint(BRASS, 'metal')
    const gold = paint(GOLD, 'lit')
    const mint = paint(MINT, 'lit')
    const blockers = []
    const block = (x, z, w, d) => blockers.push({ x, z, w, d })
    box(fixed, owner ? 0x2c3938 : 0x302f37, 0, -0.17, 1.2, 24.8, 0.33, 22.05)
    ground(fixed, carpet(kit), 0, 0.001, 0.98, 21.88, 18.54)
    box(fixed, owner ? 0x35615a : 0x653843, 0, 0.01, 3.13, 2.69, 0.02, 14.14)
    for (const x of [-1.325, 1.325]) box(fixed, brass, x, 0.026, 3.13, 0.033, 0.021, 14.14)
    for (const z of [-3.65, -1, 1.65, 4.28, 6.94, 9.59]) {
      diamond(kit, fixed, brass, 0, 0.035, z, 0.31, true)
      diamond(kit, fixed, owner ? TEAL : WINE, 0, 0.047, z, 0.21, true)
    }
    for (const z of [2.23, -2.38]) {
      for (const x of [-6.22, 6.22]) box(fixed, brass, x, 0.006, z, 9.5, 0.014, 0.047)
    }
    box(fixed, 0x2b484a, 0, 1.93, -8.38, 24.1, 3.86, 0.57)
    box(fixed, WOOD, 0, 0.49, -8.04, 24.1, 0.98, 0.19)
    for (const y of [0.97, 3.3, 3.64]) box(fixed, brass, 0, y, -8.012, 24.2, 0.071, 0.105)
    for (const side of [-1, 1]) {
      box(fixed, 0x263d42, side * 11.91, 1.16, -0.64, 0.52, 2.31, 15.43)
      box(fixed, WOOD, side * 11.615, 0.46, -0.64, 0.151, 0.91, 15.43)
      box(fixed, brass, side * 11.60, 0.93, -0.64, 0.151, 0.07, 15.43)
      for (let z = -7.13; z < 7.12; z += 2.12) {
        box(fixed, brass, side * 11.58, 1.2, z, 0.159, 2.37, 0.095)
        box(fixed, mint, side * 11.49, 1.68, z, 0.13, 0.52, 0.14)
      }
    }
    for (let x = -10.6; x <= 10.61; x += 2.12) {
      box(fixed, TEAL, x, 2.12, -7.99, 0.68, 2.96, 0.16)
      for (const r of [-0.18, 0.18]) box(fixed, brass, x + r, 2.2, -7.88, 0.043, 2.61, 0.08)
      diamond(kit, fixed, brass, x, 2.15, -7.86, 0.32)
      diamond(kit, fixed, x > 0 ? mint : gold, x, 2.15, -7.82, 0.14)
    }
    box(fixed, brass, 0, 3.33, -7.8, 7.06, 1.45, 0.32)
    sign(fixed, owner ? 'CLUB 08' : 'LUCKY8', owner ? 'P R I V A T C A S I N O' : 'S P I E L H A L L E',
      owner ? MINT : GOLD, 0, 3.33, -7.63, 6.95, 1.34)
    // Layered wall lights read like cut brass fans, without obscuring the floor.
    for (const x of [-8.4, 8.4]) {
      for (let step = 1; step <= 4; step++) {
        box(fixed, step % 2 ? brass : TEAL, x, 3.12 + step * 0.18, -7.76, 2.67 - step * 0.49, 0.19, 0.31)
      }
      diamond(kit, fixed, gold, x, 4.07, -7.62, 0.22)
    }
    for (const [x, z] of [[-10.75, 7.55], [10.75, 7.55], [-10.64, -3.04], [10.64, -3.04]]) {
      const column = group(fixed, x, 0, z)
      model(column, 'hexagon', INK, 0, 0.16, 0, 0.76, 0.32, 0.76)
      model(column, 'hexagon', WOOD, 0, 0.61, 0, 0.6, 0.77, 0.6)
      model(column, 'hexagon', brass, 0, 1.02, 0, 0.64, 0.098, 0.64)
      model(column, 'hexagon', mint, 0, 1.22, 0, 0.32, 0.34, 0.32)
      model(column, 'hexagon', brass, 0, 1.43, 0, 0.53, 0.12, 0.53)
      block(x, z, 0.61, 0.61)
    }
    // Outbound threshold stays visible from both the aisle and the entrance.
    box(fixed, INK, 0, 0.018, 10.32, 2.85, 0.046, 0.89)
    box(fixed, mint, 0, 0.045, 10.72, 2.75, 0.017, 0.08)
    const exitPlate = sign(fixed, 'AUSGANG', '', MINT, 0, 0.05, 10.23, 2.44, 0.72)
    exitPlate.rotation.x = -Math.PI / 2
    light(T, fixed, GOLD, 29, 11, -5, 4.9, 2.55)
    light(T, fixed, MINT, 32, 11, 5.6, 4.7, -3.4)
    if (!owner) {
      for (const game of games) {
        const [x, z] = STATIONS[game.id]
        blockers.push(station(kit, fixed, x, z, game.id, game.name))
      }
      kit.batch(fixed)
      const extras = [
        { actor: character(kit, VISITORS[0]), path: [[2.63, 7.7], [2.63, 2.18], [6.7, 2.18], [2.63, 2.18], [2.63, 7.7]], length: 19.18 },
        { actor: character(kit, VISITORS[1]), path: [[-8.1, -2.25], [-2.17, -2.25], [-2.17, 2.06], [-2.17, -2.25], [-8.1, -2.25]], length: 20.48 },
      ]
      extras.forEach(({ actor }) => fixed.add(actor.root))
      return { group: fixed, blockers, tick(dt, time, reduced) {
        extras.forEach(({ actor, path, length }, i) => {
          walkPath(actor, path, reduced ? 0 : (time * 1.38 + i * 4.2) % length, dt, reduced)
        })
      } }
    }

    const reception = group(fixed, 0, 0, 1)
    kit.shadow(reception, 0, 0, 3.58, 1.82)
    box(reception, WOOD, 0, 0.51, 0, 2.73, 1.02, 1.16)
    box(reception, brass, 0, 1.055, 0, 2.94, 0.17, 1.32)
    box(reception, TEAL, 0, 1.158, 0, 2.81, 0.072, 1.20)
    sign(reception, 'BÜRO', 'KASSE  ·  TEAM', GOLD, 0, 0.64, 0.595, 1.81, 0.59)
    for (const x of [-1.15, 1.15]) diamond(kit, reception, brass, x, 0.64, 0.62, 0.17)
    box(reception, 0xe5c8a1, 0.55, 1.21, 0.08, 0.42, 0.037, 0.29).rotation.y = 0.13
    model(reception, 'cylinder', brass, -1, 1.22, 0.28, 0.26, 0.069, 0.26)
    model(reception, 'sphere', gold, -1, 1.283, 0.28, 0.184, 0.15, 0.184)
    block(0, 1, 2.87, 1.32)
    kit.batch(fixed)
    const padRoot = group(fixed)
    const staffRoot = group(fixed)
    const guestRoot = group(fixed)
    const pads = new Array(PADS.length)
    const staff = []
    const guests = new Array(PADS.length)

    const bedGroup = group()
    {
      const frame = group(bedGroup, 9.2, 0, -5.6)
      box(frame, WOOD, 0, 0.11, 0, 1.12, 0.22, 1.96)
      box(frame, WOOD, 0, 0.4, -0.98, 1.12, 0.8, 0.08)
      box(frame, 0xcfc6b4, 0, 0.29, 0, 0.98, 0.16, 1.8)
      box(frame, 0xe7dfd0, 0, 0.4, -0.68, 0.62, 0.13, 0.4)
      box(frame, TEAL, 0, 0.38, 0.28, 1.0, 0.09, 1.02)
      box(frame, brass, 0, 0.41, 0.28, 1.02, 0.02, 0.1)
      kit.shadow(frame, 0, 0.12, 1.7, 1.2)
    }
    bedGroup.visible = false
    fixed.add(kit.batch(bedGroup))

    function update(state, tier, bed) {
      bedGroup.visible = !!bed
      PADS.forEach(([x, z], index) => {
        const machine = state.slots[index]
        const locked = index >= tier.capacity
        const key = machine || (locked ? 'locked' : 'empty')
        if (pads[index]?.key === key) return
        if (pads[index]) {
          kit.removeBatch(pads[index].model)
          pads[index].pulse.removeFromParent()
        }
        const local = group()
        const edge = machine ? brass : locked ? paint(0x675758) : mint
        box(local, edge, x, 0.027, z, 2.81, 0.051, 2.16)
        box(local, locked ? 0x36353e : TEAL, x, 0.05, z, 2.66, 0.047, 2.01)
        for (const sx of [-1, 1]) {
          box(local, edge, x + sx * 1.288, 0.083, z, 0.036, 0.012, 1.91)
        }
        const marker = sign(local, String(index + 1).padStart(2, '0'),
          machine ? 'IN BETRIEB' : locked ? thresholdFor(index).name.toUpperCase() : 'FREI',
          locked ? 0xc6aea9 : MINT, x, 0.079, z + 0.71, 1.30, 0.54)
        marker.rotation.x = -Math.PI / 2
        const game = games.find((item) => item.id === machine)
        const collider = machine ? station(kit, local, x, z, machine, game?.name || machine) : null
        if (locked) {
          diamond(kit, local, paint(0x8f7377), x, 0.087, z - 0.23, 0.35, true)
          diamond(kit, local, paint(0x51474d), x, 0.099, z - 0.23, 0.19, true)
        } else if (!machine) diamond(kit, local, mint, x, 0.094, z - 0.18, 0.24, true)
        padRoot.add(kit.batch(local))
        const pulse = model(padRoot, 'ring', gold, x, 0.104, z, 2.9, 2.3, 0.36)
        pulse.rotation.x = -Math.PI / 2
        pulse.visible = false
        pads[index] = { key, model: local, collider, pulse, at: -Infinity }
      })
      while (staff.length > state.staff) staff.pop().root.removeFromParent()
      while (staff.length < state.staff) {
        const actor = character(kit, STAFF)
        const positions = [[1.04, -0.22, Math.PI], [-6.28, 5.8, -0.86], [6.23, -1.53, 0.49]]
        const [x, z, facing] = positions[staff.length]
        actor.root.position.set(x, 0, z)
        actor.root.rotation.y = facing
        staff.push(actor)
        staffRoot.add(actor.root)
      }
    }

    function shift(served, time) {
      for (const index of served) {
        const pad = pads[index]
        if (!pad?.collider) continue
        pad.at = time
        if (!guests[index]) {
          const actor = character(kit, VISITORS[index % VISITORS.length])
          const [x, z] = PADS[index]
          const aisle = Math.sign(x) * 1.95
          const path = z > 0
            ? [[aisle, 9.45], [aisle, 6.36], [x, 6.36], [x, z + 1.32]]
            : [[aisle, 9.45], [aisle, z + 1.65], [x, z + 1.65], [x, z + 1.32]]
          guests[index] = { actor, path, at: -Infinity }
          guestRoot.add(actor.root)
        }
        const guest = guests[index]
        if (time - guest.at >= 4.85 || !Number.isFinite(guest.at)) guest.at = time
      }
    }

    const bedSolid = [{ x: BED_TARGET.x, z: BED_TARGET.z, w: 1.12, d: 1.96 }]
    return { group: fixed, blockers, pads, solids: () => bedGroup.visible ? bedSolid : [], update, shift, tick(dt, time, reduced) {
      pads.forEach((pad) => {
        const age = time - pad.at
        pad.pulse.visible = age >= 0 && age < 2.4
        const size = 1 + (reduced ? 0 : Math.sin(age * 5) * 0.045)
        if (pad.pulse.visible) pad.pulse.scale.set(2.9 * size, 2.3 * size, 0.36)
      })
      guests.forEach(({ actor, path, at }) => {
        actor.root.visible = time - at < 4.85
        if (actor.root.visible) walkPath(actor, path, reduced ? Infinity : (time - at) * 4.8, dt, reduced)
      })
    } }
  }

  function makeBar(T, kit) {
    const { box, model, group, ground, sign, paint } = kit
    const fixed = group()
    const brass = paint(BRASS, 'metal')
    const rose = paint(ROSE, 'lit')
    const blockers = []
    const block = (x, z, w, d) => blockers.push({ x, z, w, d })
    const boards = kit.map('bar-floor', 512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#4e382a'
      ctx.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 42) {
        ctx.fillStyle = '#5b412f'
        ctx.fillRect(0, y, w, 36)
        ctx.fillStyle = '#3c2a1f'
        ctx.fillRect(0, y + 36, w, 3)
        for (let i = 0; i < 26; i++) {
          ctx.fillStyle = '#6a4c37'
          ctx.globalAlpha = (i % 5) * 0.05
          ctx.fillRect((i * 197 + y) % w, y + (i * 31) % 34, 30 + i % 60, 1)
        }
      }
      ctx.globalAlpha = 1
    })
    box(fixed, 0x2c201a, 0, -0.17, 0.75, 16.6, 0.33, 15.5)
    ground(fixed, boards, 0, 0.001, 0.75, 15.7, 14.6)
    box(fixed, WINE, 0, 1.9, -7.3, 16.6, 3.8, 0.5)
    box(fixed, WOOD, 0, 0.5, -7.02, 16.6, 1.0, 0.14)
    for (const y of [1.05, 3.35]) box(fixed, brass, 0, y, -7.0, 16.7, 0.07, 0.1)
    for (const side of [-1, 1]) {
      box(fixed, WINE, side * 8.15, 1.9, 0.75, 0.5, 3.8, 15.5)
      box(fixed, WOOD, side * 7.92, 0.5, 0.75, 0.14, 1.0, 15.5)
      for (const y of [1.05, 3.35]) box(fixed, brass, side * 7.9, y, 0.75, 0.1, 0.07, 15.6)
    }
    box(fixed, 0x2b1a20, 0, 3.05, -7.02, 7.4, 1.15, 0.18)
    sign(fixed, 'BAR 09', 'BIER  ·  WEIN  ·  LIMONADE', ROSE, 0, 3.05, -6.92, 7.2, 1.0)
    box(fixed, WOOD, 0, 1.72, -6.88, 12.4, 0.08, 0.5)
    for (const y of [1.98, 2.42]) box(fixed, WOOD, 0, y, -6.9, 12.4, 0.06, 0.4)
    const bottleColors = [0x7a2e35, 0x2e4a3a, 0x3a3f5e, 0x6b4a22, 0x50303c]
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 14; i++) {
        const bx = -5.6 + i * 0.86 + (row % 2) * 0.2
        const by = row ? 2.62 : 2.16
        model(fixed, 'cylinder', bottleColors[(i + row * 2) % bottleColors.length], bx, by, -6.86, 0.16, 0.3, 0.16)
        model(fixed, 'cylinder', brass, bx, by + 0.19, -6.86, 0.07, 0.08, 0.07)
      }
    }
    const counter = group(fixed, 0, 0, -3.7)
    kit.shadow(counter, 0, 0, 8.1, 1.9)
    box(counter, WOOD, 0, 0.5, 0, 7.4, 1.0, 1.25)
    box(counter, WINE, 0, 0.52, 0.645, 7.0, 0.82, 0.05)
    box(counter, brass, 0, 1.02, 0, 7.7, 0.09, 1.45)
    box(counter, brass, 0, 0.16, 0.68, 7.5, 0.07, 0.06)
    for (const sx of [-1, 1]) diamond(kit, counter, rose, sx * 3.1, 0.66, 0.68, 0.22)
    block(0, -3.7, 7.8, 1.5)
    const till = group(fixed, 5.9, 0, 4.9)
    kit.shadow(till, 0, 0, 1.7, 1.1)
    box(till, WOOD, 0, 0.42, 0, 1.5, 0.84, 0.95)
    box(till, brass, 0, 0.87, 0, 1.6, 0.07, 1.05)
    box(till, INK, -0.15, 1.06, -0.1, 0.5, 0.36, 0.4)
    box(till, 0x1d3a3d, -0.15, 1.06, 0.115, 0.42, 0.28, 0.03)
    model(till, 'cylinder', brass, 0.42, 0.98, 0.18, 0.16, 0.14, 0.16)
    block(5.9, 4.9, 1.7, 1.1)
    for (const sx of [-2.3, 2.3]) {
      const stool = group(fixed, sx, 0, -2.2)
      model(stool, 'cylinder', WINE, 0, 0.62, 0, 0.56, 0.09, 0.56)
      model(stool, 'cylinder', brass, 0, 0.28, 0, 0.09, 0.56, 0.09)
      model(stool, 'cylinder', INK, 0, 0.03, 0, 0.3, 0.06, 0.3)
      block(sx, -2.2, 0.6, 0.6)
    }
    for (const [tx, tz] of [[-6.9, 2.0], [-6.9, -1.0], [6.9, 2.0], [6.9, -1.0]]) {
      const table = group(fixed, tx, 0, tz)
      kit.shadow(table, 0, 0, 1.6, 1.6)
      model(table, 'cylinder', WOOD, 0, 0.7, 0, 1.5, 0.07, 1.5)
      model(table, 'cylinder', brass, 0, 0.34, 0, 0.14, 0.68, 0.14)
      model(table, 'cylinder', INK, 0, 0.03, 0, 0.5, 0.06, 0.5)
      for (const [cx, cz] of [[-0.42, -0.42], [0.42, 0.42]]) model(table, 'cylinder', brass, cx, 0.82, cz, 0.09, 0.12, 0.09)
      block(tx, tz, 1.7, 1.7)
    }
    for (const [bx2, bz2] of [[-6.8, -6.3], [6.8, -6.3]]) {
      const barrel = group(fixed, bx2, 0, bz2)
      kit.shadow(barrel, 0, 0, 1.1, 1.1)
      model(barrel, 'cylinder', 0x4a332a, 0, 0.42, 0, 0.78, 0.84, 0.78)
      model(barrel, 'cylinder', brass, 0, 0.2, 0, 0.82, 0.07, 0.82)
      model(barrel, 'cylinder', brass, 0, 0.64, 0, 0.82, 0.07, 0.82)
      block(bx2, bz2, 0.9, 0.9)
    }
    box(fixed, INK, 0, 0.018, 7.85, 2.85, 0.046, 0.89)
    box(fixed, rose, 0, 0.045, 8.25, 2.75, 0.017, 0.08)
    const exitPlate = sign(fixed, 'AUSGANG', '', ROSE, 0, 0.05, 7.76, 2.44, 0.72)
    exitPlate.rotation.x = -Math.PI / 2
    light(T, fixed, GOLD, 36, 13, -4, 4.7, 1)
    light(T, fixed, ROSE, 30, 13, 4, 4.5, -2)
    light(T, fixed, GOLD, 26, 12, 4.8, 4.6, 4.6)
    kit.batch(fixed)
    const actorRoot = group(fixed)
    const guest = character(kit, VISITORS[2])
    guest.root.position.set(0, 0, -2.15)
    guest.root.visible = false
    actorRoot.add(guest.root)
    const barkeeper = character(kit, STAFF)
    barkeeper.root.position.set(-2.8, 0, -5.1)
    barkeeper.root.rotation.y = Math.PI
    barkeeper.root.visible = false
    actorRoot.add(barkeeper.root)
    const solids = () => [guest, barkeeper].filter(({ root }) => root.visible)
      .map(({ root }) => ({ x: root.position.x, z: root.position.z, w: 0.6, d: 0.6 }))
    return { group: fixed, blockers, solids, update(state, tier, bed, barState) {
      guest.root.visible = !!barState?.order
      barkeeper.root.visible = !!barState?.bartender
    }, tick(dt, time, reduced) {
      guest.animate(dt, false, reduced)
      barkeeper.animate(dt, false, reduced)
    } }
  }

  function createView(stage, games, corners = false) {
    const T = window.THREE
    if (!T?.WebGLRenderer) return null
    let renderer
    let kit
    try {
      renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
      renderer.outputColorSpace = T.SRGBColorSpace
      renderer.toneMapping = T.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.12
      renderer.domElement.className = 'world-canvas'
      renderer.domElement.setAttribute('aria-hidden', 'true')
      const scene = new T.Scene()
      const camera = new T.PerspectiveCamera(51, 1, 0.12, 68)
      const look = new T.Vector3()
      const projection = new T.Vector3()
      const textures = new Map()
      kit = makeKit(T, textures)
      const hemi = new T.HemisphereLight(0xc0d9df, 0x654450, 1.62)
      scene.add(hemi)
      const key = new T.DirectionalLight(0xffe2b1, 2.04)
      key.position.set(-5, 9, 7)
      scene.add(key)
      const fill = new T.DirectionalLight(0x8edbdb, 0.82)
      fill.position.set(5, 7, -6)
      scene.add(fill)
      const nightSky = new T.Color(0x172a39)
      const daySky = new T.Color(0x8fb7c9)
      const sky = new T.Color()
      let daylight = 0
      function applyDaylight() {
        const strength = area === 'street' ? daylight : 0
        if (strength > 0) {
          sky.copy(nightSky).lerp(daySky, strength)
          scene.background.copy(sky)
          scene.fog.color.copy(sky)
        }
        areas.street?.setNight?.(strength < 0.35)
        renderer.toneMappingExposure = 1.12 + 0.58 * strength
        hemi.intensity = 1.62 + 1.38 * strength
        key.intensity = 2.04 + 1.56 * strength
        fill.intensity = 0.82
      }
      const avatar = character(kit, [0x214b4b, 0x203735, 0x924d4b, 0xd9a17b], true)
      scene.add(avatar.root)
      const areas = {}
      let area
      let world
      let dead = false
      let width = 1
      let height = 1
      let pixelRatio = 0
      stage.prepend(renderer.domElement)
      if (document.fonts) {
        Promise.allSettled([document.fonts.load('900 24px Archivo'), document.fonts.load('800 24px Barlow')])
          .then(() => { if (!dead) for (const texture of textures.values()) texture.redraw() })
      }
      function follow(position, dt, snap) {
        const narrow = camera.aspect < 1.37
        // Orbit to the street side of the south facade, so the doorway and
        // avatar stay visible. Movement remains aligned to the street.
        const crossing = area === 'street' ? clamp((position.z - 8) / 4, 0, 1) : 0
        const angle = Math.PI * crossing * crossing * (3 - 2 * crossing)
        const side = Math.sin(angle)
        const depth = Math.cos(angle)
        const y = area === 'street' ? 5.85 + crossing * 0.6 : 6.53
        const offset = narrow ? 7.48 : 8.02
        const rate = snap ? 1 : 1 - Math.exp(-dt * 8.7)
        camera.position.x += (position.x + 0.13 + side * offset - camera.position.x) * rate
        camera.position.y += (y - camera.position.y) * rate
        camera.position.z += (position.z + depth * offset - camera.position.z) * rate
        look.x += (position.x + (area === 'street' ? 0.25 : 0) - side * 2.85 - look.x) * rate
        look.y += ((area === 'street' ? 1.48 : 0.94) - look.y) * rate
        look.z += (position.z - depth * 2.85 - look.z) * rate
        camera.lookAt(look)
      }
      return {
        canvas: renderer.domElement,
        enter(position, state, tier, venueId, bed, bar) {
          if (world) scene.remove(world.group)
          area = position.area
          world = areas[area] ||= area === 'street' ? makeStreet(T, kit, corners, !!bar)
            : area === 'bar' ? makeBar(T, kit) : makeInterior(T, kit, area, games)
          if (area === 'street') world.update(venueId, bar?.plot)
          else world.update?.(state, tier, bed, bar?.state)
          scene.background = new T.Color(area === 'street' ? 0x172a39 : 0x17242a)
          scene.fog = new T.Fog(scene.background, area === 'street' ? 18 : 20, area === 'street' ? 46 : 49)
          scene.add(world.group)
          applyDaylight()
          avatar.root.position.set(position.x, 0, position.z)
          avatar.root.rotation.y = position.facing
          follow(position, 0, true)
        },
        refresh(state, tier, venueId, bed, bar) {
          areas.street?.update(venueId, bar?.plot)
          areas.owner?.update(state, tier, bed)
          areas.bar?.update(state, tier, bed, bar?.state)
          applyDaylight()
        },
        setDaylight(amount) {
          daylight = amount
          applyDaylight()
        },
        shift(served) { if (area === 'owner') world.shift(served, performance.now() / 1000) },
        resize(position) {
          const nextWidth = stage.clientWidth
          const nextHeight = stage.clientHeight
          const nextRatio = clamp(window.devicePixelRatio || 1, 1, 1.55)
          if (!nextWidth || !nextHeight || (nextWidth === width && nextHeight === height && nextRatio === pixelRatio)) return
          width = nextWidth
          height = nextHeight
          pixelRatio = nextRatio
          camera.aspect = width / height
          camera.fov = camera.aspect < 1.37 ? 59 : 49
          camera.updateProjectionMatrix()
          renderer.setPixelRatio(pixelRatio)
          renderer.setSize(width, height, false)
          follow(position, 0, true)
        },
        clear(x, z, origin) {
          const radius = 0.30
          const [minX, maxX, minZ, maxZ] = AREAS[area].bounds
          if (x < minX || x > maxX || z < minZ || z > maxZ) return false
          const touches = (block, appeared) => {
            if (!block) return false
            const inside = (px, pz) => Math.abs(px - block.x) < block.w / 2 + radius
              && Math.abs(pz - block.z) < block.d / 2 + radius
            if (!inside(x, z)) return false
            // You can step off a pad even if a machine was installed under your feet.
            return !inside(origin.x, origin.z) || !appeared && distance({ x, z }, block) <= distance(origin, block)
          }
          return !world.blockers.some((block) => touches(block))
            && !world.solids?.().some((block) => touches(block, true)) && !world.pads?.some((pad) => touches(pad.collider))
        },
        frame(position, dt, time, moving, reduced) {
          avatar.root.position.set(position.x, 0, position.z)
          const turn = position.facing - avatar.root.rotation.y
          avatar.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (reduced ? 1 : Math.min(dt * 16, 1))
          avatar.animate(dt, moving, reduced)
          world.tick?.(dt, time, reduced)
          follow(position, dt, reduced)
          renderer.render(scene, camera)
        },
        project(x, y, z) {
          projection.set(x, y, z).project(camera)
          if (projection.z < -1 || projection.z > 1) return null
          return [(projection.x * 0.5 + 0.5) * width, (0.5 - projection.y * 0.5) * height, width, height]
        },
        dispose() {
          dead = true
          kit.dispose()
          renderer.dispose()
          renderer.forceContextLoss()
          scene.clear()
          renderer.domElement.remove()
        },
      }
    } catch {
      renderer?.dispose()
      renderer?.forceContextLoss()
      renderer?.domElement.remove()
      kit?.dispose()
      return null
    }
  }

  function mount(root, options) {
    const focusOnEntry = document.activeElement?.dataset.page === 'world'
    const { tycoon, format } = options
    const games = options.games.filter((game) => Object.hasOwn(STATIONS, game.id))
    const duelCount = games.filter((game) => game.usesDuelChips).length
    const regularCount = games.length - duelCount
    const entranceDetail = [
      regularCount === 1 ? `${games.find((game) => !game.usesDuelChips).name} mit Spielchips`
        : regularCount > 0 ? `${regularCount} Spiele mit Spielchips` : '',
      duelCount > 0 ? `${duelCount} ${duelCount === 1 ? 'Duell' : 'Duelle'} mit Duellchips` : '',
    ].filter(Boolean).join(' · ')
    const catalog = new Map(games.map((game) => [game.id, game]))
    const publicTargets = games.map((game) => xzTarget(game.id, 'game', ...STATIONS[game.id], TABLES.has(game.id) ? 2.24 : 2.82))
    const playersChips = (value) => `${format(value)} Chips`
    const signed = (value) => `${value > 0 ? '+' : ''}${format(value)}`
    let snapshot = options.read()
    let rank = tycoon.tier(snapshot.tycoon)
    // The pre-M1 host still exposes the original license action.
    const usesBuildContract = typeof options.readWorld === 'function' && typeof options.dispatch === 'function'
    let construction = options.readWorld?.()
    const parcelVenueId = () => construction
      ? construction.plots.find(({ id }) => id === PLOT_ID)?.venueId ?? null
      : snapshot.tycoon.owned ? LEGACY_VENUE_ID : null
    const canEnterClub = () => parcelVenueId() === LEGACY_VENUE_ID
    const buildOffer = () => {
      if (parcelVenueId() !== null) return null
      if (usesBuildContract) {
        return construction.offers?.find(({ type, targetId, kind }) => type === 'build' && targetId === PLOT_ID && kind === 'casino')
      }
      const enabled = snapshot.balance >= tycoon.COST
      return { price: tycoon.COST, enabled, reason: enabled ? null : 'INSUFFICIENT_FUNDS' }
    }
    const buildHint = (offer) => {
      if (offer?.reason === 'INSUFFICIENT_FUNDS' && Number.isFinite(offer.price) && offer.price > snapshot.balance) {
        return `Dir fehlen ${playersChips(offer.price - snapshot.balance)} für den Bau. Spiele in der Lucky8-Halle, um mehr zu verdienen.`
      }
      return BUILD_MESSAGES[offer?.reason] || 'Kein Bauangebot verfügbar.'
    }
    const barBuildHint = (offer) => {
      if (offer?.reason === 'INSUFFICIENT_FUNDS' && Number.isFinite(offer.price) && offer.price > snapshot.balance) {
        return `Dir fehlen ${playersChips(offer.price - snapshot.balance)} für die Bar.`
      }
      return BUILD_MESSAGES[offer?.reason] || 'Kein Bauangebot verfügbar.'
    }
    const clock = options.clock === true ? window.Lucky8Clock : null
    const clockState = () => clock ? clock.normalize(construction?.clock) : null
    const bedOwned = () => clock !== null
      && construction?.venues?.find(({ id }) => id === LEGACY_VENUE_ID)?.bed === true
    const bar = options.bar === true ? window.Lucky8Bar : null
    const barState = () => bar ? construction?.bar ?? null : null
    const barPlot = () => bar
      ? construction?.plots?.find(({ id }) => id === bar.PLOT)?.venueId ?? null : undefined
    const barOwned = () => barState() !== null
    const barOffer = () => bar
      ? construction?.offers?.find(({ type, targetId, kind }) => type === 'build' && targetId === bar.PLOT && kind === 'bar')
      : null
    const barInfo = () => bar ? { plot: barPlot(), state: barState() } : null
    function daylightAmount() {
      const state = clockState()
      if (!state || state.phase === 'night') return 0
      const p = clamp(state.elapsedMs / clock.DAY_MS, 0, 1)
      if (p < 0.12) return 0.55 + 0.45 * (p / 0.12)
      if (p <= 0.68) return 1
      const t = (p - 0.68) / 0.32
      return 1 - t * t * (3 - 2 * t)
    }
    let position = { ...locationInWorld }
    const displacedOwner = () => position.area === 'owner' && (!canEnterClub() || position.venueId !== parcelVenueId())
    const displacedBar = () => position.area === 'bar' && !barOwned()
    if (displacedOwner()) position = { ...PARCEL_RETURN }
    if (displacedBar()) position = { ...BAR_RETURN }

    const section = element('section', 'world-shell')
    section.id = 'lucky-world'
    section.setAttribute('aria-labelledby', 'lucky-world-title')
    section.classList.toggle('world-immersive', options.immersive === true)
    const header = element('header', 'world-heading')
    const headingText = element('div', 'world-heading-copy')
    const kicker = element('p', 'world-kicker', 'LUCKY8 / NACHTSCHICHT')
    const title = element('h1', '', AREAS[position.area].name)
    title.id = 'lucky-world-title'
    const guide = element('p', 'world-guide')
    const clockLine = element('p', 'world-clock')
    clockLine.hidden = !clock
    headingText.append(kicker, title, guide, clockLine)
    const modeButton = options.allowTextNavigation
      ? actionButton('', toggleView, false)
      : null
    if (modeButton) {
      modeButton.classList.add('world-view-mode')
      headingText.append(modeButton)
    }
    const wallet = element('div', 'world-wallet')
    const chip = element('span', 'world-chip', '8')
    chip.setAttribute('aria-hidden', 'true')
    const walletCopy = element('div')
    const walletLabel = element('span', 'world-small', 'Spielchips')
    const walletValue = element('strong')
    walletCopy.append(walletLabel, walletValue)
    wallet.append(chip, walletCopy)
    header.append(headingText, wallet)

    const stage = element('div', 'world-stage')
    stage.tabIndex = 0
    stage.setAttribute('role', 'region')
    stage.setAttribute('aria-label', 'Begehbare Lucky8-Spielwelt')
    stage.setAttribute('aria-describedby', 'lucky-world-instructions')
    const stageBadge = element('div', 'world-stage-badge')
    stageBadge.setAttribute('aria-hidden', 'true')
    const stageCode = element('strong')
    const stageMode = element('span', '', '3D')
    stageBadge.append(stageCode, stageMode)
    const labels = element('div', 'world-markers')
    labels.setAttribute('aria-hidden', 'true')
    stage.append(stageBadge, labels)

    const command = element('div', 'world-command')
    const controls = element('div', 'world-controls')
    const pad = element('div', 'world-dpad')
    pad.setAttribute('role', 'group')
    pad.setAttribute('aria-label', 'Laufen')
    const help = element('div', 'world-help')
    const helpTitle = element('strong', '', 'Steuerung')
    const instructions = element('p', '', 'WASD oder Pfeiltasten zum Laufen, E zum Interagieren. Auf Touch: Pfeile gedrückt halten.')
    instructions.id = 'lucky-world-instructions'
    const keysText = element('p', 'world-keys')
    keysText.setAttribute('aria-hidden', 'true')
    keysText.append(element('kbd', '', 'WASD'), element('kbd', '', '↑ ← ↓ →'), element('span', '', 'laufen'))
    const touchText = element('p', 'world-touch-hint', 'Pfeile gedrückt halten')
    touchText.setAttribute('aria-hidden', 'true')
    help.append(helpTitle, instructions, keysText, touchText)
    controls.append(pad, help)
    const prompt = element('div', 'world-prompt')
    const promptCopy = element('div', 'world-prompt-copy')
    const promptTitle = element('strong')
    const promptText = element('p')
    promptCopy.append(promptTitle, promptText)
    const interaction = element('button', 'world-interact')
    interaction.type = 'button'
    interaction.dataset.worldInteract = ''
    interaction.setAttribute('aria-keyshortcuts', 'E')
    const interactionKey = element('kbd', '', 'E')
    interactionKey.setAttribute('aria-hidden', 'true')
    const interactionText = element('span', '', 'Interagieren')
    interaction.append(interactionKey, interactionText)
    prompt.append(promptCopy, interaction)
    command.append(controls, prompt)

    const progressBox = element('div', 'world-progress')
    const progressCopy = element('div', 'world-progress-copy')
    const progressKicker = element('p', 'world-small', 'DEIN CASINO')
    const progressTitle = element('strong')
    const progressText = element('p')
    progressCopy.append(progressKicker, progressTitle, progressText)
    const progressMeter = element('div', 'world-progress-meter')
    const meterLabel = element('p')
    const meter = element('progress')
    meter.setAttribute('aria-label', 'Fortschritt zum nächsten Meilenstein')
    const meterDetail = element('p', 'world-meter-detail')
    progressMeter.append(meterLabel, meter, meterDetail)
    progressBox.append(progressCopy, progressMeter)
    const status = element('p', 'world-feedback')
    status.setAttribute('role', 'status')
    status.hidden = true

    const fallback = element('section', 'world-fallback')
    fallback.hidden = true
    const fallbackTitle = element('h2', '', 'Die Meile zu Fuß – ohne 3D')
    fallbackTitle.tabIndex = -1
    const fallbackText = element('p', '', 'Die 3D-Ansicht ist nicht verfügbar. Öffne Türen, Spiele und Stellplätze direkt in dieser Liste.')
    const unavailableText = fallbackText.textContent
    const fallbackList = element('ul', 'world-fallback-list')
    fallback.append(fallbackTitle, fallbackText, fallbackList)

    const intro = options.immersive ? element('section', 'world-intro') : null
    if (intro) {
      intro.hidden = true
      intro.setAttribute('aria-labelledby', 'lucky-world-intro-title')
      const introTitle = element('h2', '', 'So steuerst du')
      introTitle.id = 'lucky-world-intro-title'
      const list = element('dl')
      for (const [keys, text, kind] of [
        [['W', 'A', 'S', 'D'], 'Laufen, auch mit den Pfeiltasten', 'world-intro-keys'],
        [['↑', '←', '↓', '→'], 'Laufen: Pfeile unten links gedrückt halten', 'world-intro-touch'],
        [['E'], 'Türen, Spiele und Kassen benutzen, sobald unten ein Hinweis erscheint'],
        [['Esc'], 'Fenster schließen'],
        [['H'], 'Diese Steuerung wieder anzeigen'],
      ]) {
        const row = element('div', kind)
        const term = element('dt')
        term.append(...keys.map((key) => element('kbd', '', key)))
        row.append(term, element('dd', '', text))
        list.append(row)
      }
      intro.append(introTitle, list, actionButton('Los geht’s', dismissIntro))
    }

    const panel = element('dialog', 'world-panel')
    panel.setAttribute('aria-labelledby', 'lucky-world-panel-title')
    const panelHeader = element('div', 'world-panel-head')
    const panelHeading = element('h2')
    panelHeading.id = 'lucky-world-panel-title'
    const panelKicker = element('p', 'world-small')
    const panelHeadingBlock = element('div')
    panelHeadingBlock.append(panelKicker, panelHeading)
    const close = element('button', 'world-close', '×')
    close.type = 'button'
    close.setAttribute('aria-label', 'Schließen')
    panelHeader.append(panelHeadingBlock, close)
    const panelContent = element('div', 'world-panel-content')
    const panelFeedback = element('p', 'world-panel-feedback')
    panelFeedback.setAttribute('role', 'status')
    panelFeedback.hidden = true
    panel.append(panelHeader, panelContent, panelFeedback)
    section.append(header, stage, command, fallback, status, progressBox, ...(intro ? [intro] : []), panel)
    root.replaceChildren(section)

    const directions = [
      ['up', '↑', 'Vorwärts'], ['left', '←', 'Links'], ['down', '↓', 'Rückwärts'], ['right', '→', 'Rechts'],
    ]
    const keyDirection = new Map([['w', 'up'], ['arrowup', 'up'], ['a', 'left'], ['arrowleft', 'left'],
      ['s', 'down'], ['arrowdown', 'down'], ['d', 'right'], ['arrowright', 'right']])
    const movement = new Map()
    const pointers = new Map()
    const buttons = new Map()
    const teardown = []
    const on = (target, name, fn) => {
      target.addEventListener(name, fn)
      teardown.push(() => target.removeEventListener(name, fn))
    }
    let disposed = false
    const prefersText = () => options.allowTextNavigation && preferTextNavigation
    let view = prefersText() ? null : createView(stage, games, !!clock)
    let removalFromView
    let resizeObserver
    let animation = 0
    let lastFrame = 0
    let currentTargets = []
    let markers = []
    let promptKey
    let fallbackKey
    let panelState
    let updatePanel
    let returnFocus
    let returnFocusKey
    let recentPads = ''
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')

    function note(message, tone = '') {
      status.hidden = !message
      status.dataset.tone = tone
      status.textContent = message || ''
    }

    function feedback(message, tone = '') {
      panelFeedback.hidden = !message
      panelFeedback.dataset.tone = tone
      panelFeedback.textContent = message || ''
    }

    function showIntro() {
      if (!intro || !view) return
      intro.hidden = false
      intro.querySelector('button').focus({ preventScroll: true })
    }

    function dismissIntro() {
      if (!intro || intro.hidden) return
      introSeen = true
      const focused = intro.contains(document.activeElement)
      intro.hidden = true
      if (focused && view) stage.focus({ preventScroll: true })
    }

    function actionButton(text, callback, strong = true) {
      const button = element('button', strong ? 'world-action' : 'world-action world-action-secondary', text)
      button.type = 'button'
      button.addEventListener('click', callback)
      return button
    }

    function targetInfo(target) {
      const state = snapshot.tycoon
      switch (target.kind) {
        case 'entrance': return { label: 'Lucky8', title: 'Lucky8 Spielhalle', caption: 'Lucky8 betreten',
          detail: entranceDetail, tint: GOLD }
        case 'parcel': {
          const venueId = parcelVenueId()
          if (venueId === LEGACY_VENUE_ID) {
            return { label: 'Club 08', title: 'Dein Privatcasino', caption: 'Privatcasino betreten', detail: 'Bereit für deine nächste Schicht', tint: MINT }
          }
          if (venueId !== null) {
            return { label: 'Grundstück 08', title: 'Grundstück belegt',
              detail: 'Für diesen Betrieb ist hier kein Innenraum zugänglich.', tint: MINT, locked: true }
          }
          const offer = buildOffer()
          return { label: 'Grundstück 08', title: 'Freie Baufläche', caption: 'Bauangebot ansehen',
            detail: offer?.price != null ? `${playersChips(offer.price)} · Lucky 7 inklusive` : 'Kein Bauangebot verfügbar',
            tint: MINT }
        }
        case 'bar-parcel': {
          const venueId = barPlot()
          if (venueId === bar.VENUE) {
            return { label: 'Bar 09', title: 'Deine Bar', caption: 'Bar betreten',
              detail: 'Theke, Kasse und Barkeeper', tint: ROSE }
          }
          if (venueId != null) {
            return { label: 'Grundstück 09', title: 'Grundstück belegt',
              detail: 'Für diesen Betrieb ist hier kein Innenraum zugänglich.', tint: ROSE, locked: true }
          }
          const offer = barOffer()
          return { label: 'Grundstück 09', title: 'Freie Baufläche', caption: 'Bauangebot ansehen',
            detail: offer?.price != null ? `${playersChips(offer.price)} · Bar mit eigener Theke` : 'Kein Bauangebot verfügbar',
            tint: ROSE }
        }
        case 'bar-counter': {
          const order = barState()?.order
          return { label: 'Theke', title: 'Theke', caption: 'An der Theke arbeiten',
            detail: order ? `Ein Gast bestellt: ${bar.DRINKS[order]}` : 'Gerade wartet niemand. Der nächste Gast kommt gleich.',
            tint: ROSE }
        }
        case 'bar-till': return { label: 'Kasse', title: 'Kasse & Team', caption: 'Kasse öffnen',
          detail: 'Chips abholen oder einen Barkeeper einstellen', tint: GOLD }
        case 'exit': return { label: 'Ausgang', title: 'Ausgang', caption: 'Zur Straße', detail: 'Zurück auf die Mitternachtsmeile', tint: MINT }
        case 'corner': return clockState()?.phase === 'night'
          ? { label: 'Schlafecke', title: 'Schlafecke', caption: 'Hier schlafen', detail: 'Bis zum nächsten Morgen schlafen', tint: MINT }
          : { label: 'Schlafecke', title: 'Schlafecke', detail: 'Hier kannst du nachts schlafen', tint: MINT, locked: true }
        case 'bed': return clockState()?.phase === 'night'
          ? { label: 'Bett', title: 'Bett', caption: 'Hier schlafen', detail: 'Bis zum nächsten Morgen schlafen', tint: MINT }
          : { label: 'Bett', title: 'Bett', detail: 'Hier kannst du nachts schlafen', tint: MINT, locked: true }
        case 'office': return { label: 'Büro', title: 'Büro · Kasse & Team', caption: 'Büro öffnen', detail: 'Schichten prüfen, Chips abholen oder Personal einstellen', tint: GOLD }
        case 'game': {
          const game = catalog.get(target.key)
          return { label: game.name, title: game.name, caption: `${game.name} spielen`, detail: game.type, tint: ACCENTS[game.id] || GOLD }
        }
        case 'pad': {
          const name = `Stellplatz ${target.index + 1}`
          const machine = state.slots[target.index]
          if (machine) {
            const game = catalog.get(machine)
            const machineName = game?.name || tycoon.MACHINES[machine].name
            return { label: `${target.index + 1} · ${machineName}`, title: machineName, caption: `${machineName} spielen`,
              detail: `${name} · In Betrieb`, tint: ACCENTS[machine] || GOLD }
          }
          if (target.index >= rank.capacity) {
            const next = thresholdFor(target.index)
            return { label: `${target.index + 1} · Gesperrt`, title: `${name} gesperrt`, detail: `Ab ${next.name} · ${next.guests} Besuche`, tint: ROSE, locked: true }
          }
          return { label: `${target.index + 1} · Frei`, title: name, caption: `${name} bebauen`, detail: 'Wähle einen Automaten für diesen Platz', tint: MINT }
        }
        default: return null
      }
    }

    function nearest() {
      let best = Infinity
      let selected = null
      for (const target of currentTargets) {
        const dist = distance(position, target)
        if (!canReach(position, target)) continue
        if (dist < best) { best = dist; selected = target }
      }
      return selected
    }

    function setPrompt() {
      const target = view ? nearest() : null
      const info = target ? targetInfo(target) : null
      const key = `${target?.key || '-'}:${info?.title}:${info?.caption}:${info?.detail}`
      if (key === promptKey) return
      promptKey = key
      prompt.dataset.near = String(!!target && !info.locked)
      prompt.dataset.idle = String(!target)
      promptTitle.textContent = target ? info.title : 'Geh näher heran'
      promptText.textContent = target ? info.detail : AREAS[position.area].hint
      interactionText.textContent = target && !info.locked ? info.caption : 'Interagieren'
      // Keep a focusable button as its meaning changes while the avatar moves.
      interaction.setAttribute('aria-disabled', String(!target || !!info.locked))
    }

    function setMarkerText() {
      for (const marker of markers) {
        const info = targetInfo(marker.target)
        marker.label = info.label
        if (marker.el.textContent !== info.label) marker.el.textContent = info.label
        const tint = hex(info.tint)
        if (marker.tint !== tint) {
          marker.el.style.setProperty('--marker-accent', tint)
          marker.tint = tint
        }
      }
    }

    function buildMarkers() {
      markers = currentTargets.map((target) => {
        const el = element('span', 'world-marker')
        el.hidden = true
        return { target, el, label: '' }
      })
      labels.replaceChildren(...markers.map(({ el }) => el))
      setMarkerText()
    }

    function positionMarkers() {
      const active = nearest()
      const visible = []
      const ordered = markers.map((marker) => ({ ...marker, distance: distance(position, marker.target) }))
        .sort((a, b) => a.distance - b.distance)
      for (const { target, el, label, distance: dist } of ordered) {
        const point = view.project(target.x, target.labelY, target.z)
        if (!point) { el.hidden = true; continue }
        const [x, y, width, height] = point
        const current = active === target
        const fit = Math.min(78, 11 + label.length * (width < 510 ? 2.7 : 3.1))
        const occupied = visible.some((other) => Math.abs(x - other.x) < fit + other.fit + 5 && Math.abs(y - other.y) < 27)
        const maxDistance = target.kind === 'bar-counter' ? 16
          : ['parcel', 'bar-parcel', 'entrance'].includes(target.kind) ? 13 : width < 510 ? 7.5 : 9.7
        el.hidden = (!current && (dist > maxDistance || occupied))
          || x < fit + 4 || x > width - fit - 4 || y < 36 || y > height - 13
        if (el.hidden) continue
        visible.push({ x, y, fit })
        el.style.left = `${Math.round(x)}px`
        el.style.top = `${Math.round(y)}px`
        el.dataset.current = String(current)
      }
    }

    function fallbackButton(key) {
      return key && [...fallbackList.querySelectorAll('button')].find((button) => button.dataset.worldTarget === key)
    }

    function buildFallback() {
      const state = snapshot.tycoon
      const key = `${position.area}:${parcelVenueId()}:${buildOffer()?.price}:${rank.capacity}:${state.slots.join(',')}:${clockState()?.phase ?? ''}:${bedOwned()}` +
        `:${barPlot() ?? ''}:${barOffer()?.price ?? ''}:${barState()?.order ?? ''}:${barState()?.bartender ? 1 : 0}`
      if (fallbackKey === key) return
      fallbackKey = key
      const oldFocus = fallbackList.contains(document.activeElement) ? document.activeElement.dataset.worldTarget : ''
      fallbackList.replaceChildren(...currentTargets.map((target) => {
        const info = targetInfo(target)
        const li = element('li', 'world-fallback-item')
        const desc = element('p', '', info.detail)
        if (info.locked) li.append(element('strong', '', info.title), desc)
        else {
          const button = actionButton(info.caption, () => {
            position.x = target.x
            position.z = target.kind === 'parcel' ? PARCEL_RETURN.z
              : target.kind === 'bar-parcel' ? BAR_RETURN.z
              : Math.min(AREAS[position.area].bounds[3], target.z + 1.5)
            position.facing = 0
            activate(target, button)
          }, false)
          button.dataset.worldTarget = target.key
          li.append(button, desc)
        }
        return li
      }))
      if (oldFocus) (fallbackButton(oldFocus) || fallbackTitle).focus({ preventScroll: true })
    }

    function setProgress() {
      const { balance, tycoon: state } = snapshot
      walletValue.textContent = format(balance)
      if (clock) {
        const { day, elapsedMs, phase } = clockState()
        const minutes = 360 + Math.floor(clamp(elapsedMs / clock.DAY_MS, 0, 1) * 96) * 10
        const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
        const text = `Tag ${day} · ${time} Uhr${phase === 'night' ? ' · Nacht' : ''}`
        if (clockLine.textContent !== text) clockLine.textContent = text
      }
      if (position.area === 'bar' && barState()) {
        const read = barState()
        progressTitle.textContent = `Bar 09 · ${number.format(read.guests)} ${read.guests === 1 ? 'Gast' : 'Gäste'}`
        progressText.textContent = `Barkeeper: ${read.bartender ? 'Eingestellt' : 'Keiner'} · Tresor ${playersChips(read.vault)}`
        meter.hidden = true
        meterLabel.textContent = ''
        meterDetail.textContent = ''
      } else if (!canEnterClub()) {
        const occupied = parcelVenueId() !== null
        const offer = buildOffer()
        const price = offer?.price
        progressTitle.textContent = 'Dein eigenes Casino'
        progressText.textContent = occupied ? 'Das Grundstück gegenüber von Lucky8 ist bereits belegt.'
          : 'Die feste Baufläche gegenüber von Lucky8 ist für dein erstes Casino vorgesehen.'
        meter.hidden = price == null
        meterLabel.textContent = price == null ? '' : `${format(balance)} / ${playersChips(price)}`
        meter.max = price || 1
        meter.value = Math.min(balance, price ?? 0)
        meterDetail.textContent = offer?.enabled ? 'Bau möglich · Geh zu Grundstück 08.'
          : buildHint(offer)
      } else {
        meter.hidden = false
        const next = MILESTONES[rank.level + 1]
        progressTitle.textContent = `${rank.name} · ${number.format(state.guests)} Besuche`
        progressText.textContent = `${state.slots.filter(Boolean).length}/${rank.capacity} Automaten · Personal ${state.staff}/${tycoon.STAFF_LIMIT} · Tresor ${playersChips(state.vault)}`
        meterLabel.textContent = next ? `${number.format(state.guests)} / ${next.guests} Besuche bis ${next.name}` : 'CEO · Alle acht Stellplätze freigeschaltet'
        meter.max = next?.guests || 1
        meter.value = next ? state.guests : 1
        meterDetail.textContent = `Letzte Schicht: ${signed(state.lastNet)} Chips${recentPads && position.area === 'owner' ? ` · Plätze ${recentPads} bedient` : ''}`
      }
    }

    function clearInput() {
      movement.clear()
      pointers.clear()
      for (const button of buttons.values()) delete button.dataset.pressed
    }

    function stopView() {
      if (animation) window.cancelAnimationFrame(animation)
      animation = 0
      lastFrame = 0
      resizeObserver?.disconnect()
      resizeObserver = undefined
      removalFromView?.()
      removalFromView = undefined
      const oldView = view
      view = null
      oldView?.dispose()
    }

    function showFallback() {
      if (disposed) return
      const needsFocus = stage === document.activeElement || command.contains(document.activeElement)
      stopView()
      clearInput()
      if (intro) intro.hidden = true
      stage.hidden = true
      command.hidden = true
      fallback.hidden = false
      section.dataset.renderer = 'text'
      fallbackText.textContent = prefersText()
        ? 'Öffne Türen, Spiele und Stellplätze direkt in dieser Liste.'
        : unavailableText
      if (modeButton) modeButton.textContent = '3D-Ansicht öffnen'
      buildFallback()
      if (needsFocus) fallbackTitle.focus({ preventScroll: true })
    }

    function toggleView() {
      if (view) {
        preferTextNavigation = true
        showFallback()
        fallbackTitle.focus({ preventScroll: true })
        return
      }
      preferTextNavigation = false
      stage.hidden = false
      command.hidden = false
      fallback.hidden = true
      view = createView(stage, games, !!clock)
      setArea(true)
      startView()
    }

    function areaTargets() {
      return position.area === 'street' ? [ENTRANCE, PARCEL, ...(bar ? [BAR_PARCEL] : []), ...(clock ? CORNER_TARGETS : [])]
        : position.area === 'casino' ? [...publicTargets, EXIT]
        : position.area === 'bar' ? [BAR_COUNTER, BAR_TILL, BAR_EXIT]
        : [OFFICE, ...(bedOwned() ? [BED_TARGET] : []), ...PAD_TARGETS, EXIT]
    }

    function setArea(focus = false) {
      currentTargets = areaTargets()
      section.dataset.area = position.area
      if (position.area === 'owner') section.dataset.venueId = position.venueId
      else delete section.dataset.venueId
      title.textContent = AREAS[position.area].name
      guide.textContent = position.area !== 'casino' || games.length === Object.keys(STATIONS).length
        ? AREAS[position.area].guide : games.length === 1 ? `${games[0].name} am Automaten`
        : games.map(({ name }) => name).join(' · ')
      stageCode.textContent = AREAS[position.area].code
      stageMode.textContent = position.area === 'street' ? 'AUSSEN' : position.area === 'casino' ? 'SPIELHALLE'
        : position.area === 'bar' ? 'BAR' : 'PRIVAT'
      clearInput()
      promptKey = undefined
      if (view) {
        try {
          view.enter(position, snapshot.tycoon, rank, parcelVenueId(), bedOwned(), barInfo())
          view.setDaylight(daylightAmount())
          view.resize(position)
          view.frame(position, 0, performance.now() / 1000, false, !!motion?.matches)
          buildMarkers()
          setPrompt()
          positionMarkers()
        } catch {
          showFallback()
        }
      } else showFallback()
      if (focus) (view ? stage : fallbackTitle).focus({ preventScroll: true })
      locationInWorld = { ...position }
      setProgress()
    }

    function enter(area) {
      const lastArea = position.area
      if (area !== 'street') position = { area, x: 0, z: 8, facing: 0 }
      else if (lastArea === 'owner') position = { ...PARCEL_RETURN }
      else if (lastArea === 'bar') position = { ...BAR_RETURN }
      else position = { area, x: 0, z: 1.65, facing: Math.PI }
      if (area === 'owner') position.venueId = parcelVenueId()
      note()
      setArea(true)
    }

    function renderPanel() {
      const current = panelState
      const money = element('p', 'world-panel-money')
      const copy = element('p')
      const buttonsRow = element('div', 'world-panel-actions')
      panelContent.replaceChildren(copy, money, buttonsRow)
      feedback()
      const balanceLine = () => { money.textContent = `Deine Spielchips: ${format(snapshot.balance)}` }

      if (current.type === 'parcel') {
        panelKicker.textContent = 'GRUNDSTÜCK 08 / BAUEN'
        panelHeading.textContent = 'Club 08 bauen'
        copy.textContent = 'Errichte dein erstes Casino gegenüber von Lucky8. Zum Start steht ein Lucky-7-Automat bereit.'
        const buy = actionButton('', buildCasino)
        const hint = element('p', 'world-panel-hint')
        hint.setAttribute('role', 'status')
        buttonsRow.append(buy)
        panelContent.append(hint)
        updatePanel = () => {
          balanceLine()
          const offer = buildOffer()
          const owned = canEnterClub()
          buy.disabled = !owned && !offer?.enabled
          buy.textContent = owned ? 'Privatcasino betreten'
            : offer?.price != null ? `Club 08 bauen · ${playersChips(offer.price)}` : 'Club 08 bauen'
          const message = owned ? 'Du besitzt Club 08 bereits.'
            : parcelVenueId() !== null ? 'Dieses Grundstück ist bereits bebaut.'
            : offer?.enabled ? 'Die Baukosten werden einmalig vom Spielchip-Guthaben abgezogen.'
              : buildHint(offer)
          if (hint.textContent !== message) hint.textContent = message
        }
      } else if (current.type === 'office') {
        panelKicker.textContent = 'CLUB 08 / VERWALTUNG'
        panelHeading.textContent = 'Büro'
        copy.textContent = 'Gäste spielen pro Schicht an deinen Automaten. Das Ergebnis kann positiv oder negativ sein.'
        const stats = element('dl', 'world-office-stats')
        const values = ['Rang', 'Besuche', 'Personal', 'Tresor', 'Letzte Schicht'].map((name) => {
          const data = element('dd')
          stats.append(element('dt', '', name), data)
          return data
        })
        panelContent.insertBefore(stats, money)
        const collect = actionButton('Chips abholen', () => {
          const before = snapshot.tycoon.vault
          transact({ type: 'collect' }, () => feedback(`${playersChips(before)} aus dem Tresor abgeholt.`, 'success'))
        })
        const hire = actionButton('Mitarbeiter einstellen', () => {
          panelState = { type: 'hire' }
          renderPanel()
          panelContent.querySelector('button:not(:disabled)').focus()
        }, false)
        const bedButton = clock ? actionButton('Bett kaufen', () => {
          panelState = { type: 'bed' }
          renderPanel()
          panelContent.querySelector('button:not(:disabled)').focus()
        }, false) : null
        buttonsRow.append(collect, hire, ...(bedButton ? [bedButton] : []))
        updatePanel = () => {
          const state = snapshot.tycoon
          balanceLine()
          const data = [rank.name, number.format(state.guests), `${state.staff}/${tycoon.STAFF_LIMIT}`,
            playersChips(state.vault), `${signed(state.lastNet)} Chips`]
          values.forEach((value, i) => { value.textContent = data[i] })
          hire.disabled = state.staff >= tycoon.STAFF_LIMIT
          hire.textContent = hire.disabled ? 'Team vollständig' : 'Mitarbeiter einstellen'
          if (bedButton) {
            bedButton.disabled = bedOwned()
            bedButton.textContent = bedButton.disabled ? 'Bett vorhanden' : 'Bett kaufen'
          }
        }
      } else if (current.type === 'bed') {
        panelKicker.textContent = 'CLUB 08 / SCHLAFPLATZ'
        panelHeading.textContent = 'Bett kaufen'
        copy.textContent = 'Mit einem Bett kannst du nachts in Club 08 schlafen. Das Straßeneck bleibt kostenlos.'
        const buy = actionButton('', () => {
          const result = options.dispatch({
            commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
            expectedRevision: construction.revision,
            type: 'bed',
            payload: { venueId: position.venueId },
          })
          refresh()
          if (result.ok) {
            panelState = { type: 'office' }
            renderPanel()
            close.focus()
            feedback('Dein Bett steht jetzt in Club 08.', 'success')
          } else feedback('Der Kauf wurde nicht gespeichert. Bitte versuche es erneut.', 'error')
        })
        const back = actionButton('Zurück zum Büro', () => {
          panelState = { type: 'office' }
          renderPanel()
          panelContent.querySelector('button').focus()
        }, false)
        buttonsRow.append(buy, back)
        const hint = element('p', 'world-panel-hint')
        hint.setAttribute('role', 'status')
        panelContent.append(hint)
        updatePanel = () => {
          balanceLine()
          const owned = bedOwned()
          const shortfall = owned ? 0 : Math.max(0, clock.BED_PRICE - snapshot.balance)
          const restore = document.activeElement === buy
          buy.disabled = owned || shortfall > 0
          if (restore && buy.disabled) back.focus({ preventScroll: true })
          const message = shortfall > 0 ? `Dir fehlen ${playersChips(shortfall)} für das Bett.` : ''
          if (hint.textContent !== message) hint.textContent = message
          buy.textContent = owned ? 'Bett vorhanden' : `Bett kaufen · ${playersChips(clock.BED_PRICE)}`
        }
      } else if (current.type === 'hire') {
        panelKicker.textContent = 'CLUB 08 / TEAM'
        panelHeading.textContent = 'Mitarbeiter einstellen'
        copy.textContent = 'Mehr Personal kann mehr besetzte Automaten pro Schicht betreuen. Jede zusätzliche Bedienung kostet Spielchips.'
        const hire = actionButton('', () => transact({ type: 'hire' }, () => {
          panelState = { type: 'office' }
          renderPanel()
          close.focus()
          feedback('Ein neuer Mitarbeiter ist jetzt im Casino.', 'success')
        }))
        const back = actionButton('Zurück zum Büro', () => {
          panelState = { type: 'office' }
          renderPanel()
          panelContent.querySelector('button').focus()
        }, false)
        buttonsRow.append(hire, back)
        const hint = element('p', 'world-panel-hint')
        hint.setAttribute('role', 'status')
        panelContent.append(hint)
        updatePanel = () => {
          balanceLine()
          const full = snapshot.tycoon.staff >= tycoon.STAFF_LIMIT
          const price = tycoon.hireCost(snapshot.tycoon)
          const shortfall = full ? 0 : Math.max(0, price - snapshot.balance)
          const restore = document.activeElement === hire
          hire.disabled = full || shortfall > 0
          if (restore && hire.disabled) back.focus({ preventScroll: true })
          const message = shortfall > 0 ? `Dir fehlen ${playersChips(shortfall)} für diese Einstellung.` : ''
          if (hint.textContent !== message) hint.textContent = message
          hire.textContent = full ? 'Team vollständig' : `Mitarbeiter einstellen · ${playersChips(price)}`
        }
      } else if (current.type === 'bar-build') {
        panelKicker.textContent = 'BAR 09 / BAUEN'
        panelHeading.textContent = 'Bar 09 bauen'
        copy.textContent = 'Errichte eine eigene Bar mit Theke, Bier, Wein und Limonade. Gäste kommen jede Schicht.'
        const buy = actionButton('', buildBar)
        const hint = element('p', 'world-panel-hint')
        hint.setAttribute('role', 'status')
        buttonsRow.append(buy)
        panelContent.append(hint)
        updatePanel = () => {
          balanceLine()
          const offer = barOffer()
          const owned = barOwned()
          buy.disabled = !owned && !offer?.enabled
          buy.textContent = owned ? 'Bar betreten'
            : offer?.price != null ? `Bar 09 bauen · ${playersChips(offer.price)}` : 'Bar 09 bauen'
          const message = owned ? 'Du besitzt Bar 09 bereits.'
            : barPlot() !== null ? 'Dieses Grundstück ist bereits bebaut.'
            : offer?.enabled ? 'Die Baukosten werden einmalig vom Spielchip-Guthaben abgezogen.'
              : barBuildHint(offer)
          if (hint.textContent !== message) hint.textContent = message
        }
      } else if (current.type === 'bar-counter') {
        panelKicker.textContent = 'BAR 09 / THEKE'
        panelHeading.textContent = 'Theke'
        copy.textContent = 'Wähle das bestellte Getränk. Bei einem falschen Getränk geht der Gast, ohne zu zahlen.'
        const orderLine = element('p', 'world-panel-order')
        orderLine.setAttribute('role', 'status')
        const vaultLine = element('p', 'world-panel-hint')
        panelContent.insertBefore(orderLine, money)
        panelContent.insertBefore(vaultLine, money)
        const drinks = Object.keys(bar.DRINKS).map((id) => {
          const button = actionButton(bar.DRINKS[id], () => serveDrink(id))
          button.dataset.worldDrink = id
          buttonsRow.append(button)
          return button
        })
        updatePanel = () => {
          balanceLine()
          const read = barState()
          const order = read?.order ?? null
          if (order && order !== current.orderSeen) feedback()
          current.orderSeen = order
          orderLine.textContent = order ? `Ein Gast bestellt: ${bar.DRINKS[order]}`
            : 'Gerade wartet niemand. Der nächste Gast kommt gleich.'
          vaultLine.textContent = `Tresor: ${playersChips(read?.vault ?? 0)}`
          for (const button of drinks) button.setAttribute('aria-disabled', String(!order))
        }
      } else if (current.type === 'bar-till') {
        panelKicker.textContent = 'BAR 09 / KASSE'
        panelHeading.textContent = 'Kasse & Team'
        copy.textContent = 'Gäste zahlen an der Theke. Der Tresor sammelt die Chips für dich.'
        const stats = element('dl', 'world-office-stats')
        const values = ['Gäste', 'Barkeeper', 'Tresor', 'Letzter Verkauf'].map((name) => {
          const data = element('dd')
          stats.append(element('dt', '', name), data)
          return data
        })
        panelContent.insertBefore(stats, money)
        const collect = actionButton('Chips abholen', () => {
          const before = barState()?.vault ?? 0
          transact({ type: 'collect', venueId: bar.VENUE },
            () => feedback(`${playersChips(before)} aus dem Tresor abgeholt.`, 'success'))
        })
        const hire = actionButton('Barkeeper einstellen', () => {
          panelState = { type: 'bar-hire' }
          renderPanel()
          panelContent.querySelector('button:not(:disabled)').focus()
        }, false)
        buttonsRow.append(collect, hire)
        updatePanel = () => {
          balanceLine()
          const read = barState()
          values[0].textContent = number.format(read?.guests ?? 0)
          values[1].textContent = read?.bartender ? 'Eingestellt' : 'Keiner'
          values[2].textContent = playersChips(read?.vault ?? 0)
          values[3].textContent = `${signed(read?.lastNet ?? 0)} Chips`
          hire.disabled = !!read?.bartender
          hire.textContent = hire.disabled ? 'Barkeeper eingestellt' : 'Barkeeper einstellen'
        }
      } else if (current.type === 'bar-hire') {
        panelKicker.textContent = 'BAR 09 / TEAM'
        panelHeading.textContent = 'Barkeeper einstellen'
        copy.textContent = `Ein Barkeeper kostet einmalig ${playersChips(bar.BARTENDER_PRICE)}. Von den ${format(bar.DRINK_PRICE)} Chips pro Getränk behält er ${format(bar.WAGE)}. Er bedient halb so schnell wie du und arbeitet auch, wenn du nicht in der Bar bist.`
        const hire = actionButton('', hireBartender)
        const back = actionButton('Zurück zur Kasse', () => {
          panelState = { type: 'bar-till' }
          renderPanel()
          panelContent.querySelector('button').focus()
        }, false)
        buttonsRow.append(hire, back)
        const hint = element('p', 'world-panel-hint')
        hint.setAttribute('role', 'status')
        panelContent.append(hint)
        updatePanel = () => {
          balanceLine()
          const hired = !!barState()?.bartender
          const shortfall = hired ? 0 : Math.max(0, bar.BARTENDER_PRICE - snapshot.balance)
          const restore = document.activeElement === hire
          hire.disabled = hired || shortfall > 0
          if (restore && hire.disabled) back.focus({ preventScroll: true })
          const message = shortfall > 0 ? `Dir fehlen ${playersChips(shortfall)} für den Barkeeper.` : ''
          if (hint.textContent !== message) hint.textContent = message
          hire.textContent = hired ? 'Barkeeper eingestellt' : `Barkeeper einstellen · ${playersChips(bar.BARTENDER_PRICE)}`
        }
      } else {
        const { index } = current
        panelKicker.textContent = 'CLUB 08 / AUSBAU'
        panelHeading.textContent = `Stellplatz ${index + 1} bebauen`
        copy.textContent = 'Wähle einen Automaten und bestätige den Kauf. Gebaute Automaten sind sofort bespielbar.'
        const offers = element('div', 'world-offers')
        offers.setAttribute('role', 'group')
        offers.setAttribute('aria-label', 'Automaten wählen')
        const choices = Object.entries(tycoon.MACHINES).map(([id, machine]) => {
          const name = catalog.get(id)?.name || machine.name
          const button = actionButton('', () => {
            current.machine = id
            feedback()
            updatePanel()
          }, false)
          const label = element('strong', '', name)
          const detail = element('span')
          button.append(label, detail)
          button.dataset.worldMachine = id
          button.setAttribute('aria-pressed', 'false')
          offers.append(button)
          return { id, machine, detail, button }
        })
        panelContent.insertBefore(offers, money)
        const confirm = actionButton('Automat auswählen', () => {
          if (!current.machine) return
          const name = catalog.get(current.machine)?.name || tycoon.MACHINES[current.machine].name
          transact({ type: 'place', index, machine: current.machine }, () => {
            dismissPanel()
            note(`${name} auf Stellplatz ${index + 1} installiert.`, 'success')
          })
        })
        buttonsRow.append(confirm)
        const hint = element('p', 'world-panel-hint')
        hint.setAttribute('role', 'status')
        panelContent.append(hint)
        updatePanel = () => {
          balanceLine()
          const taken = !!snapshot.tycoon.slots[index]
          for (const { machine, id, detail, button } of choices) {
            const gated = machine.minLevel > rank.level
            button.disabled = gated || taken
            button.setAttribute('aria-pressed', String(current.machine === id))
            detail.textContent = gated ? `Ab ${MILESTONES[machine.minLevel].name} · ${playersChips(machine.price)}` : playersChips(machine.price)
          }
          const selection = choices.find(({ id }) => id === current.machine)
          const machine = selection?.machine
          const available = !!machine && !taken && machine.minLevel <= rank.level
          const shortfall = available ? Math.max(0, machine.price - snapshot.balance) : 0
          const restore = document.activeElement === confirm
          confirm.disabled = !available || shortfall > 0
          if (restore && confirm.disabled) (available ? selection.button : close).focus({ preventScroll: true })
          const message = shortfall > 0 ? `Dir fehlen ${playersChips(shortfall)} für diesen Automaten.` : ''
          if (hint.textContent !== message) hint.textContent = message
          confirm.textContent = taken ? 'Stellplatz belegt' : machine
            ? `${catalog.get(current.machine)?.name || machine.name} bauen · ${playersChips(machine.price)}`
            : 'Automat auswählen'
        }
      }
      updatePanel()
    }

    function openPanel(type, source, target) {
      note()
      clearInput()
      returnFocus = source
      returnFocusKey = target.key
      panelState = { type, index: target.index }
      renderPanel()
      try { panel.showModal() } catch { panel.setAttribute('open', '') }
      close.focus()
    }

    function dismissPanel(restore = true) {
      if (!panelState) return
      panelState = undefined
      updatePanel = undefined
      if (typeof panel.close === 'function') panel.close()
      else panel.removeAttribute('open')
      if (restore) {
        const target = view ? (returnFocus?.isConnected ? returnFocus : stage)
          : fallbackButton(returnFocusKey) || fallbackTitle
        target.focus({ preventScroll: true })
      }
      returnFocus = undefined
      returnFocusKey = undefined
    }

    function transact(action, success) {
      const failure = options.act(action)
      if (failure !== null) {
        feedback(failure, 'error')
        refresh()
        return
      }
      refresh()
      success()
    }

    function buildCasino() {
      if (canEnterClub()) {
        dismissPanel(false)
        enter('owner')
        return
      }
      if (!buildOffer()?.enabled) return
      const built = () => {
        dismissPanel()
        note('Club 08 steht. Benutze den Eingang, um dein Casino zu betreten.', 'success')
      }
      if (!usesBuildContract) {
        transact({ type: 'buy' }, built)
        return
      }

      const result = options.dispatch({
        commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        expectedRevision: construction.revision,
        type: 'build',
        payload: { plotId: PLOT_ID, kind: 'casino' },
      })
      refresh()
      if (result.ok) built()
      else feedback(BUILD_MESSAGES[result.error] || 'Der Bau konnte nicht abgeschlossen werden.', 'error')
    }

    function buildBar() {
      if (barOwned()) {
        dismissPanel(false)
        enter('bar')
        return
      }
      if (!barOffer()?.enabled) return
      const built = () => {
        dismissPanel()
        note('Bar 09 steht. Benutze den Eingang, um deine Bar zu betreten.', 'success')
      }
      const result = options.dispatch({
        commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        expectedRevision: construction.revision,
        type: 'build',
        payload: { plotId: bar.PLOT, kind: 'bar' },
      })
      refresh()
      if (result.ok) built()
      else feedback(BUILD_MESSAGES[result.error] || 'Der Bau konnte nicht abgeschlossen werden.', 'error')
    }

    function serveDrink(drink) {
      if (!barState()?.order) return
      const result = options.dispatch({
        commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        expectedRevision: construction.revision,
        type: 'serve',
        payload: { venueId: bar.VENUE, drink },
      })
      refresh()
      if (result.ok) {
        const served = result.events?.find(({ kind }) => kind === 'served')
        feedback(served?.correct ? `Richtig! ${playersChips(bar.DRINK_PRICE)} liegen im Tresor.`
          : 'Falsches Getränk. Der Gast geht, ohne zu zahlen.', served?.correct ? 'success' : 'error')
      } else if (result.error !== 'NO_ORDER') {
        feedback('Das wurde nicht gespeichert. Bitte versuche es erneut.', 'error')
      }
    }

    function hireBartender() {
      const result = options.dispatch({
        commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        expectedRevision: construction.revision,
        type: 'bartender',
        payload: { venueId: bar.VENUE },
      })
      refresh()
      if (result.ok) {
        panelState = { type: 'bar-till' }
        renderPanel()
        close.focus()
        feedback('Dein Barkeeper steht jetzt an der Theke.', 'success')
      } else if (!['ALREADY_HIRED', 'INSUFFICIENT_FUNDS'].includes(result.error)) {
        feedback('Die Einstellung wurde nicht gespeichert. Bitte versuche es erneut.', 'error')
      }
    }

    function sleepInCorner(target) {
      const result = options.dispatch({
        commandId: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        expectedRevision: construction.revision,
        type: 'sleep',
        payload: { placeId: target.kind === 'bed' ? `bed:${position.venueId}` : target.key },
      })
      refresh()
      const morning = result.events?.find(({ kind }) => kind === 'morning')
      if (result.ok && morning) note(`Guten Morgen! Tag ${morning.day} beginnt.`, 'success')
      else note('Schlafen wurde nicht gespeichert. Bitte versuche es erneut.', 'error')
    }

    function activate(target, source) {
      if (!target || disposed || panelState) return
      const info = targetInfo(target)
      if (info.locked || (view && !canReach(position, target))) return
      dismissIntro()
      locationInWorld = { ...position }
      switch (target.kind) {
        case 'entrance': enter('casino'); break
        case 'exit': enter('street'); break
        case 'parcel': canEnterClub() ? enter('owner') : openPanel('parcel', source, target); break
        case 'bar-parcel': barPlot() === bar.VENUE ? enter('bar') : openPanel('bar-build', source, target); break
        case 'bar-counter': openPanel('bar-counter', source, target); break
        case 'bar-till': openPanel('bar-till', source, target); break
        case 'office': openPanel('office', source, target); break
        case 'corner': sleepInCorner(target); break
        case 'bed': sleepInCorner(target); break
        case 'game': options.play(target.key, target.key); break
        case 'pad': {
          const machine = snapshot.tycoon.slots[target.index]
          if (machine && catalog.has(machine)) options.play(machine, target.key)
          else if (!machine) openPanel('build', source, target)
          break
        }
      }
    }

    function refresh(round) {
      if (disposed) return
      snapshot = options.read()
      construction = options.readWorld?.()
      rank = tycoon.tier(snapshot.tycoon)
      currentTargets = areaTargets()
      if (round && Array.isArray(round.served)) recentPads = round.served.map((index) => index + 1).join(', ')
      if (displacedOwner()) {
        dismissPanel(false)
        enter('street')
      }
      if (displacedBar()) {
        dismissPanel(false)
        enter('street')
      }
      if (view) {
        try {
          view.refresh(snapshot.tycoon, rank, parcelVenueId(), bedOwned(), barInfo())
          view.setDaylight(daylightAmount())
          if (round && Array.isArray(round.served)) view.shift(round.served)
          if (markers.map(({ target }) => target.key).join() !== currentTargets.map(({ key }) => key).join()) buildMarkers()
          setMarkerText()
          setPrompt()
        } catch {
          showFallback()
        }
      } else buildFallback()
      updatePanel?.()
      setProgress()
    }

    function move(dx, dz) {
      if (!view || panelState || !dx && !dz) return false
      position.facing = Math.atan2(-dx, -dz)
      let changed = false
      if (dx && view.clear(position.x + dx, position.z, position)) { position.x += dx; changed = true }
      if (dz && view.clear(position.x, position.z + dz, position)) { position.z += dz; changed = true }
      return changed
    }

    function nudge(direction) {
      dismissIntro()
      const x = direction === 'left' ? -0.15 : direction === 'right' ? 0.15 : 0
      const z = direction === 'up' ? -0.15 : direction === 'down' ? 0.15 : 0
      move(x, z)
      setPrompt()
    }

    function syncButtons() {
      for (const [direction, button] of buttons) {
        if ([...pointers.values()].includes(direction)) button.dataset.pressed = ''
        else delete button.dataset.pressed
      }
    }

    function inputAllowed() {
      const active = document.activeElement
      return !!(view && !panelState && !document.querySelector('dialog[open]') &&
        (active === document.body || active === root || active === stage ||
          active === interaction || intro?.contains(active) || active?.hasAttribute('data-world-move')))
    }

    function animate(now) {
      animation = 0
      if (disposed || !view) return
      try {
        const dt = lastFrame ? Math.min(0.2, Math.max(0, (now - lastFrame) / 1000)) : 0
        lastFrame = now
        const all = new Set([...movement.values(), ...pointers.values()])
        let moving = false
        if (all.size && !inputAllowed()) clearInput()
        else if (all.size) {
          const x = Number(all.has('right')) - Number(all.has('left'))
          const z = Number(all.has('down')) - Number(all.has('up'))
          const len = Math.hypot(x, z)
          if (len) {
            const travel = 3.85 * dt
            const steps = Math.ceil(travel / 0.15)
            for (let i = 0; i < steps; i++) moving = move(x * travel / (len * steps), z * travel / (len * steps)) || moving
          }
        }
        view.frame(position, dt, now / 1000, moving, !!motion?.matches)
        setPrompt()
        positionMarkers()
        animation = window.requestAnimationFrame(animate)
      } catch {
        showFallback()
      }
    }

    directions.forEach(([direction, symbol, name]) => {
      const button = element('button', '', symbol)
      button.type = 'button'
      button.dataset.worldMove = direction
      button.setAttribute('aria-label', name)
      buttons.set(direction, button)
      pad.append(button)
      on(button, 'pointerdown', (event) => {
        if (!view || panelState || document.querySelector('dialog[open]') || event.button !== 0) return
        button.focus({ preventScroll: true })
        pointers.set(event.pointerId, direction)
        try { button.setPointerCapture(event.pointerId) } catch {}
        nudge(direction)
        syncButtons()
      })
      const release = (event) => { pointers.delete(event.pointerId); syncButtons() }
      on(button, 'pointerup', release)
      on(button, 'pointercancel', release)
      on(button, 'lostpointercapture', release)
      on(button, 'click', (event) => { if (event.detail === 0 && inputAllowed()) nudge(direction) })
    })
    on(interaction, 'click', () => activate(nearest(), interaction))
    on(close, 'click', () => dismissPanel())
    on(panel, 'cancel', (event) => { event.preventDefault(); dismissPanel() })
    on(panel, 'keydown', (event) => {
      if (event.key === 'Enter' && event.repeat && event.target.matches('button')) event.preventDefault()
      if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); dismissPanel() }
    })
    on(window, 'keydown', (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !inputAllowed()) return
      const key = event.key.toLowerCase()
      const direction = keyDirection.get(key)
      if (direction) {
        event.preventDefault()
        if (!movement.has(key)) nudge(direction)
        movement.set(key, direction)
      } else if (key === 'e') {
        const target = nearest()
        if (target && !targetInfo(target).locked) {
          event.preventDefault()
          if (!event.repeat) activate(target, interaction)
        }
      } else if (intro && key === 'h') {
        event.preventDefault()
        if (!event.repeat) intro.hidden ? showIntro() : dismissIntro()
      } else if (intro && key === 'escape' && !intro.hidden) {
        event.preventDefault()
        dismissIntro()
      }
    })
    on(fallbackList, 'keydown', (event) => {
      if (event.key === 'Enter' && event.repeat && event.target.matches('button[data-world-target]')) event.preventDefault()
    })
    on(window, 'keyup', (event) => movement.delete(event.key.toLowerCase()))
    on(window, 'blur', clearInput)
    on(document, 'visibilitychange', clearInput)
    on(document, 'focusin', () => { if (!inputAllowed()) clearInput() })

    function startView() {
      if (!view) return
      section.dataset.renderer = 'webgl'
      if (modeButton) modeButton.textContent = 'Textnavigation öffnen'
      const contextLost = () => showFallback()
      const canvas = view.canvas
      canvas.addEventListener('webglcontextlost', contextLost)
      const resize = () => { if (view && !disposed) view.resize(position) }
      removalFromView = () => {
        canvas.removeEventListener('webglcontextlost', contextLost)
        window.removeEventListener('resize', resize)
      }
      if (window.ResizeObserver) {
        resizeObserver = new window.ResizeObserver(resize)
        resizeObserver.observe(stage)
      } else window.addEventListener('resize', resize)
      animation = window.requestAnimationFrame(animate)
    }

    setArea()
    startView()
    if (focusOnEntry || options.focusTarget) {
      const target = view ? stage : fallbackButton(options.focusTarget) || fallbackTitle
      target.focus({ preventScroll: true })
    }
    if (!introSeen) showIntro()

    return { refresh, dispose() {
      if (disposed) return
      disposed = true
      locationInWorld = { ...position }
      dismissPanel(false)
      stopView()
      clearInput()
      for (const remove of teardown) remove()
      section.remove()
    } }
  }

  window.Lucky8World = { mount }
})()

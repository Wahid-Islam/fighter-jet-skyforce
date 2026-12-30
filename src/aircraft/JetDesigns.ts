import * as THREE from 'three'
import { softDot } from '../utils/softDot'
import type { JetDesign } from './Jet'

export type JetModel = {
  model: THREE.Group
  flames: THREE.Mesh[]
  glows: THREE.Sprite[]
  exhaustPoints: THREE.Object3D[]
}

type EngineParts = Pick<JetModel, 'flames' | 'glows' | 'exhaustPoints'>
type MaterialOptions = THREE.MeshStandardMaterialParameters
type Station = [z: number, width: number, height: number, y?: number]

function material(options: MaterialOptions = {}) {
  return new THREE.MeshStandardMaterial({
    metalness: 0.15,
    roughness: 0.42,
    side: THREE.DoubleSide,
    ...options,
  })
}

function add(group: THREE.Group, geometry: THREE.BufferGeometry, mat: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, mat)
  mesh.castShadow = true
  group.add(mesh)
  return mesh
}

function paint(hex: number) {
  return material({ color: hex, metalness: 0.1, roughness: 0.4 })
}

function skin(base: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Unable to create aircraft skin texture')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,255,255'},.035)`
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 20 + Math.random() * 60, 10 + Math.random() * 40)
  }
  ctx.strokeStyle = 'rgba(0,0,0,.28)'
  for (let i = 0; i < 512; i += 64) {
    ctx.strokeRect(i, -1, 64, 514)
    ctx.strokeRect(-1, i + 20, 514, 64)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function loft(group: THREE.Group, stations: Station[], mat: THREE.Material, shape = 1, x = 0) {
  const radialSegments = 32
  const vertices: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  stations.forEach(([z, width, height, y = 0], row) => {
    for (let i = 0; i <= radialSegments; i++) {
      const angle = (i / radialSegments) * Math.PI * 2
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      vertices.push(
        x + Math.sign(c) * Math.abs(c) ** (1 / shape) * width,
        y + Math.sign(s) * Math.abs(s) ** (1 / shape) * height,
        z,
      )
      uvs.push(i / radialSegments * 2, z / 3)
      if (row && i < radialSegments) {
        const p = row * (radialSegments + 1) + i
        const q = p - radialSegments - 1
        indices.push(q, p, q + 1, p, p + 1, q + 1)
      }
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return add(group, geometry, mat)
}

function surface(
  group: THREE.Group,
  points: [number, number][],
  mat: THREE.Material,
  x: number,
  y: number,
  cant = 0,
  thickness = 0.06,
) {
  for (const sign of [1, -1]) {
    const shape = new THREE.Shape(points.map(([span, z]) => new THREE.Vector2(span, z)))
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.025,
      bevelSegments: 2,
    })
    geometry.rotateX(Math.PI / 2)
    geometry.translate(0, thickness / 2, 0)
    const holder = new THREE.Group()
    add(holder, geometry, mat).scale.x = sign
    holder.position.set(sign * x, y, 0)
    holder.rotation.z = sign * cant
    group.add(holder)
  }
}

function canopy(group: THREE.Group, z: number, y: number, width: number, height: number, length: number) {
  const glass = add(
    group,
    new THREE.SphereGeometry(1, 32, 20),
    material({ color: 0x2a2418, metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.62, depthWrite: false }),
  )
  glass.scale.set(width, height, length)
  glass.position.set(0, y, z)
  glass.castShadow = false
  const helmet = add(group, new THREE.SphereGeometry(0.12, 16, 12), paint(0x8f948f))
  helmet.position.set(0, y + height * 0.45, z - 0.1)
  const visor = add(group, new THREE.BoxGeometry(0.24, 0.3, 0.14), material({ color: 0x050505, roughness: 0.9 }))
  visor.position.set(0, y + height * 0.25, z - 0.32)
  const frame = add(group, new THREE.BoxGeometry(width * 1.1, 0.12, 0.25), material({ color: 0x050505 }))
  frame.position.set(0, y + height * 0.2, z + length * 0.4)
}

function intake(group: THREE.Group, x: number, y: number, z: number, width: number, height: number) {
  const mesh = add(group, new THREE.PlaneGeometry(width, height), material({ color: 0x050505, roughness: 0.9 }))
  mesh.position.set(x, y, z)
}

function ring(group: THREE.Group, x: number, y: number, z: number, radius: number, thickness: number, mat: THREE.Material) {
  const mesh = add(group, new THREE.TorusGeometry(radius, thickness, 8, 32), mat)
  mesh.position.set(x, y, z)
  return mesh
}

function engine(
  group: THREE.Group,
  x: number,
  z: number,
  radius: number,
): Pick<JetModel, 'flames' | 'glows' | 'exhaustPoints'> {
  const metal = material({ color: 0x8b8580, metalness: 0.35, roughness: 0.35 })
  const nozzle = add(group, new THREE.CylinderGeometry(radius * 0.82, radius, 0.6, 24, 1, true), metal)
  nozzle.rotation.x = -Math.PI / 2
  nozzle.position.set(x, 0, z - 0.3)
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: 0xff8a3c,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const flame = add(group, new THREE.ConeGeometry(radius * 0.7, 1.1, 16), flameMaterial)
  flame.rotation.x = -Math.PI / 2
  flame.position.set(x, 0, z - 0.9)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDot(),
    color: 0x6fb4ff,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }))
  glow.position.set(x, 0, z - 0.35)
  glow.scale.setScalar(radius * 3)
  group.add(glow)
  const exhaust = new THREE.Object3D()
  exhaust.position.set(x, 0, z - 1)
  group.add(exhaust)
  return { flames: [flame], glows: [glow], exhaustPoints: [exhaust] }
}

function ring(group: THREE.Group, x: number, y: number, z: number, radius: number, thickness: number, mat: THREE.Material) {
  const mesh = add(group, new THREE.TorusGeometry(radius, thickness, 8, 32), mat)
  mesh.position.set(x, y, z)
  return mesh
}

function emblem(group: THREE.Group, x: number, y: number, z: number, outer: number, inner: number) {
  const layers: [number, number][] = [[0.34, outer], [0.23, 0xa7afb5], [0.12, inner]]
  for (const [radius, color] of layers) {
    const mesh = add(group, new THREE.CircleGeometry(radius, radius < 0.13 ? 3 : 32), paint(color))
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, y + layers.findIndex(v => v[0] === radius) * 0.006, z)
  }
}

function missile(group: THREE.Group, x: number, y: number, z: number, band: number, metal: THREE.Material) {
  loft(group, [[z - 0.9, 0.08, 0.08, y], [z + 0.7, 0.08, 0.08, y], [z + 1.05, 0.005, 0.005, y]], paint(0xc9cbc8), 1, x)
  for (const q of [z + 0.45, z - 0.55]) ring(group, x, y, q, 0.082, 0.022, paint(band))
  for (const angle of [0, Math.PI / 2]) {
    const fin = add(group, new THREE.BoxGeometry(0.42, 0.025, 0.22), metal)
    fin.position.set(x, y, z - 0.75)
    fin.rotation.z = angle + 0.78
  }
}

function addDetails(group: THREE.Group, design: JetDesign) {
  const data = {
    kestrel: { accent: 0x59646e, band: 0x59646e, ex: 1.9, ey: -0.02, ez: -1.7, tx: 3.4, ty: -0.1, tz: -2.2, canopyZ: 1.7, canopyY: 0.43, canopyW: 0.31, nose: 4.4, tail: 0.68, stripe: 0.57, stripeWidth: 0.5 },
    wraith: { accent: 0x484e54, band: 0x484e54, ex: 2.2, ey: 0.08, ez: -1, tx: 3.42, ty: 0, tz: -1.5, canopyZ: 2.1, canopyY: 0.32, canopyW: 0.35, nose: 4.6, tail: 0.55, stripe: 0.44, stripeWidth: 0.7 },
    halberd: { accent: 0x5a5c50, band: 0x5a5c50, ex: 2.05, ey: 0.18, ez: -0.45, tx: 3.56, ty: 0.2, tz: 0.5, canopyZ: 2, canopyY: 0.38, canopyW: 0.3, nose: 5, tail: 0.6, stripe: 0.51, stripeWidth: 0.5 },
  }[design]
  const metal = material({ color: 0x8b8580, metalness: 0.35, roughness: 0.35 })
  const dark = paint(0x22262a)
  for (const sign of [1, -1]) {
    emblem(group, sign * data.ex, data.ey, data.ez, data.accent, data.band)
    const nav = add(group, new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: sign > 0 ? 0xff2222 : 0x22ff66 }))
    nav.position.set(sign * data.tx, data.ty, data.tz)
    missile(group, sign * data.tx * 0.62, data.ty - 0.3, data.ez, data.accent, metal)
    const pylon = add(group, new THREE.BoxGeometry(0.06, 0.24, 0.5), dark)
    pylon.position.set(sign * data.tx * 0.62, data.ty - 0.16, data.ez)
  }
  const probe = add(group, new THREE.CylinderGeometry(0.018, 0.018, 0.8, 10), metal)
  probe.rotation.x = Math.PI / 2
  probe.position.set(0, 0, data.nose + 0.35)
  const intakeRing = ring(group, 0, 0, data.nose - 0.7, design === 'wraith' ? 0.16 : design === 'halberd' ? 0.12 : 0.14, 0.035, paint(data.accent))
  intakeRing.scale.y = design === 'wraith' ? 0.65 : 1
  for (const offset of [-0.25, 0.35]) {
    const frame = ring(group, 0, data.canopyY, data.canopyZ + offset, data.canopyW * (offset > 0 ? 0.9 : 0.98), 0.022, dark)
    frame.scale.y = 1.08
  }
  const fin = add(group, new THREE.BoxGeometry(0.03, 0.25, 0.32), paint(data.accent))
  fin.position.set(0, data.tail, -0.3)
  for (let i = 0; i < 3; i++) {
    const stripe = add(group, new THREE.BoxGeometry(data.stripeWidth, 0.012, 0.09), paint(data.accent))
    stripe.position.set(0, data.stripe, -0.9 - i * 0.2)
  }
}

function addLandingGear(group: THREE.Group, design: JetDesign) {
  const gear = new THREE.Group()
  gear.name = 'gear'
  const white = paint(0xc7c9c6)
  const tyre = material({ color: 0x151515, metalness: 0, roughness: 0.85 })
  const noseZ = design === 'kestrel' ? 2.3 : design === 'wraith' ? 2.5 : 2.6
  for (const [x, z, radius] of [[0, noseZ, 0.22], [0.85, -0.9, 0.3], [-0.85, -0.9, 0.3]] as [number, number, number][]) {
    const top = -0.25
    const axle = -1.4 + radius
    const strut = add(gear, new THREE.CylinderGeometry(0.055, 0.07, top - axle, 10), white)
    strut.position.set(x, (top + axle) / 2, z)
    const wheel = add(gear, new THREE.CylinderGeometry(radius, radius, 0.17, 24), tyre)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(x, axle, z)
    const hub = add(gear, new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, 0.19, 16), white)
    hub.rotation.z = Math.PI / 2
    hub.position.copy(wheel.position)
    const brace = add(gear, new THREE.BoxGeometry(0.04, 0.55, 0.04), metal)
    brace.position.set(x, -0.75, z - 0.18)
    brace.rotation.x = -0.6
    const door = add(gear, new THREE.BoxGeometry(0.025, 0.38, 0.6), white)
    door.position.set(x + (x < 0 ? -0.2 : 0.2), -0.72, z)
  }
  gear.visible = false
  group.add(gear)
}

function createKestrel() {
  const group = new THREE.Group()
  const body = material({ map: skin('#8d98a3'), metalness: 0.45, roughness: 0.48 })
  const white = paint(0xd8d8d2)
  loft(group, [[-3.6, 0.42, 0.42], [-2, 0.55, 0.55], [0, 0.52, 0.58], [1.5, 0.42, 0.5], [3, 0.28, 0.3], [4.4, 0.01, 0.01]], body)
  surface(group, [[0, 0.9], [3, -1.9], [3, -2.5], [0, -2.9]], body, 0.4, -0.1)
  surface(group, [[0, 2.2], [1.2, 1.4], [1.2, 1.1], [0, 1.3]], white, 0.38, 0.2, 0.08)
  const finShape = new THREE.Shape([[1.2, 0.4], [2.8, 1.9], [3.4, 1.9], [3.1, 0.4]].map(([x, y]) => new THREE.Vector2(x, y)))
  const fin = add(group, new THREE.ExtrudeGeometry(finShape, { depth: 0.07, bevelEnabled: false }), body)
  fin.rotation.y = Math.PI / 2
  canopy(group, 1.7, 0.43, 0.3, 0.33, 1)
  intake(group, 0, -0.57, 1.2, 0.55, 0.22)
  const intakeRing = ring(group, 0, -0.57, 1.22, 0.24, 0.035, material({ color: 0x8b8580, metalness: 0.35 }))
  intakeRing.scale.set(1.2, 0.55, 1)
  loft(group, [[-1.5, 0.32, 0.2, -0.5], [1.2, 0.36, 0.22, -0.55]], body)
  const engineParts = engine(group, 0, -3.6, 0.42)
  ring(group, 0, 0, -4.15, 0.35, 0.04, material({ color: 0x8b8580, metalness: 0.35 }))
  addDetails(group, 'kestrel')
  addLandingGear(group, 'kestrel')
  return { group, engineParts }
}

function createWraith() {
  const group = new THREE.Group()
  const body = material({ map: skin('#4b535c'), roughness: 0.55 })
  loft(group, [[-3.4, 1.05, 0.28], [-1, 1.2, 0.42], [1, 0.85, 0.45], [2.6, 0.55, 0.36], [4.6, 0.01, 0.01]], body, 0.6)
  surface(group, [[0, 1.2], [2.5, -1.1], [2.5, -1.9], [0, -2.3]], body, 0.9, 0)
  surface(group, [[0, -2.2], [1.4, -3.5], [1.4, -4], [0, -3.7]], body, 0.9, -0.03)
  surface(group, [[0, -1.3], [1.7, -2.9], [1.7, -3.5], [0, -3.1]], body, 0.75, 0.2, 1.1)
  canopy(group, 2.1, 0.34, 0.32, 0.3, 1)
  const engines = [engine(group, 0.55, -3.5, 0.34), engine(group, -0.55, -3.5, 0.34)]
  addDetails(group, 'wraith')
  addLandingGear(group, 'wraith')
  return { group, engineParts: engines }
}

function createHalberd() {
  const group = new THREE.Group()
  const body = material({ map: skin('#dcdfe0'), metalness: 0.1 })
  const olive = paint(0x6c6e5e)
  loft(group, [[-3.6, 0.3, 0.3], [-2, 0.6, 0.45], [0, 0.55, 0.5], [2, 0.4, 0.42], [3.5, 0.22, 0.22], [5, 0.01, 0.01]], body, 0.85)
  surface(group, [[0, -0.6], [3.1, 0.8], [3.1, 0.25], [0, -2.4]], body, 0.45, 0, 0.06)
  surface(group, [[2.7, 0.62], [3.12, 0.81], [3.12, 0.24], [2.7, -0.14]], olive, 0.45, 0.035, 0.06)
  surface(group, [[0, 2.4], [1.3, 1.5], [1.3, 1.1], [0, 1.5]], olive, 0.35, 0.1)
  surface(group, [[0, -1.8], [1.6, -3.2], [1.6, -3.8], [0, -3.3]], olive, 0.35, 0.3, 0.85)
  canopy(group, 2, 0.38, 0.29, 0.32, 1.05)
  const engines = [engine(group, 0.32, -3.5, 0.27), engine(group, -0.32, -3.5, 0.27)]
  addDetails(group, 'halberd')
  addLandingGear(group, 'halberd')
  return { group, engineParts: engines }
}

export function createJetModel(design: JetDesign): JetModel {
  const built = design === 'kestrel' ? createKestrel() : design === 'halberd' ? createHalberd() : createWraith()
  const engineParts: EngineParts[] = Array.isArray(built.engineParts) ? built.engineParts : [built.engineParts]
  const model = built.group
  model.rotation.y = Math.PI / 2
  model.scale.setScalar(1.15)
  return {
    model,
    flames: engineParts.flatMap((parts) => parts.flames),
    glows: engineParts.flatMap((parts) => parts.glows),
    exhaustPoints: engineParts.flatMap((parts) => parts.exhaustPoints),
  }
}

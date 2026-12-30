import * as THREE from 'three'
import { hash2, fbm2 } from '../utils/noise'
import type { Terrain } from './Terrain'

/** GPU-friendly instanced procedural trees / scrub. */
export class Foliage {
  readonly group = new THREE.Group()

  constructor(
    terrain: Terrain,
    count = 900,
    cityCenter = new THREE.Vector3(180, 0, 120),
  ) {
    this.group.name = 'proceduralFoliage'
    this.scatter(terrain, count, cityCenter)
  }

  private scatter(terrain: Terrain, count: number, cityCenter: THREE.Vector3) {
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.28, 1, 5)
    trunkGeo.translate(0, 0.5, 0)
    const canopyGeo = new THREE.ConeGeometry(1, 2.2, 6)
    canopyGeo.translate(0, 1.6, 0)
    const broadleafGeo = new THREE.SphereGeometry(1, 8, 6)
    broadleafGeo.translate(0, 1.45, 0)

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.9, metalness: 0.05 })
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x2f6b38,
      roughness: 0.85,
      metalness: 0.05,
      flatShading: true,
    })

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count)
    const pines = new THREE.InstancedMesh(canopyGeo, canopyMat, count)
    const broadleaves = new THREE.InstancedMesh(broadleafGeo, canopyMat, count)
    trunks.castShadow = true
    pines.castShadow = true
    broadleaves.castShadow = true

    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    let placed = 0
    let pineCount = 0
    let broadleafCount = 0
    let attempts = 0
    // Broad forest regions spread across the expanded map, with overlapping
    // groves to create continuous woodland rather than isolated tree patches.
    const groves = [
      [-3900, -3600], [-3300, 900], [-2700, 3900],
      [-1800, -2400], [-900, 3000], [-300, -4500],
      [900, -3300], [1500, 2400], [2400, -900],
      [3300, 3600], [4200, -2700], [4800, 1200],
      [-4500, 2400], [600, 4500], [3900, 900],
      [-2400, 0], [2100, -4200], [4500, 4200],
    ]

    while (placed < count && attempts < count * 8) {
      attempts++
      const x = (hash2(attempts * 0.17, placed * 0.31) - 0.5) * terrain.size * 0.85
      const z = (hash2(placed * 0.23, attempts * 0.11) - 0.5) * terrain.size * 0.85
      // Concentrate woodland into groves and leave a buffer around the city.
      if (x > 450) continue
      if (Math.hypot(x - cityCenter.x, z - cityCenter.z) < 495) continue

      const h = terrain.getHeight(x, z)
      if (h < 2 || h > 55) continue
      const density = fbm2(x * 0.02, z * 0.02)
      let groveStrength = 0
      for (const [gx, gz] of groves) {
        groveStrength = Math.max(groveStrength, 1 - Math.hypot(x - gx, z - gz) / 720)
      }
      if (density < 0.24 && groveStrength < 0.38) continue

      const scale = 0.9 + hash2(x, z) * 2.6
      const rot = hash2(z, x) * Math.PI * 2

      dummy.position.set(x, h, z)
      dummy.scale.set(scale * 0.7, scale, scale * 0.7)
      dummy.rotation.set(0, rot, 0)
      dummy.updateMatrix()
      trunks.setMatrixAt(placed, dummy.matrix)

      dummy.scale.set(scale, scale, scale)
      dummy.updateMatrix()
      const green = 0.35 + hash2(x * 2, z * 2) * 0.4
      color.setRGB(0.12 + green * 0.15, 0.35 + green * 0.45, 0.12 + green * 0.1)
      if (hash2(x * 0.7, z * 0.7) > 0.48) {
        broadleaves.setMatrixAt(broadleafCount, dummy.matrix)
        broadleaves.setColorAt(broadleafCount++, color)
      } else {
        pines.setMatrixAt(pineCount, dummy.matrix)
        pines.setColorAt(pineCount++, color)
      }
      placed++
    }

    trunks.count = placed
    pines.count = pineCount
    broadleaves.count = broadleafCount
    trunks.instanceMatrix.needsUpdate = true
    pines.instanceMatrix.needsUpdate = true
    broadleaves.instanceMatrix.needsUpdate = true
    if (pines.instanceColor) pines.instanceColor.needsUpdate = true
    if (broadleaves.instanceColor) broadleaves.instanceColor.needsUpdate = true

    this.group.add(trunks)
    this.group.add(pines, broadleaves)

    // Low scrub bushes (billboard-ish cones)
    const scrubCount = Math.floor(count * 0.8)
    const scrub = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.8, 5, 4),
      new THREE.MeshStandardMaterial({ color: 0x3d6a32, roughness: 0.95, flatShading: true }),
      scrubCount,
    )
    let s = 0
    for (let i = 0; i < scrubCount * 4 && s < scrubCount; i++) {
      const x = (hash2(i * 1.9, 7.2) - 0.5) * terrain.size * 0.8
      const z = (hash2(3.3, i * 2.1) - 0.5) * terrain.size * 0.8
      if (x > 420) continue
      if (Math.hypot(x - cityCenter.x, z - cityCenter.z) < 165) continue
      const h = terrain.getHeight(x, z)
      if (h < 1 || h > 35) continue
      const sc = 0.4 + hash2(i, x) * 1.1
      dummy.position.set(x, h + sc * 0.3, z)
      dummy.scale.set(sc, sc * 0.6, sc)
      dummy.rotation.set(0, hash2(z, i) * 6, 0)
      dummy.updateMatrix()
      scrub.setMatrixAt(s++, dummy.matrix)
    }
    scrub.count = s
    scrub.instanceMatrix.needsUpdate = true
    this.group.add(scrub)
  }
}

import * as THREE from 'three'
import type { Terrain } from './Terrain'

/** Inter-city highway links that follow the landscape and join the city arterial roads. */
export class CityRoads {
  readonly group = new THREE.Group()

  constructor(terrain: Terrain, centers: THREE.Vector3[], mobile = false) {
    const shoulder = new THREE.MeshStandardMaterial({ color: 0x77766e, roughness: 1 })
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x30383d, roughness: 0.94, metalness: 0.02 })
    const line = new THREE.MeshBasicMaterial({ color: 0xe7dfbd })
    const links: [number, number][] = []
    // Connect the 3x3 city layout horizontally and vertically as one continuous network.
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const index = row * 3 + col
        if (col < 2) links.push([index, index + 1])
        if (row < 2) links.push([index, index + 3])
      }
    }

    const addStrip = (curve: THREE.CatmullRomCurve3, width: number, material: THREE.Material, yOffset: number) => {
      const segments = mobile ? 56 : 100
      const positions: number[] = []
      const indices: number[] = []
      for (let i = 0; i <= segments; i++) {
        const t = i / segments
        const p = curve.getPoint(t)
        const tangent = curve.getTangent(t).normalize()
        const side = new THREE.Vector3(-tangent.z, 0, tangent.x)
        // Sample both road edges independently so the ribbon follows cross-slope
        // instead of being buried by the uphill side of a mountain.
        const leftX = p.x + side.x * width * 0.5
        const leftZ = p.z + side.z * width * 0.5
        const rightX = p.x - side.x * width * 0.5
        const rightZ = p.z - side.z * width * 0.5
        const leftY = terrain.getHeight(leftX, leftZ) + yOffset
        const rightY = terrain.getHeight(rightX, rightZ) + yOffset
        positions.push(leftX, leftY, leftZ)
        positions.push(rightX, rightY, rightZ)
        if (i < segments) {
          const a = i * 2
          indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
        }
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    for (const [a, b] of links) {
      const from = centers[a]
      const to = centers[b]
      const dx = to.x - from.x
      const dz = to.z - from.z
      const length = Math.hypot(dx, dz)
      const nx = -dz / length
      const nz = dx / length
      const bend = ((a * 17 + b * 11) % 2 ? 1 : -1) * Math.min(260, length * 0.075)
      const points = [
        new THREE.Vector3(from.x, 0, from.z),
        new THREE.Vector3(from.x + dx * 0.28 + nx * bend, 0, from.z + dz * 0.28 + nz * bend),
        new THREE.Vector3((from.x + to.x) * 0.5 + nx * bend * 0.72, 0, (from.z + to.z) * 0.5 + nz * bend * 0.72),
        new THREE.Vector3(from.x + dx * 0.72 + nx * bend * 0.25, 0, from.z + dz * 0.72 + nz * bend * 0.25),
        new THREE.Vector3(to.x, 0, to.z),
      ]
      const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
      addStrip(curve, 31, shoulder, 1.15)
      addStrip(curve, 21, asphalt, 1.42)
      // Broken center markings follow the same curved spline.
      const dashCount = mobile ? 34 : 60
      for (let i = 0; i < dashCount; i++) {
        const t = (i + 0.5) / dashCount
        const p = curve.getPoint(t)
        const tangent = curve.getTangent(t)
        const dash = new THREE.Mesh(new THREE.BoxGeometry(8, 0.055, 0.28), line)
        dash.position.set(p.x, terrain.getHeight(p.x, p.z) + 1.5, p.z)
        dash.rotation.y = -Math.atan2(tangent.z, tangent.x)
        this.group.add(dash)
      }
    }
  }
}

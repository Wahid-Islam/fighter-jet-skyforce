import * as THREE from 'three'
import type { Terrain } from './Terrain'

/** Regional highway graph connecting nearby city edges, not array-order neighbours. */
export class CityRoads {
  readonly group = new THREE.Group()

  constructor(terrain: Terrain, centers: THREE.Vector3[], mobile = false, cityRadii?: number[]) {
    const shoulder = new THREE.MeshStandardMaterial({ color: 0x77766e, roughness: 1 })
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x30383d, roughness: 0.94, metalness: 0.02 })
    const line = new THREE.MeshBasicMaterial({ color: 0xe7dfbd })

    // Build a short, geographically sensible road graph: first a minimum
    // spanning tree (all cities reachable), then the four shortest extra links.
    const candidates: { a: number; b: number; distance: number }[] = []
    for (let a = 0; a < centers.length; a++) {
      for (let b = a + 1; b < centers.length; b++) {
        candidates.push({ a, b, distance: centers[a].distanceTo(centers[b]) })
      }
    }
    candidates.sort((a, b) => a.distance - b.distance)
    const parent = centers.map((_, i) => i)
    const root = (n: number): number => parent[n] === n ? n : (parent[n] = root(parent[n]))
    const links: [number, number][] = []
    const chosen = new Set<string>()
    for (const edge of candidates) {
      const ra = root(edge.a), rb = root(edge.b)
      if (ra !== rb) {
        parent[ra] = rb
        links.push([edge.a, edge.b])
        chosen.add(edge.a + ':' + edge.b)
      }
      if (links.length === centers.length - 1) break
    }
    for (const edge of candidates) {
      if (links.length >= centers.length + 3) break
      const key = edge.a + ':' + edge.b
      if (!chosen.has(key)) {
        links.push([edge.a, edge.b])
        chosen.add(key)
      }
    }

    const addStrip = (curve: THREE.CatmullRomCurve3, width: number, material: THREE.Material, yOffset: number) => {
      const segments = mobile ? 72 : 132
      const positions: number[] = []
      const indices: number[] = []
      for (let i = 0; i <= segments; i++) {
        const p = curve.getPoint(i / segments)
        const tangent = curve.getTangent(i / segments).normalize()
        const side = new THREE.Vector3(-tangent.z, 0, tangent.x)
        const lx = p.x + side.x * width * 0.5, lz = p.z + side.z * width * 0.5
        const rx = p.x - side.x * width * 0.5, rz = p.z - side.z * width * 0.5
        positions.push(lx, terrain.getHeight(lx, lz) + yOffset, lz)
        positions.push(rx, terrain.getHeight(rx, rz) + yOffset, rz)
        if (i < segments) {
          const k = i * 2
          indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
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
      const from = centers[a], to = centers[b]
      const direction = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize()
      const normal = new THREE.Vector3(-direction.z, 0, direction.x)
      const startRadius = cityRadii?.[a] ?? 430
      const endRadius = cityRadii?.[b] ?? 430
      const start = from.clone().addScaledVector(direction, startRadius)
      const finish = to.clone().addScaledVector(direction, -endRadius)
      const length = start.distanceTo(finish)
      const bend = Math.sin((a + 1) * 2.13 + (b + 1) * 0.71) * Math.min(150, length * 0.035)
      const curve = new THREE.CatmullRomCurve3([
        start,
        start.clone().lerp(finish, 0.28).addScaledVector(normal, bend),
        start.clone().lerp(finish, 0.72).addScaledVector(normal, bend * 0.65),
        finish,
      ], false, 'centripetal')
      addStrip(curve, 30, shoulder, 1.15)
      addStrip(curve, 20, asphalt, 1.42)

      const dashCount = mobile ? 36 : 68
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

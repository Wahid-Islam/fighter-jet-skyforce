import * as THREE from 'three'
import type { Terrain } from './Terrain'

/** Low-poly river and lake surfaces fitted to the terrain's carved channels. */
export class Waterways {
  readonly group = new THREE.Group()

  constructor(terrain: Terrain) {
    this.group.name = 'riverAndLakes'
    const water = new THREE.MeshPhysicalMaterial({
      color: 0x4d9da6,
      metalness: 0.06,
      roughness: 0.24,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    })

    this.group.add(this.makeRiver(terrain, water))
    for (const [x, z, radius] of [
      [-540, -870, 126],
      [270, 990, 162],
    ]) {
      const lake = new THREE.Mesh(new THREE.CircleGeometry(radius, 56), water)
      lake.rotation.x = -Math.PI / 2
      lake.position.set(x, terrain.getHeight(x, z) + 1.8, z)
      lake.receiveShadow = true
      this.group.add(lake)
    }
  }

  private makeRiver(terrain: Terrain, material: THREE.Material): THREE.Mesh {
    const sections = 96
    const vertices = new Float32Array((sections + 1) * 2 * 3)
    const indices: number[] = []

    for (let i = 0; i <= sections; i++) {
      const u = i / sections
      const x = THREE.MathUtils.lerp(-1710, 1080, u)
      const z = -600 + Math.sin(x * 0.002) * 195 + Math.sin(x * 0.0043333333) * 114
      const prevX = x - 1
      const nextX = x + 1
      const prevZ = -600 + Math.sin(prevX * 0.002) * 195 + Math.sin(prevX * 0.0043333333) * 114
      const nextZ = -600 + Math.sin(nextX * 0.002) * 195 + Math.sin(nextX * 0.0043333333) * 114
      const tangent = new THREE.Vector2(nextX - prevX, nextZ - prevZ).normalize()
      const side = new THREE.Vector2(-tangent.y, tangent.x)
      const width = 24 + Math.sin(u * Math.PI * 12) * 6.6
      const surfaceY = terrain.getHeight(x, z) + 1.25

      for (let edge = 0; edge < 2; edge++) {
        const sign = edge === 0 ? -1 : 1
        const index = (i * 2 + edge) * 3
        vertices[index] = x + side.x * width * sign
        vertices[index + 1] = surfaceY
        vertices[index + 2] = z + side.y * width * sign
      }

      if (i < sections) {
        const a = i * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return new THREE.Mesh(geometry, material)
  }
}

import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { riverCenterZ } from './Terrain'
import type { Terrain } from './Terrain'

/** Procedural river surfaces with real planar reflection strips. */
export class Waterways {
  readonly group = new THREE.Group()

  constructor(terrain: Terrain, mobile = false) {
    this.group.name = 'riverAndLakes'
    const water = this.createWaterMaterial()
    this.group.add(this.makeRiver(terrain, water))

    for (const [x, z, radius] of [
      [-540, -870, 126],
      [270, 990, 162],
    ]) {
      const lake = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), water)
      lake.rotation.x = -Math.PI / 2
      lake.position.set(x, terrain.getHeight(x, z) + 1.8, z)
      lake.receiveShadow = true
      this.group.add(lake)
    }

    // Several short planar captures follow the river bend; fewer/lower resolution on phones.
    const reflectionCount = mobile ? 2 : 5
    const textureSize = mobile ? 256 : 512
    for (let i = 0; i < reflectionCount; i++) {
      const x = THREE.MathUtils.lerp(-1320, 780, (i + 0.5) / reflectionCount)
      const z = riverCenterZ(x)
      const tangent = Math.atan2(riverCenterZ(x + 8) - riverCenterZ(x - 8), 16)
      const mirror = new Reflector(new THREE.PlaneGeometry(mobile ? 330 : 470, 66), {
        textureWidth: textureSize,
        textureHeight: textureSize,
        clipBias: 0.002,
        color: 0x789ba0,
      })
      mirror.rotation.set(-Math.PI / 2, 0, -tangent)
      mirror.position.set(x, terrain.getHeight(x, z) + 1.62, z)
      const mirrorMaterial = Array.isArray(mirror.material) ? mirror.material[0] : mirror.material
      mirrorMaterial.transparent = true
      mirrorMaterial.opacity = 0.3
      mirror.renderOrder = 3
      this.group.add(mirror)
    }
  }

  private createWaterMaterial(): THREE.MeshPhysicalMaterial {
    const size = 96
    const data = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4
        const wave = Math.sin(x * 0.42 + Math.sin(y * 0.19) * 2.1) * 0.5 + 0.5
        const cross = Math.sin(y * 0.31 + x * 0.08) * 0.5 + 0.5
        data[i] = 128 + Math.round((wave - 0.5) * 48)
        data[i + 1] = 128 + Math.round((cross - 0.5) * 42)
        data[i + 2] = 246
        data[i + 3] = 255
      }
    }
    const normalMap = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping
    normalMap.repeat.set(5, 3)
    normalMap.needsUpdate = true
    return new THREE.MeshPhysicalMaterial({
      color: 0x4f8790,
      vertexColors: true,
      metalness: 0.12,
      roughness: 0.19,
      normalMap,
      normalScale: new THREE.Vector2(0.42, 0.32),
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      envMapIntensity: 1.25,
    })
  }

  private makeRiver(terrain: Terrain, material: THREE.MeshPhysicalMaterial): THREE.Mesh {
    const sections = 160
    const vertices = new Float32Array((sections + 1) * 2 * 3)
    const colors = new Float32Array((sections + 1) * 2 * 3)
    const indices: number[] = []
    const bank = new THREE.Color(0x557c72)
    const deep = new THREE.Color(0x244f64)
    const shallow = new THREE.Color(0x75a9a4)

    for (let i = 0; i <= sections; i++) {
      const u = i / sections
      const x = THREE.MathUtils.lerp(-1710, 1080, u)
      const z = riverCenterZ(x)
      const tangent = new THREE.Vector2(16, riverCenterZ(x + 8) - riverCenterZ(x - 8)).normalize()
      const side = new THREE.Vector2(-tangent.y, tangent.x)
      const width = 31 + Math.sin(u * Math.PI * 9) * 7 + Math.sin(u * Math.PI * 23) * 2.5
      const surfaceY = terrain.getHeight(x, z) + 1.35

      for (let edge = 0; edge < 2; edge++) {
        const sign = edge === 0 ? -1 : 1
        const index = (i * 2 + edge) * 3
        const edgeMix = edge === 0 ? 0.16 : 0.16
        vertices[index] = x + side.x * width * sign
        vertices[index + 1] = surfaceY + Math.sin(u * 38 + edge) * 0.045
        vertices[index + 2] = z + side.y * width * sign
        const color = deep.clone().lerp(shallow, 0.28 + 0.22 * Math.sin(u * 19 + edge * 1.7))
          .lerp(bank, edgeMix)
        colors[index] = color.r
        colors[index + 1] = color.g
        colors[index + 2] = color.b
      }

      if (i < sections) {
        const a = i * 2
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
      }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const river = new THREE.Mesh(geometry, material)
    river.receiveShadow = true
    river.renderOrder = 2
    return river
  }
}

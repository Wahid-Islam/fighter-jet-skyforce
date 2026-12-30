import * as THREE from 'three'
import { ridgedFbm2, fbm2 } from '../utils/noise'

export function riverCenterZ(x: number): number {
  const natural = -600 + Math.sin(x * 0.002) * 195 + Math.sin(x * 0.0043333333) * 114
  // The river bends around the main city instead of cutting through its blocks.
  const cityClearance = -860 * Math.exp(-Math.pow((x - 180) / 760, 2))
  return natural + cityClearance
}

export class Terrain {
  readonly mesh: THREE.Mesh
  readonly size: number
  readonly segments: number
  private heights: Float32Array
  private flatAreas: { x: number; z: number; radius: number; transition: number; height: number }[]

  constructor(
    size = 1200,
    segments = 192,
    flatAreas: { x: number; z: number; radius: number; transition: number; heightOffset?: number }[] = [],
  ) {
    this.size = size
    this.segments = segments
    this.flatAreas = flatAreas.map((area) => ({
      ...area,
      height: this.rawHeight(area.x, area.z) + (area.heightOffset ?? 0),
    }))
    const geo = new THREE.PlaneGeometry(size, size, segments, segments)
    geo.rotateX(-Math.PI / 2)

    const pos = geo.attributes.position as THREE.BufferAttribute
    this.heights = new Float32Array((segments + 1) * (segments + 1))
    const colors = new Float32Array(pos.count * 3)

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = this.sampleHeight(x, z)
      pos.setY(i, h)
      const ix = Math.round(((x + size / 2) / size) * segments)
      const iz = Math.round(((z + size / 2) / size) * segments)
      this.heights[iz * (segments + 1) + ix] = h

      // Layered muted earth tones: broad biome variation plus fine soil mottling.
      // Vertex colours keep the terrain detailed without costly texture maps.
      const broad = fbm2(x * 0.006, z * 0.006, 4)
      const detail = fbm2(x * 0.028 + 31, z * 0.028 - 17, 3)
      const ridgeNoise = ridgedFbm2(x * 0.009, z * 0.009, 3)
      const lowland = 1 - THREE.MathUtils.smoothstep(h, 8, 58)
      const rock = THREE.MathUtils.smoothstep(h, 22, 68)
      const snow = THREE.MathUtils.smoothstep(h, 128, 205)
      const ice = THREE.MathUtils.smoothstep(h, 190, 270)
      const dryPatch = THREE.MathUtils.smoothstep(broad * 0.72 + detail * 0.28, 0.43, 0.68)

      const grassR = 0.17 + broad * 0.055 + detail * 0.025
      const grassG = 0.225 + broad * 0.075 + detail * 0.035
      const grassB = 0.115 + broad * 0.035 + detail * 0.018
      const dryR = 0.29 + detail * 0.055
      const dryG = 0.255 + detail * 0.045
      const dryB = 0.17 + detail * 0.025
      const rockR = 0.34 + ridgeNoise * 0.075
      const rockG = 0.325 + ridgeNoise * 0.07
      const rockB = 0.285 + ridgeNoise * 0.06

      let r = THREE.MathUtils.lerp(grassR, dryR, dryPatch * lowland)
      let g = THREE.MathUtils.lerp(grassG, dryG, dryPatch * lowland)
      let blue = THREE.MathUtils.lerp(grassB, dryB, dryPatch * lowland)
      r = THREE.MathUtils.lerp(r, rockR, rock)
      g = THREE.MathUtils.lerp(g, rockG, rock)
      blue = THREE.MathUtils.lerp(blue, rockB, rock)
      r = THREE.MathUtils.lerp(r, 0.72, snow)
      g = THREE.MathUtils.lerp(g, 0.73, snow)
      blue = THREE.MathUtils.lerp(blue, 0.69, snow)
      r = THREE.MathUtils.lerp(r, 0.82, ice)
      g = THREE.MathUtils.lerp(g, 0.9, ice)
      blue = THREE.MathUtils.lerp(blue, 0.96, ice)
      const mottling = 0.91 + detail * 0.18
      colors[i * 3] = r * mottling
      colors[i * 3 + 1] = g * mottling
      colors[i * 3 + 2] = blue * mottling
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()

    // Small seamless procedural PBR maps add fine soil grain and surface relief.
    const texSize = 96
    const roughData = new Uint8Array(texSize * texSize * 4)
    const normalData = new Uint8Array(texSize * texSize * 4)
    for (let y = 0; y < texSize; y++) {
      for (let x = 0; x < texSize; x++) {
        const i = (y * texSize + x) * 4
        const n = fbm2(x * 0.12 + 3.7, y * 0.12 - 8.1, 3)
        roughData[i] = roughData[i + 1] = roughData[i + 2] = 176 + Math.round(n * 65)
        roughData[i + 3] = 255
        const nx = fbm2(x * 0.16 + 11, y * 0.16, 2) - 0.5
        const ny = fbm2(x * 0.16, y * 0.16 + 17, 2) - 0.5
        normalData[i] = 128 + Math.round(nx * 46)
        normalData[i + 1] = 128 + Math.round(ny * 46)
        normalData[i + 2] = 248
        normalData[i + 3] = 255
      }
    }
    const roughMap = new THREE.DataTexture(roughData, texSize, texSize, THREE.RGBAFormat)
    roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping
    roughMap.repeat.set(36, 36)
    roughMap.needsUpdate = true
    const normalMap = new THREE.DataTexture(normalData, texSize, texSize, THREE.RGBAFormat)
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping
    normalMap.repeat.set(36, 36)
    normalMap.needsUpdate = true

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughnessMap: roughMap,
      normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      metalness: 0.0,
      roughness: 1.0,
      flatShading: false,
      envMapIntensity: 0.45,
    })

    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.receiveShadow = true
    this.mesh.castShadow = false
    this.mesh.name = 'ridgedTerrain'
  }

  sampleHeight(x: number, z: number): number {
    let height = this.rawHeight(x, z)
    const riverZ = riverCenterZ(x)
    const channel = 1 - THREE.MathUtils.smoothstep(Math.abs(z - riverZ), 24, 84)
    height -= channel * 5

    for (const area of this.flatAreas) {
      const distance = Math.hypot(x - area.x, z - area.z)
      const blend = 1 - THREE.MathUtils.smoothstep(distance, area.radius, area.radius + area.transition)
      height = THREE.MathUtils.lerp(height, area.height, blend)
    }
    return height
  }

  private rawHeight(x: number, z: number): number {
    // Coastal falloff toward ocean basin on +X side
    const coast = THREE.MathUtils.smoothstep(x, 80, 220)
    const ridge = ridgedFbm2(x * 0.0035 + 10, z * 0.0035) * 112
    const hills = fbm2(x * 0.008, z * 0.008, 4) * 21
    const detail = ridgedFbm2(x * 0.018, z * 0.018, 3) * 7
    // A dominant alpine massif with a broad shoulder and steep, glaciated summit.
    const mainPeak = 205 * Math.exp(-(
      Math.pow((x - 1850) / 610, 2) + Math.pow((z + 1550) / 760, 2)
    ) * 0.5)
    // Secondary high ridges make several other mountain groups more imposing.
    const secondaryPeaks =
      76 * Math.exp(-(Math.pow((x + 2450) / 720, 2) + Math.pow((z - 1750) / 680, 2)) * 0.5) +
      62 * Math.exp(-(Math.pow((x - 4100) / 650, 2) + Math.pow((z - 2500) / 720, 2)) * 0.5) +
      54 * Math.exp(-(Math.pow((x + 900) / 760, 2) + Math.pow((z + 4400) / 620, 2)) * 0.5)
    const basin = -12 * coast
    return ridge + hills + detail + mainPeak + secondaryPeaks + basin - 8
  }

  getHeight(x: number, z: number): number {
    const half = this.size / 2
    if (Math.abs(x) > half || Math.abs(z) > half) return this.sampleHeight(x, z)
    const u = (x + half) / this.size
    const v = (z + half) / this.size
    const sx = u * this.segments
    const sz = v * this.segments
    const x0 = Math.floor(sx)
    const z0 = Math.floor(sz)
    const fx = sx - x0
    const fz = sz - z0
    const stride = this.segments + 1
    const h00 = this.heights[z0 * stride + x0] ?? 0
    const h10 = this.heights[z0 * stride + Math.min(x0 + 1, this.segments)] ?? 0
    const h01 = this.heights[Math.min(z0 + 1, this.segments) * stride + x0] ?? 0
    const h11 = this.heights[Math.min(z0 + 1, this.segments) * stride + Math.min(x0 + 1, this.segments)] ?? 0
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(h00, h10, fx),
      THREE.MathUtils.lerp(h01, h11, fx),
      fz,
    )
  }
}

function lerp3(a: number, b: number, c: number, tSand: number, tRock: number, tSnow: number): number {
  const base = a * tSand + (1 - tSand) * THREE.MathUtils.lerp(0.22, b, tRock)
  return THREE.MathUtils.lerp(base, c, tSnow)
}

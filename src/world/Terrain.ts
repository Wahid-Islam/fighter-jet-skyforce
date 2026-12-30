import * as THREE from 'three'
import { ridgedFbm2, fbm2 } from '../utils/noise'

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
    const grass = new THREE.Color(0x648a48)

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const h = this.sampleHeight(x, z)
      pos.setY(i, h)
      const ix = Math.round(((x + size / 2) / size) * segments)
      const iz = Math.round(((z + size / 2) / size) * segments)
      this.heights[iz * (segments + 1) + ix] = h

      // Slope / altitude coloring for PBR-ish look via vertex colors
      const n = ridgedFbm2(x * 0.004, z * 0.004)
      const snow = THREE.MathUtils.smoothstep(h, 45, 85)
      const rock = THREE.MathUtils.smoothstep(h, 8, 40)
      const sand = 1 - THREE.MathUtils.smoothstep(h, 1, 8)
      const r = lerp3(0.45, 0.35, 0.82, sand, rock, snow) + n * 0.05
      const g = lerp3(0.42, 0.32, 0.84, sand, rock, snow) + n * 0.04
      const b = lerp3(0.28, 0.3, 0.88, sand, rock, snow)
      const lowland = 1 - THREE.MathUtils.smoothstep(h, 5, 45)
      colors[i * 3] = THREE.MathUtils.lerp(r, grass.r, lowland * 0.85)
      colors[i * 3 + 1] = THREE.MathUtils.lerp(g, grass.g, lowland * 0.85)
      colors[i * 3 + 2] = THREE.MathUtils.lerp(b, grass.b, lowland * 0.85)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.08,
      roughness: 0.92,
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
    const riverZ = -600 + Math.sin(x * 0.002) * 195 + Math.sin(x * 0.0043333333) * 114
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
    const ridge = ridgedFbm2(x * 0.0035 + 10, z * 0.0035) * 95
    const hills = fbm2(x * 0.008, z * 0.008, 4) * 18
    const detail = ridgedFbm2(x * 0.018, z * 0.018, 3) * 6
    const basin = -12 * coast
    return ridge + hills + detail + basin - 8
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

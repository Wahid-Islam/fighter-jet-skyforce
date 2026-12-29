import * as THREE from 'three'
import { softDot } from '../utils/softDot'

type Particle = {
  pos: THREE.Vector3
  vel: THREE.Vector3
  life: number
  maxLife: number
  size: number
  color: THREE.Color
  type: 'exhaust' | 'muzzle' | 'explosion' | 'debris'
}

/** CPU particle simulation (exhaust, muzzle flash, explosions). */
export class ParticleSystem {
  readonly points: THREE.Points
  private particles: Particle[] = []
  private readonly max: number
  private positions: Float32Array
  private colors: Float32Array
  private sizes: Float32Array

  constructor(max = 1200) {
    this.max = max
    this.positions = new Float32Array(max * 3)
    this.colors = new Float32Array(max * 3)
    this.sizes = new Float32Array(max)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3))
    geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1))

    const mat = new THREE.PointsMaterial({
      map: softDot(),
      size: 1.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    })

    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    this.points.name = 'particleSim'
  }

  emitExhaust(origin: THREE.Vector3, backDir: THREE.Vector3, boost: number) {
    const n = boost > 0.5 ? 4 : 2
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.max) this.particles.shift()
      const jitter = new THREE.Vector3(
        (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.4,
      )
      this.particles.push({
        pos: origin.clone().add(jitter),
        vel: backDir.clone().multiplyScalar(18 + boost * 30).add(jitter.multiplyScalar(6)),
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
        size: 1.2 + boost * 1.5,
        color: new THREE.Color().setHSL(0.08 - boost * 0.04, 1, 0.55 + Math.random() * 0.2),
        type: 'exhaust',
      })
    }
  }

  emitMuzzle(origin: THREE.Vector3, dir: THREE.Vector3) {
    for (let i = 0; i < 8; i++) {
      if (this.particles.length >= this.max) this.particles.shift()
      this.particles.push({
        pos: origin.clone(),
        vel: dir
          .clone()
          .multiplyScalar(40 + Math.random() * 40)
          .add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(10)),
        life: 0,
        maxLife: 0.08 + Math.random() * 0.08,
        size: 0.8,
        color: new THREE.Color(1, 0.85, 0.4),
        type: 'muzzle',
      })
    }
  }

  explode(origin: THREE.Vector3, power = 1) {
    const n = Math.floor(40 * power)
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.max) this.particles.shift()
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
      this.particles.push({
        pos: origin.clone(),
        vel: dir.multiplyScalar(20 + Math.random() * 50 * power),
        life: 0,
        maxLife: 0.4 + Math.random() * 0.8,
        size: 1.5 + Math.random() * 2,
        color: new THREE.Color().setHSL(0.05 + Math.random() * 0.08, 1, 0.5),
        type: 'explosion',
      })
    }
  }

  update(dt: number) {
    let write = 0
    for (const p of this.particles) {
      p.life += dt
      if (p.life >= p.maxLife) continue
      p.vel.y -= (p.type === 'debris' ? 18 : 2) * dt
      p.pos.addScaledVector(p.vel, dt)
      const t = p.life / p.maxLife
      const fade = 1 - t
      this.positions[write * 3] = p.pos.x
      this.positions[write * 3 + 1] = p.pos.y
      this.positions[write * 3 + 2] = p.pos.z
      this.colors[write * 3] = p.color.r * fade
      this.colors[write * 3 + 1] = p.color.g * fade * (p.type === 'exhaust' ? 0.7 : 1)
      this.colors[write * 3 + 2] = p.color.b * fade * 0.5
      this.sizes[write] = p.size * (0.5 + fade)
      this.particles[write] = p
      write++
    }
    this.particles.length = write
    const geo = this.points.geometry
    geo.setDrawRange(0, write)
    ;(geo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    ;(geo.attributes.color as THREE.BufferAttribute).needsUpdate = true
    ;(geo.attributes.size as THREE.BufferAttribute).needsUpdate = true
  }
}

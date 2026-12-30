import * as THREE from 'three'
import { Jet, type JetDesign } from '../aircraft/Jet'
import { Input } from '../controls/Input'
import { Terrain } from '../world/Terrain'
import { Ocean } from '../world/Ocean'
import { City } from '../world/City'
import { CityRoads } from '../world/CityRoads'
import { Foliage } from '../world/Foliage'
import { Waterways } from '../world/Waterways'
import { Clouds } from '../world/Clouds'
import { ParticleSystem } from '../effects/Particles'
import { VaporTrails } from '../effects/Vapor'
import { PostFX } from '../post/PostFX'
import { Enemy } from './Enemy'
import { clamp } from '../utils/noise'

type Bullet = {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  life: number
}

export class Game {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private clock = new THREE.Clock()
  private input: Input
  private jet = new Jet()
  private terrain!: Terrain
  private cities: City[] = []
  private ocean!: Ocean
  private clouds!: Clouds
  private particles!: ParticleSystem
  private vapor!: VaporTrails
  private post!: PostFX
  private sunDir = new THREE.Vector3(0.45, 0.75, 0.3).normalize()
  private sunLight!: THREE.DirectionalLight

  private velocity = new THREE.Vector3(40, 0, 0)
  private airspeed = 40
  private throttle = 0.65
  private hp = 100
  private score = 0
  private running = false
  private bullets: Bullet[] = []
  private enemyBullets: Bullet[] = []
  private missiles: Bullet[] = []
  private enemies: Enemy[] = []
  private fireCooldown = 0
  private missileCooldown = 0
  private cameraYaw = 0
  private cameraPitch = 0
  private crashTimer = 0
  private exhaustBuf: THREE.Vector3[] = []
  private mobile = false
  private camOffset = new THREE.Vector3(-24, 8, 0)
  private verticalVelocity = 0
  private heading = 0

  private el = {
    speed: document.getElementById('speed-val')!,
    alt: document.getElementById('alt-val')!,
    score: document.getElementById('score-val')!,
    thrust: document.getElementById('thrust-bar')!,
    hp: document.getElementById('hp-bar')!,
    badges: document.getElementById('fx-badges')!,
    radar: document.getElementById('radar') as HTMLCanvasElement,
    loader: document.getElementById('loader')!,
    overlay: document.getElementById('overlay')!,
  }

  constructor(canvas: HTMLCanvasElement) {
    this.mobile =
      document.body.classList.contains('touch') ||
      window.matchMedia('(pointer: coarse)').matches ||
      window.innerWidth < 800

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.mobile,
      powerPreference: 'high-performance',
      alpha: false,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.mobile ? 1.1 : 1.5))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = !this.mobile
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 16800)
    this.input = new Input(canvas)

    this.buildWorld()
    this.post = new PostFX(this.renderer, this.scene, this.camera)
    this.post.setQuality(this.mobile)
    this.post.sunWorld.set(600, 800, 400)

    this.showFxBadges()
    this.bindUi()
    window.addEventListener('resize', () => this.onResize())
    this.el.loader.classList.add('hidden')
    this.animate()
  }

  private showFxBadges() {
    const features = [
      'PBR Jet',
      'Ridged Terrain',
      'Procedural Foliage',
      'Particles',
      'Procedural City',
      'SSR',
      'Ocean Spectrum',
      'Ray-marched Vapor',
      'Volumetric Clouds',
      'God Rays',
      'Anamorphic Lens',
    ]
    this.el.badges.innerHTML = features.map((f) => `<span>${f}</span>`).join('')
  }

  private bindUi() {
    const designs: { id: JetDesign; name: string }[] = [
      { id: 'kestrel', name: 'Kestrel' },
      { id: 'wraith', name: 'Wraith' },
      { id: 'halberd', name: 'Halberd' },
    ]
    for (const design of designs) {
      document.getElementById(`jet-${design.id}`)?.addEventListener('click', () => {
        const position = this.jet.group.position.clone()
        const rotation = this.jet.group.rotation.clone()
        this.scene.remove(this.jet.group)
        this.jet = new Jet(design.id)
        this.jet.group.position.copy(position)
        this.jet.group.rotation.copy(rotation)
        this.scene.add(this.jet.group)
        for (const button of document.querySelectorAll<HTMLButtonElement>('.jet-choice')) {
          button.setAttribute('aria-pressed', String(button.id === `jet-${design.id}`))
        }
      })
    }

    const enterFullscreen = async () => {
      const app = document.getElementById('app')
      try {
        if (!document.fullscreenElement && app?.requestFullscreen) {
          await app.requestFullscreen({ navigationUI: 'hide' })
        }
        const orientation = screen.orientation as ScreenOrientation & { lock?: (value: string) => Promise<void> }
        if (document.fullscreenElement && orientation.lock) {
          try { await orientation.lock('landscape') } catch { /* Browser may not allow orientation lock. */ }
        }
      } catch {
        // iOS Safari uses Home Screen standalone mode instead of element fullscreen.
      }
      this.updateFullscreenButton()
    }

    document.getElementById('btn-fullscreen')?.addEventListener('click', async () => {
      if (document.fullscreenElement) await document.exitFullscreen?.()
      else await enterFullscreen()
      this.updateFullscreenButton()
    })
    document.addEventListener('fullscreenchange', () => this.updateFullscreenButton())

    document.getElementById('btn-start')?.addEventListener('click', () => {
      void enterFullscreen()
      this.el.overlay.classList.add('hidden')
      this.running = true
      this.clock.start()
    })
  }

  private updateFullscreenButton() {
    const button = document.getElementById('btn-fullscreen')
    if (!button) return
    button.textContent = document.fullscreenElement ? '⛶ EXIT' : '⛶ FULL'
    button.setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen')
  }

  private buildWorld() {
    this.scene.background = new THREE.Color(0x8fbce8)
    this.scene.fog = new THREE.FogExp2(0xbcd0e0, 0.00015)

    // Hemisphere + sun for PBR
    const hemi = new THREE.HemisphereLight(0xbfdfff, 0x3a2a18, 0.55)
    this.scene.add(hemi)

    this.sunLight = new THREE.DirectionalLight(0xfff0d0, 2.2)
    this.sunLight.position.copy(this.sunDir).multiplyScalar(400)
    this.sunLight.castShadow = !this.mobile
    if (this.sunLight.castShadow) {
      this.sunLight.shadow.mapSize.set(1024, 1024)
      this.sunLight.shadow.camera.near = 10
      this.sunLight.shadow.camera.far = 900
      this.sunLight.shadow.camera.left = -220
      this.sunLight.shadow.camera.right = 220
      this.sunLight.shadow.camera.top = 220
      this.sunLight.shadow.camera.bottom = -220
    }
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    // Env map for PBR reflections (procedural PMREM from scene lights)
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const envScene = new THREE.Scene()
    envScene.add(new THREE.HemisphereLight(0xaaccff, 0x443311, 1))
    const sun = new THREE.DirectionalLight(0xffe6bb, 2)
    sun.position.copy(this.sunDir)
    envScene.add(sun)
    const envTex = pmrem.fromScene(envScene, 0.04).texture
    this.scene.environment = envTex
    pmrem.dispose()

    const segs = this.mobile ? 448 : 864
    const cityCenters = [
      new THREE.Vector3(180, 0, 120),
      new THREE.Vector3(-3600, 0, -3600),
      new THREE.Vector3(-3600, 0, 0),
      new THREE.Vector3(-3600, 0, 3600),
      new THREE.Vector3(0, 0, -3900),
      new THREE.Vector3(0, 0, 3900),
      new THREE.Vector3(3600, 0, -3600),
      new THREE.Vector3(3600, 0, 0),
      new THREE.Vector3(3600, 0, 3600),
    ]
    this.terrain = new Terrain(14400, segs, [
      ...cityCenters.map((center, index) => ({
        x: center.x,
        z: center.z,
        radius: index === 0 ? 990 : 520,
        transition: index === 0 ? 330 : 220,
      })),
      { x: -540, z: -870, radius: 126, transition: 90, heightOffset: -7 },
      { x: 270, z: 990, radius: 162, transition: 102, heightOffset: -8 },
    ])
    this.scene.add(this.terrain.mesh)

    this.ocean = new Ocean(this.mobile)
    this.scene.add(this.ocean.mesh)

    this.scene.add(new Waterways(this.terrain, this.mobile).group)
    this.cities = cityCenters.map((center, index) => {
      const isMainCity = index === 0
      const city = new City(
        this.terrain,
        center,
        isMainCity ? 1 : 0.68,
        isMainCity ? 24 : 18,
        index,
      )
      this.scene.add(city.group)
      return city
    })
    this.scene.add(new CityRoads(this.terrain, cityCenters, this.mobile, cityCenters.map((_, index) => index === 0 ? 570 : 300)).group)
    const cityCenter = cityCenters[0]

    const foliageCount = this.mobile ? 9000 : 32400
    this.scene.add(new Foliage(this.terrain, foliageCount, cityCenters).group)

    this.clouds = new Clouds(this.mobile ? 0.25 : 0.45)
    this.scene.add(this.clouds.mesh)

    this.particles = new ParticleSystem(this.mobile ? 240 : 900)
    this.scene.add(this.particles.points)

    this.vapor = new VaporTrails()
    // Deliberately keep condensation ribbons disabled: the old bright white slabs
    // sat directly behind the aircraft and obscured the flight view.
    this.vapor.group.visible = false

    // Start high above the main city, with the terrain height included.
    this.jet.group.position.set(180, this.terrain.getHeight(180, 120) + 285, 120)
    this.scene.add(this.jet.group)

    this.spawnEnemies()
  }

  private spawnEnemies() {
    // Distribute the squad around the player in a full 360-degree search area.
    // Each wave gets a new spread, so enemies are not lined up in front.
    const player = this.jet.group.position
    const spots = [
      { angle: 0.35, distance: 760, height: 145 },
      { angle: 2.05, distance: 980, height: -95 },
      { angle: 3.7, distance: 650, height: 210 },
      { angle: 5.25, distance: 1080, height: -165 },
    ]
    for (const spot of spots) {
      const angle = spot.angle + (Math.random() - 0.5) * 0.9
      const distance = spot.distance + (Math.random() - 0.5) * 260
      const position = player.clone().add(new THREE.Vector3(
        Math.cos(angle) * distance,
        spot.height + (Math.random() - 0.5) * 110,
        Math.sin(angle) * distance,
      ))
      position.x = clamp(position.x, -this.terrain.size * 0.43, this.terrain.size * 0.43)
      position.z = clamp(position.z, -this.terrain.size * 0.43, this.terrain.size * 0.43)
      position.y = Math.max(this.terrain.getHeight(position.x, position.z) + 100, position.y)
      const e = new Enemy(position)
      this.enemies.push(e)
      this.scene.add(e.mesh)
    }
  }

  private onResize() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.post.resize(w, h)
  }

  private animate = () => {
    requestAnimationFrame(this.animate)
    const dt = Math.min(this.clock.getDelta(), 0.05)
    const t = this.clock.elapsedTime

    if (this.running) this.update(dt, t)
    else {
      // Idle orbit preview
      this.jet.group.rotation.y = t * 0.25
      this.camera.position.set(
        this.jet.group.position.x - 16,
        this.jet.group.position.y + 5,
        this.jet.group.position.z + Math.sin(t * 0.4) * 6,
      )
      this.camera.lookAt(this.jet.group.position)
    }

    this.ocean.update(t, this.sunDir)
    this.clouds.update(t, this.sunDir, this.camera)
    this.post.render(t)
  }

  private update(dt: number, t: number) {
    if (this.crashTimer > 0) {
      this.crashTimer -= dt
      this.particles.update(dt)
      this.updateHud(this.airspeed)
      if (this.crashTimer <= 0) this.respawn()
      return
    }
    const inp = this.input.sample()
    const damp = (current: number, target: number, rate: number) =>
      current + (target - current) * (1 - Math.exp(-rate * dt))
    this.verticalVelocity = damp(this.verticalVelocity, -inp.pitch * 12, 6)

    // Throttle
    if (inp.throttleDelta) this.throttle = clamp(this.throttle + inp.throttleDelta * dt, 0.15, 1)
    if (inp.boost) this.throttle = clamp(this.throttle + dt * 0.35, 0.15, 1)
    if (inp.brake) this.throttle = clamp(this.throttle - dt * 0.9, 0.15, 1)

    const targetSpeed = 32 + this.throttle * 48 + (inp.boost ? 18 : 0)

    // Flight dynamics (arcade)
    const jet = this.jet.group
    const turnRate = inp.roll * 1.2 + inp.yaw * 0.65
    this.heading = Math.atan2(
      Math.sin(this.heading - turnRate * dt),
      Math.cos(this.heading - turnRate * dt),
    )
    const pitchAngle = clamp(this.verticalVelocity * 0.035, -0.42, 0.42)
    jet.rotation.set(
      -inp.roll * 0.48,
      this.heading,
      pitchAngle,
      'YXZ',
    )

    const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(jet.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(jet.quaternion)
    this.airspeed = THREE.MathUtils.lerp(this.airspeed, targetSpeed, 1 - Math.exp(-dt * 2.4))
    this.velocity.copy(forward).multiplyScalar(this.airspeed)
    this.velocity.y += this.verticalVelocity

    // Mild gravity when slow
    if (this.airspeed < 28) this.velocity.y -= (28 - this.airspeed) * 0.15 * dt

    jet.position.addScaledVector(this.velocity, dt)
    jet.position.z = clamp(jet.position.z, -this.terrain.size * 0.46, this.terrain.size * 0.46)
    // Buildings are solid collision volumes, not decorative scenery.
    if (this.cities.some((city) => city.collidesSphere(jet.position, 3.6))) this.hp = 0

    // Terrain collision
    const ground = this.terrain.getHeight(jet.position.x, jet.position.z) + 2.5
    if (jet.position.y < ground) {
      jet.position.y = ground
      this.hp -= 25 * dt
      this.velocity.y = Math.abs(this.velocity.y) * 0.3
      this.verticalVelocity = Math.max(0, this.verticalVelocity)
    }
    if (jet.position.y > 420) {
      jet.position.y = 420
      this.verticalVelocity = Math.min(0, this.verticalVelocity)
    }

    this.jet.setAfterburner(inp.boost ? 1 : this.throttle * 0.55)

    // Exhaust particles + vapor
    this.jet.getExhaustWorld(this.exhaustBuf)
    const back = forward.clone().multiplyScalar(-1)
    for (const p of this.exhaustBuf) {
      if (inp.boost) this.particles.emitExhaust(p, back, 1)
    }
    // Wingtip vapor anchors
    const wingTips = [
      jet.localToWorld(new THREE.Vector3(-0.5, 0, 3.8)),
      jet.localToWorld(new THREE.Vector3(-0.5, 0, -3.8)),
      ...this.exhaustBuf,
    ]
    const vaporIntensity = clamp((this.airspeed - 35) / 55, 0, 1) * (0.4 + Math.abs(inp.roll) * 0.8)
    // Vapor ribbons are disabled for a clean, unobstructed chase camera.

    // Weapons
    this.fireCooldown -= dt
    this.missileCooldown -= dt
    if (inp.missile && this.missileCooldown <= 0 && this.missiles.length < 4) {
      this.missileCooldown = 1.35
      this.spawnMissile(forward)
    }
    if (inp.fire && this.fireCooldown <= 0) {
      this.fireCooldown = 0.09
      this.spawnBullet(forward)
      const muzzle = jet.localToWorld(new THREE.Vector3(3.5, 0, 0))
      this.particles.emitMuzzle(muzzle, forward)
    }

    this.updateBullets(dt)
    this.updateMissiles(dt)
    this.updateEnemies(dt, forward)
    this.updateEnemyBullets(dt)
    this.particles.update(dt)

    // Camera chase + look
    this.cameraYaw += inp.lookX
    this.cameraPitch = clamp(this.cameraPitch + inp.lookY, -0.9, 0.9)
    const orbitOffset = new THREE.Vector3(
      this.camOffset.x,
      this.camOffset.y + Math.sin(this.cameraPitch) * 10,
      this.camOffset.z,
    ).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.cameraYaw)
    const desiredCam = jet.localToWorld(orbitOffset)
    this.camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 6))
    const lookAt = jet.position.clone().add(forward.clone().multiplyScalar(3)).add(up.clone().multiplyScalar(1.0))
    this.camera.lookAt(lookAt)

    // Sun follows for shadow
    this.sunLight.position.copy(jet.position).add(this.sunDir.clone().multiplyScalar(350))
    this.sunLight.target.position.copy(jet.position)
    this.sunLight.target.updateMatrixWorld()

    this.updateHud(this.airspeed)
    if (this.hp <= 0) this.beginPlayerExplosion()
  }

  private spawnMissile(forward: THREE.Vector3) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.34, 2.8, 8),
      new THREE.MeshStandardMaterial({ color: 0xc8d2d8, metalness: 0.72, roughness: 0.34, emissive: 0x301008 }),
    )
    mesh.position.copy(this.jet.group.position).add(forward.clone().multiplyScalar(5))
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), forward)
    this.scene.add(mesh)
    this.missiles.push({ mesh, vel: forward.clone().multiplyScalar(185).addScaledVector(this.velocity, 0.25), life: 4.2 })
  }

  private updateMissiles(dt: number) {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const missile = this.missiles[i]
      missile.life -= dt
      // Unguided missile: preserve its launch direction and travel straight.
      missile.mesh.position.addScaledVector(missile.vel, dt)
      missile.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), missile.vel.clone().normalize())
      let remove = missile.life <= 0
      const target = this.enemies.find((enemy) => enemy.alive && missile.mesh.position.distanceTo(enemy.mesh.position) < 6)
      if (target) {
        if (target.hit(30)) {
          this.score += 100
          this.particles.explode(target.mesh.position, 1.8)
        } else {
          this.particles.explode(missile.mesh.position, 0.8)
        }
        remove = true
      }
      if (remove) {
        if (missile.life <= 0) this.particles.explode(missile.mesh.position, 0.35)
        this.scene.remove(missile.mesh)
        missile.mesh.geometry.dispose()
        ;(missile.mesh.material as THREE.Material).dispose()
        this.missiles.splice(i, 1)
      }
    }
  }

  private spawnBullet(forward: THREE.Vector3) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffee88 }),
    )
    mesh.position.copy(this.jet.group.position).add(forward.clone().multiplyScalar(4))
    const vel = forward.clone().multiplyScalar(360).add(this.velocity)
    this.scene.add(mesh)
    this.bullets.push({ mesh, vel, life: 1.8 })
  }

  private updateBullets(dt: number) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]
      b.life -= dt
      b.mesh.position.addScaledVector(b.vel, dt)
      let hit = false
      for (const e of this.enemies) {
        if (!e.alive) continue
        if (b.mesh.position.distanceTo(e.mesh.position) < 5.5) {
          if (e.hit(12)) {
            this.score += 100
            this.particles.explode(e.mesh.position, 1.2)
          } else {
            this.particles.explode(b.mesh.position, 0.25)
          }
          hit = true
          break
        }
      }
      if (b.life <= 0 || hit) {
        this.scene.remove(b.mesh)
        b.mesh.geometry.dispose()
        ;(b.mesh.material as THREE.Material).dispose()
        this.bullets.splice(i, 1)
      }
    }
  }

  private updateEnemies(dt: number, playerForward: THREE.Vector3) {
    for (const e of this.enemies) {
      e.update(dt, this.jet.group.position, playerForward, this.velocity)
      if (!e.alive) continue
      if (e.mesh.position.distanceTo(this.jet.group.position) < 4.5) {
        this.hp = 0
      }
      const shot = e.fireAt(this.jet.group.position, this.velocity)
      if (shot) this.spawnEnemyBullet(shot.origin, shot.direction)
    }
    // Respawn wave
    if (this.enemies.every((e) => !e.alive)) {
      for (const e of this.enemies) this.removeEnemy(e)
      this.enemies = []
      this.spawnEnemies()
      this.score += 500
    }
  }

  private removeEnemy(enemy: Enemy) {
    this.scene.remove(enemy.mesh)
    enemy.mesh.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (material instanceof THREE.MeshStandardMaterial) material.map?.dispose()
        material.dispose()
      }
    })
  }

  private spawnEnemyBullet(origin: THREE.Vector3, direction: THREE.Vector3) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.38, 2.7, 8),
      new THREE.MeshStandardMaterial({ color: 0xd4d9dc, metalness: 0.62, roughness: 0.4, emissive: 0x3b1007 }),
    )
    mesh.position.copy(origin)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction)
    this.scene.add(mesh)
    this.enemyBullets.push({
      mesh,
      vel: direction.multiplyScalar(110),
      life: 4.0,
    })
  }

  private updateEnemyBullets(dt: number) {
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const bullet = this.enemyBullets[i]
      bullet.life -= dt
      const seek = this.jet.group.position.clone().sub(bullet.mesh.position).normalize().multiplyScalar(138)
      bullet.vel.lerp(seek, 1 - Math.exp(-dt * 1.4))
      bullet.mesh.position.addScaledVector(bullet.vel, dt)
      bullet.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), bullet.vel.clone().normalize())
      if (bullet.mesh.position.distanceTo(this.jet.group.position) < 4.2) {
        this.hp -= 8
        this.particles.explode(bullet.mesh.position, 0.8)
        bullet.life = 0
      }
      if (bullet.life <= 0) {
        this.scene.remove(bullet.mesh)
        bullet.mesh.geometry.dispose()
        ;(bullet.mesh.material as THREE.Material).dispose()
        this.enemyBullets.splice(i, 1)
      }
    }
  }

  private updateHud(speed: number) {
    this.el.speed.textContent = String(Math.round(speed * 4.2))
    this.el.alt.textContent = String(Math.round(this.jet.group.position.y * 12))
    this.el.score.textContent = String(this.score)
    this.el.thrust.style.width = `${Math.round(this.throttle * 100)}%`
    this.el.hp.style.width = `${Math.round(clamp(this.hp, 0, 100))}%`
    this.updateRadar()
  }

  private updateRadar() {
    const canvas = this.el.radar
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const size = canvas.width
    const center = size / 2
    const radius = center - 10
    const range = 240
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = 'rgba(7, 18, 30, 0.72)'
    ctx.beginPath()
    ctx.arc(center, center, radius + 5, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = 'rgba(126, 240, 255, 0.42)'
    ctx.lineWidth = 1
    for (const scale of [0.5, 1]) {
      ctx.beginPath()
      ctx.arc(center, center, radius * scale, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(center - radius, center)
    ctx.lineTo(center + radius, center)
    ctx.moveTo(center, center - radius)
    ctx.lineTo(center, center + radius)
    ctx.stroke()

    ctx.fillStyle = '#7ef0ff'
    ctx.beginPath()
    ctx.moveTo(center, center - 7)
    ctx.lineTo(center - 5, center + 5)
    ctx.lineTo(center + 5, center + 5)
    ctx.closePath()
    ctx.fill()

    const localEnemy = new THREE.Vector3()
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue
      localEnemy.copy(enemy.mesh.position)
      this.jet.group.worldToLocal(localEnemy)
      const x = (localEnemy.z / range) * radius
      const y = (-localEnemy.x / range) * radius
      const distance = Math.hypot(x, y)
      const scale = distance > radius - 5 ? (radius - 5) / distance : 1
      ctx.fillStyle = '#ff5b50'
      ctx.beginPath()
      ctx.arc(center + x * scale, center + y * scale, 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  private beginPlayerExplosion() {
    if (this.crashTimer > 0 || !this.jet.group.visible) return
    this.crashTimer = 2.25
    this.jet.group.visible = false
    this.particles.explode(this.jet.group.position, 4.2)
    this.particles.explode(this.jet.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 2.0)
  }

  private respawn() {
    this.jet.group.visible = true
    this.crashTimer = 0
    this.hp = 100
    // Respawn at the same elevated overlook above the main city.
    this.jet.group.position.set(180, this.terrain.getHeight(180, 120) + 285, 120)
    this.jet.group.rotation.set(0, 0, 0)
    this.velocity.set(40, 0, 0)
    this.airspeed = 40
    this.verticalVelocity = 0
    this.heading = 0
    this.cameraYaw = 0
    this.cameraPitch = 0
    this.throttle = 0.65
    this.score = Math.max(0, this.score - 200)
    for (const enemyBullet of this.enemyBullets) {
      this.scene.remove(enemyBullet.mesh)
      enemyBullet.mesh.geometry.dispose()
      ;(enemyBullet.mesh.material as THREE.Material).dispose()
    }
    this.enemyBullets = []
    for (const missile of this.missiles) {
      this.scene.remove(missile.mesh)
      missile.mesh.geometry.dispose()
      ;(missile.mesh.material as THREE.Material).dispose()
    }
    this.missiles = []
    for (const enemy of this.enemies) this.removeEnemy(enemy)
    this.enemies = []
    this.spawnEnemies()
  }
}

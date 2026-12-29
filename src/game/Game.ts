import * as THREE from 'three'
import { Jet } from '../aircraft/Jet'
import { Input } from '../controls/Input'
import { Terrain } from '../world/Terrain'
import { Ocean } from '../world/Ocean'
import { City } from '../world/City'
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
  private ocean!: Ocean
  private clouds!: Clouds
  private particles!: ParticleSystem
  private vapor!: VaporTrails
  private post!: PostFX
  private sunDir = new THREE.Vector3(0.45, 0.75, 0.3).normalize()
  private sunLight!: THREE.DirectionalLight

  private velocity = new THREE.Vector3(40, 0, 0)
  private throttle = 0.65
  private hp = 100
  private score = 0
  private running = false
  private bullets: Bullet[] = []
  private enemyBullets: Bullet[] = []
  private enemies: Enemy[] = []
  private fireCooldown = 0
  private exhaustBuf: THREE.Vector3[] = []
  private mobile = false
  private camOffset = new THREE.Vector3(-8, 3.2, 0)
  private lateralVelocity = new THREE.Vector2()

  private el = {
    speed: document.getElementById('speed-val')!,
    alt: document.getElementById('alt-val')!,
    score: document.getElementById('score-val')!,
    thrust: document.getElementById('thrust-bar')!,
    hp: document.getElementById('hp-bar')!,
    badges: document.getElementById('fx-badges')!,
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = !this.mobile
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 2200)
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
    document.getElementById('btn-start')?.addEventListener('click', () => {
      this.el.overlay.classList.add('hidden')
      this.running = true
      this.clock.start()
    })
  }

  private buildWorld() {
    this.scene.background = new THREE.Color(0x8fbce8)
    this.scene.fog = new THREE.FogExp2(0xbcd0e0, 0.00045)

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

    const segs = this.mobile ? 128 : 192
    this.terrain = new Terrain(1200, segs, [
      { x: 180, z: 120, radius: 145, transition: 65 },
      { x: -180, z: -290, radius: 42, transition: 30, heightOffset: -7 },
      { x: 90, z: 330, radius: 54, transition: 34, heightOffset: -8 },
    ])
    this.scene.add(this.terrain.mesh)

    this.ocean = new Ocean(this.mobile)
    this.scene.add(this.ocean.mesh)

    this.scene.add(new Waterways(this.terrain).group)
    const cityCenter = new THREE.Vector3(180, 0, 120)
    this.scene.add(new City(this.terrain, cityCenter).group)

    const foliageCount = this.mobile ? 450 : 900
    this.scene.add(new Foliage(this.terrain, foliageCount, cityCenter).group)

    this.clouds = new Clouds(this.mobile ? 0.25 : 0.45)
    this.scene.add(this.clouds.mesh)

    this.particles = new ParticleSystem(this.mobile ? 450 : 900)
    this.scene.add(this.particles.points)

    this.vapor = new VaporTrails()
    this.scene.add(this.vapor.group)

    this.jet.group.position.set(-40, 80, 0)
    this.scene.add(this.jet.group)

    this.spawnEnemies()
  }

  private spawnEnemies() {
    const spots = [
      new THREE.Vector3(42, 10, 22),
      new THREE.Vector3(55, -8, -28),
      new THREE.Vector3(78, 16, -4),
      new THREE.Vector3(96, -14, 34),
      new THREE.Vector3(120, 24, -40),
      new THREE.Vector3(142, -18, 2),
    ]
    for (const p of spots) {
      const e = new Enemy(this.jet.group.position.clone().add(p))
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
    const inp = this.input.sample()
    const damp = (current: number, target: number, rate: number) =>
      current + (target - current) * (1 - Math.exp(-rate * dt))
    this.lateralVelocity.x = damp(this.lateralVelocity.x, inp.roll * 16, 6)
    this.lateralVelocity.y = damp(this.lateralVelocity.y, -inp.pitch * 12, 6)

    // Throttle
    if (inp.throttleDelta) this.throttle = clamp(this.throttle + inp.throttleDelta * dt, 0.15, 1)
    if (inp.boost) this.throttle = clamp(this.throttle + dt * 0.5, 0.15, 1)
    if (inp.brake) this.throttle = clamp(this.throttle - dt * 0.7, 0.15, 1)

    const maxSpeed = 90 + this.throttle * 140 + (inp.boost ? 80 : 0)
    const targetSpeed = maxSpeed * (0.35 + this.throttle * 0.65)

    // Flight dynamics (arcade)
    const jet = this.jet.group
    // This model faces +X; steering velocity maps to bank, heading, and pitch.
    jet.rotation.set(
      -this.lateralVelocity.x * 0.022,
      -this.lateralVelocity.x * 0.05,
      this.lateralVelocity.y * 0.035,
      'YXZ',
    )
    jet.rotateY(-inp.yaw * 0.65 * dt)

    const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(jet.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(jet.quaternion)
    const speed = this.velocity.length()
    const newSpeed = THREE.MathUtils.lerp(speed, targetSpeed, 1 - Math.exp(-dt * 1.5))
    this.velocity.copy(forward).multiplyScalar(newSpeed)
    this.velocity.z += this.lateralVelocity.x
    this.velocity.y += this.lateralVelocity.y

    // Mild gravity when slow
    if (newSpeed < 50) this.velocity.y -= (50 - newSpeed) * 0.15 * dt

    jet.position.addScaledVector(this.velocity, dt)
    jet.position.z = clamp(jet.position.z, -this.terrain.size * 0.46, this.terrain.size * 0.46)

    // Terrain collision
    const ground = this.terrain.getHeight(jet.position.x, jet.position.z) + 2.5
    if (jet.position.y < ground) {
      jet.position.y = ground
      this.hp -= 25 * dt
      this.velocity.y = Math.abs(this.velocity.y) * 0.3
      this.lateralVelocity.y = Math.max(0, this.lateralVelocity.y)
    }
    if (jet.position.y > 420) {
      jet.position.y = 420
      this.lateralVelocity.y = Math.min(0, this.lateralVelocity.y)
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
    const vaporIntensity = clamp((newSpeed - 60) / 120, 0, 1) * (0.4 + Math.abs(inp.roll) * 0.8)
    this.vapor.update(t, wingTips, forward, vaporIntensity + (inp.boost ? 0.5 : 0), this.camera)

    // Weapons
    this.fireCooldown -= dt
    if (inp.fire && this.fireCooldown <= 0) {
      this.fireCooldown = 0.09
      this.spawnBullet(forward)
      const muzzle = jet.localToWorld(new THREE.Vector3(3.5, 0, 0))
      this.particles.emitMuzzle(muzzle, forward)
    }

    this.updateBullets(dt)
    this.updateEnemies(dt)
    this.updateEnemyBullets(dt)
    this.particles.update(dt)

    // Camera chase + look
    const desiredCam = jet.localToWorld(
      new THREE.Vector3(
        this.camOffset.x,
        this.camOffset.y + inp.lookY * 8,
        this.camOffset.z + inp.lookX * 10,
      ),
    )
    this.camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 6))
    const lookAt = jet.position.clone().add(forward.clone().multiplyScalar(12)).add(up.clone().multiplyScalar(1.2))
    this.camera.lookAt(lookAt)

    // Sun follows for shadow
    this.sunLight.position.copy(jet.position).add(this.sunDir.clone().multiplyScalar(350))
    this.sunLight.target.position.copy(jet.position)
    this.sunLight.target.updateMatrixWorld()

    this.updateHud(newSpeed)
    if (this.hp <= 0) this.respawn()
  }

  private spawnBullet(forward: THREE.Vector3) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffee88 }),
    )
    mesh.position.copy(this.jet.group.position).add(forward.clone().multiplyScalar(4))
    const vel = forward.clone().multiplyScalar(320).add(this.velocity)
    this.scene.add(mesh)
    this.bullets.push({ mesh, vel, life: 1.4 })
  }

  private updateBullets(dt: number) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]
      b.life -= dt
      b.mesh.position.addScaledVector(b.vel, dt)
      let hit = false
      for (const e of this.enemies) {
        if (!e.alive) continue
        if (b.mesh.position.distanceTo(e.mesh.position) < 3.5) {
          if (e.hit(18)) {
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

  private updateEnemies(dt: number) {
    for (const e of this.enemies) {
      e.update(dt, this.jet.group.position)
      if (!e.alive) continue
      if (e.mesh.position.distanceTo(this.jet.group.position) < 4) {
        this.hp -= 30 * dt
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
      for (const material of materials) material.dispose()
    })
  }

  private spawnEnemyBullet(origin: THREE.Vector3, direction: THREE.Vector3) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff653d }),
    )
    mesh.position.copy(origin)
    this.scene.add(mesh)
    this.enemyBullets.push({
      mesh,
      vel: direction.multiplyScalar(180),
      life: 1.3,
    })
  }

  private updateEnemyBullets(dt: number) {
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const bullet = this.enemyBullets[i]
      bullet.life -= dt
      bullet.mesh.position.addScaledVector(bullet.vel, dt)
      if (bullet.mesh.position.distanceTo(this.jet.group.position) < 3.2) {
        this.hp -= 12
        this.particles.explode(bullet.mesh.position, 0.35)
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
  }

  private respawn() {
    this.hp = 100
    this.jet.group.position.set(-40, 100, 0)
    this.jet.group.rotation.set(0, 0, 0)
    this.velocity.set(40, 0, 0)
    this.lateralVelocity.set(0, 0)
    this.throttle = 0.65
    this.score = Math.max(0, this.score - 200)
    for (const enemyBullet of this.enemyBullets) {
      this.scene.remove(enemyBullet.mesh)
      enemyBullet.mesh.geometry.dispose()
      ;(enemyBullet.mesh.material as THREE.Material).dispose()
    }
    this.enemyBullets = []
    for (const enemy of this.enemies) this.removeEnemy(enemy)
    this.enemies = []
    this.spawnEnemies()
  }
}

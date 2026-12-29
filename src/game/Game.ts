import * as THREE from 'three'
import { Jet } from '../aircraft/Jet'
import { Input } from '../controls/Input'
import { Terrain } from '../world/Terrain'
import { Ocean } from '../world/Ocean'
import { City } from '../world/City'
import { Foliage } from '../world/Foliage'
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
  private enemies: Enemy[] = []
  private fireCooldown = 0
  private exhaustBuf: THREE.Vector3[] = []
  private mobile = false
  private camOffset = new THREE.Vector3(-14, 4.5, 0)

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.mobile ? 1.5 : 2))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = !this.mobile
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.5, 2200)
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
    this.scene.background = new THREE.Color(0x6aa4d8)
    this.scene.fog = new THREE.FogExp2(0x87b4d8, 0.00055)

    // Hemisphere + sun for PBR
    const hemi = new THREE.HemisphereLight(0xbfdfff, 0x3a2a18, 0.55)
    this.scene.add(hemi)

    this.sunLight = new THREE.DirectionalLight(0xfff0d0, 2.2)
    this.sunLight.position.copy(this.sunDir).multiplyScalar(400)
    this.sunLight.castShadow = !this.mobile
    if (this.sunLight.castShadow) {
      this.sunLight.shadow.mapSize.set(2048, 2048)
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
    this.terrain = new Terrain(1200, segs)
    this.scene.add(this.terrain.mesh)

    this.ocean = new Ocean()
    this.scene.add(this.ocean.mesh)

    this.scene.add(new City().group)

    const foliageCount = this.mobile ? 450 : 900
    this.scene.add(new Foliage(this.terrain, foliageCount).group)

    this.clouds = new Clouds(this.mobile ? 0.45 : 1)
    this.scene.add(this.clouds.mesh)

    this.particles = new ParticleSystem(this.mobile ? 700 : 1400)
    this.scene.add(this.particles.points)

    this.vapor = new VaporTrails()
    this.scene.add(this.vapor.group)

    this.jet.group.position.set(-40, 80, 0)
    this.scene.add(this.jet.group)

    this.spawnEnemies()
  }

  private spawnEnemies() {
    const spots = [
      new THREE.Vector3(80, 90, 60),
      new THREE.Vector3(-100, 110, -120),
      new THREE.Vector3(40, 100, -180),
      new THREE.Vector3(-220, 85, 40),
      new THREE.Vector3(120, 130, 140),
      new THREE.Vector3(-60, 95, 200),
    ]
    for (const p of spots) {
      const e = new Enemy(p)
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

    // Throttle
    if (inp.throttleDelta) this.throttle = clamp(this.throttle + inp.throttleDelta * dt, 0.15, 1)
    if (inp.boost) this.throttle = clamp(this.throttle + dt * 0.5, 0.15, 1)
    if (inp.brake) this.throttle = clamp(this.throttle - dt * 0.7, 0.15, 1)

    const maxSpeed = 90 + this.throttle * 140 + (inp.boost ? 80 : 0)
    const targetSpeed = maxSpeed * (0.35 + this.throttle * 0.65)

    // Flight dynamics (arcade)
    const jet = this.jet.group
    jet.rotateZ(-inp.roll * 1.8 * dt)
    jet.rotateX(inp.pitch * 1.5 * dt)
    jet.rotateY(-inp.yaw * 0.9 * dt)

    const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(jet.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(jet.quaternion)
    const speed = this.velocity.length()
    const newSpeed = THREE.MathUtils.lerp(speed, targetSpeed, 1 - Math.exp(-dt * 1.5))
    this.velocity.copy(forward).multiplyScalar(newSpeed)

    // Mild gravity when slow
    if (newSpeed < 50) this.velocity.y -= (50 - newSpeed) * 0.15 * dt

    jet.position.addScaledVector(this.velocity, dt)

    // Terrain collision
    const ground = this.terrain.getHeight(jet.position.x, jet.position.z) + 2.5
    if (jet.position.y < ground) {
      jet.position.y = ground
      this.hp -= 25 * dt
      this.velocity.y = Math.abs(this.velocity.y) * 0.3
    }
    if (jet.position.y > 420) jet.position.y = 420

    this.jet.setAfterburner(inp.boost ? 1 : this.throttle * 0.55)

    // Exhaust particles + vapor
    this.jet.getExhaustWorld(this.exhaustBuf)
    const back = forward.clone().multiplyScalar(-1)
    for (const p of this.exhaustBuf) {
      this.particles.emitExhaust(p, back, inp.boost ? 1 : this.throttle)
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
    const lookAt = jet.position.clone().add(forward.clone().multiplyScalar(18)).add(up.clone().multiplyScalar(1.5))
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
    }
    // Respawn wave
    if (this.enemies.every((e) => !e.alive)) {
      for (const e of this.enemies) this.scene.remove(e.mesh)
      this.enemies = []
      this.spawnEnemies()
      this.score += 500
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
    this.throttle = 0.65
    this.score = Math.max(0, this.score - 200)
  }
}

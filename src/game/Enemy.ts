import * as THREE from 'three'

export class Enemy {
  readonly mesh: THREE.Group
  hp = 40
  alive = true
  velocity = new THREE.Vector3()
  private t = Math.random() * 100
  private fireCooldown = 0.35 + Math.random() * 0.8

  constructor(pos: THREE.Vector3) {
    this.mesh = new THREE.Group()
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.4, 2.4, 4, 8),
      new THREE.MeshStandardMaterial({
        color: 0xc74738,
        emissive: 0x3d0905,
        metalness: 0.55,
        roughness: 0.32,
      }),
    )
    body.rotation.z = Math.PI / 2
    body.castShadow = true
    this.mesh.add(body)
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.08, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x76251f, metalness: 0.45, roughness: 0.4 }),
    )
    wing.castShadow = true
    this.mesh.add(wing)
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 8),
      new THREE.MeshStandardMaterial({
        color: 0x74d9ff,
        emissive: 0x12354a,
        metalness: 0.25,
        roughness: 0.16,
      }),
    )
    canopy.scale.set(1.5, 0.7, 0.8)
    canopy.position.set(0.7, 0.34, 0)
    this.mesh.add(canopy)
    this.mesh.position.copy(pos)
    this.mesh.scale.setScalar(1.65)
  }

  update(dt: number, playerPos: THREE.Vector3, playerForward: THREE.Vector3) {
    if (!this.alive) return
    this.t += dt
    this.fireCooldown -= dt
    const interceptPoint = playerPos.clone().addScaledVector(playerForward, 42)
    const toPlayer = interceptPoint.sub(this.mesh.position)
    const dist = toPlayer.length()
    toPlayer.normalize()

    // Keep enemies in front of the player so they remain visible and attackable.
    const side = new THREE.Vector3().crossVectors(toPlayer, new THREE.Vector3(0, 1, 0)).normalize()
    const desired = toPlayer.multiplyScalar(dist > 120 ? 105 : dist < 25 ? -25 : 70).add(side.multiplyScalar(12))
    desired.y += Math.sin(this.t * 0.7) * 8
    this.velocity.lerp(desired, 1 - Math.exp(-dt * 2))
    this.mesh.position.addScaledVector(this.velocity, dt)

    const look = this.mesh.position.clone().add(this.velocity)
    this.mesh.lookAt(look)
    this.mesh.rotateY(Math.PI / 2)
  }

  fireAt(
    playerPos: THREE.Vector3,
    playerVelocity: THREE.Vector3,
  ): { origin: THREE.Vector3; direction: THREE.Vector3 } | null {
    if (!this.alive || this.fireCooldown > 0) return null
    const origin = this.mesh.localToWorld(new THREE.Vector3(2.4, 0, 0))
    const toPlayer = playerPos.clone().sub(origin)
    if (toPlayer.lengthSq() > 180 * 180) return null
    this.fireCooldown = 1.8 + Math.random() * 1.2
    const travelTime = Math.min(toPlayer.length() / 180, 1.1)
    const aimPoint = playerPos.clone().addScaledVector(playerVelocity, travelTime)
    return { origin, direction: aimPoint.sub(origin).normalize() }
  }

  hit(dmg: number): boolean {
    if (!this.alive) return false
    this.hp -= dmg
    if (this.hp <= 0) {
      this.alive = false
      this.mesh.visible = false
      return true
    }
    return false
  }
}

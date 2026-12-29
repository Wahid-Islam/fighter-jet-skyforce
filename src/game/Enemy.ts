import * as THREE from 'three'

export class Enemy {
  readonly mesh: THREE.Group
  hp = 40
  alive = true
  velocity = new THREE.Vector3()
  private t = Math.random() * 100

  constructor(pos: THREE.Vector3) {
    this.mesh = new THREE.Group()
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.4, 2.4, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x8b3030, metalness: 0.7, roughness: 0.35 }),
    )
    body.rotation.z = Math.PI / 2
    body.castShadow = true
    this.mesh.add(body)
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.08, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x5a2020, metalness: 0.5, roughness: 0.4 }),
    )
    this.mesh.add(wing)
    this.mesh.position.copy(pos)
    this.mesh.scale.setScalar(1.3)
  }

  update(dt: number, playerPos: THREE.Vector3) {
    if (!this.alive) return
    this.t += dt
    const toPlayer = playerPos.clone().sub(this.mesh.position)
    const dist = toPlayer.length()
    toPlayer.normalize()

    // Orbit / engage AI
    const side = new THREE.Vector3().crossVectors(toPlayer, new THREE.Vector3(0, 1, 0)).normalize()
    const desired = toPlayer.multiplyScalar(dist > 120 ? 55 : dist < 50 ? -20 : 30).add(side.multiplyScalar(28))
    desired.y += Math.sin(this.t * 0.7) * 8
    this.velocity.lerp(desired, 1 - Math.exp(-dt * 1.2))
    this.mesh.position.addScaledVector(this.velocity, dt)

    const look = this.mesh.position.clone().add(this.velocity)
    this.mesh.lookAt(look)
    this.mesh.rotateY(Math.PI / 2)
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

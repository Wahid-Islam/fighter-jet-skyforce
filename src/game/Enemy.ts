import * as THREE from 'three'
import { createJetModel } from '../aircraft/JetDesigns'

export class Enemy {
  readonly mesh: THREE.Group
  hp = 24
  alive = true
  velocity = new THREE.Vector3()
  private t = Math.random() * 100
  private fireCooldown = 5 + Math.random() * 3

  constructor(pos: THREE.Vector3) {
    this.mesh = new THREE.Group()
    const aircraft = createJetModel('kestrel')
    aircraft.model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (material instanceof THREE.MeshStandardMaterial && material.map) {
          material.color.set(0xd8332b)
        }
      }
    })
    this.mesh.add(aircraft.model)
    this.mesh.position.copy(pos)
    this.mesh.scale.setScalar(1.15)
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    playerVelocity: THREE.Vector3,
  ) {
    if (!this.alive) return
    this.t += dt
    this.fireCooldown -= dt
    const interceptPoint = playerPos.clone().addScaledVector(playerForward, 100)
    const toPlayer = interceptPoint.sub(this.mesh.position)
    const dist = toPlayer.length()
    toPlayer.normalize()

    // Hold a visible engagement distance instead of diving into the player.
    const side = new THREE.Vector3().crossVectors(toPlayer, new THREE.Vector3(0, 1, 0)).normalize()
    const correction = THREE.MathUtils.clamp((dist - 42) * 0.45, -24, 38)
    const desired = playerVelocity.clone().addScaledVector(toPlayer, correction).add(side.multiplyScalar(7))
    desired.y += Math.sin(this.t * 0.7) * 8
    this.velocity.lerp(desired, 1 - Math.exp(-dt * 2))
    this.mesh.position.addScaledVector(this.velocity, dt)

    const look = this.mesh.position.clone().add(this.velocity)
    this.mesh.lookAt(look)
    this.mesh.rotateY(-Math.PI / 2)
  }

  fireAt(
    playerPos: THREE.Vector3,
    playerVelocity: THREE.Vector3,
  ): { origin: THREE.Vector3; direction: THREE.Vector3 } | null {
    if (!this.alive || this.fireCooldown > 0) return null
    const origin = this.mesh.localToWorld(new THREE.Vector3(5, 0, 0))
    const toPlayer = playerPos.clone().sub(origin)
    if (toPlayer.lengthSq() > 150 * 150) return null
    this.fireCooldown = 6 + Math.random() * 3
    const travelTime = Math.min(toPlayer.length() / 125, 1.1)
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

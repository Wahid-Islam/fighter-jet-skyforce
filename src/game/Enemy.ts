import * as THREE from 'three'
import { createJetModel } from '../aircraft/JetDesigns'

export class Enemy {
  readonly mesh: THREE.Group
  hp = 24
  alive = true
  velocity = new THREE.Vector3()
  private t = Math.random() * 100
  private orbitPhase = Math.random() * Math.PI * 2
  private orbitRadius = 420 + Math.random() * 260
  private fireCooldown = 5 + Math.random() * 3

  constructor(pos: THREE.Vector3) {
    this.mesh = new THREE.Group()
    const aircraft = createJetModel('kestrel')
    aircraft.model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (material instanceof THREE.MeshStandardMaterial && material.map) {
          // Apply the red Kestrel livery from public/assets/kenney/Red Kestrel jet.html:
          // red/dark-red disruptive panels with a pale underside and dark nose.
          material.color.set(0xffffff)
          material.onBeforeCompile = (shader) => {
            shader.vertexShader = `varying vec3 vKestrelLocal;
` + shader.vertexShader.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
vKestrelLocal = transformed;`,
            )
            shader.fragmentShader = `varying vec3 vKestrelLocal;
` + shader.fragmentShader.replace(
              '#include <color_fragment>',
              `#include <color_fragment>
float panelNoise = sin(vKestrelLocal.x * 1.6 + sin(vKestrelLocal.z * 1.7) * 1.8)
  + sin(vKestrelLocal.z * 1.28 + sin(vKestrelLocal.x * 2.3) * 1.5);
vec3 redCamo = mix(vec3(0.43, 0.025, 0.02), vec3(0.78, 0.055, 0.04), smoothstep(-0.1, 0.45, panelNoise));
if (vKestrelLocal.y < -0.22) redCamo = vec3(0.62, 0.65, 0.66);
if (vKestrelLocal.z > 3.25) redCamo = vec3(0.12, 0.14, 0.16);
diffuseColor.rgb *= redCamo;`,
            )
          }
          material.customProgramCacheKey = () => 'red-kestrel-camo-v1'
          material.needsUpdate = true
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
    // Keep each enemy on its own moving orbit around the player.
    // Different phases/radii prevent the squad from collapsing into one point.
    const forward = playerForward.clone().normalize()
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
    if (right.lengthSq() < 0.01) right.set(0, 0, 1)
    const angle = this.orbitPhase + this.t * 0.16
    const radial = forward.clone().multiplyScalar(Math.cos(angle))
      .addScaledVector(right, Math.sin(angle))
    const target = playerPos.clone().addScaledVector(radial, this.orbitRadius)
    target.y += Math.sin(angle * 0.7 + this.t * 0.3) * 115
    const toTarget = target.sub(this.mesh.position)
    const dist = toTarget.length()
    const desired = toTarget.normalize().multiplyScalar(dist > 150 ? 105 : 72)
      .addScaledVector(right, Math.sin(this.t * 0.9 + this.orbitPhase) * 20)

    this.velocity.lerp(desired, 1 - Math.exp(-dt * 1.35))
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
    // Fire a fixed, non-leading shot. Players can evade by changing course.
    return { origin, direction: toPlayer.normalize() }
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

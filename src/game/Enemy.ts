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
          // Match the red Kestrel livery in public/assets/kenney/Red Kestrel jet.html:
          // red/dark-red disruptive panels with a pale underside and dark nose.
          material.color.set(0xffffff)
          material.onBeforeCompile = (shader) => {
            shader.vertexShader = `varying vec3 vKestrelWorld;
` + shader.vertexShader.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
vKestrelWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
            )
            shader.fragmentShader = `varying vec3 vKestrelWorld;
` + shader.fragmentShader.replace(
              '#include <color_fragment>',
              `#include <color_fragment>
float panelNoise = sin(vKestrelWorld.x * 1.6 + sin(vKestrelWorld.z * 1.7) * 1.8)
  + sin(vKestrelWorld.z * 1.28 + sin(vKestrelWorld.x * 2.3) * 1.5);
vec3 redCamo = mix(vec3(0.43, 0.025, 0.02), vec3(0.78, 0.055, 0.04), smoothstep(-0.1, 0.45, panelNoise));
if (vKestrelWorld.y < -0.22) redCamo = vec3(0.62, 0.65, 0.66);
if (vKestrelWorld.z > 3.25) redCamo = vec3(0.12, 0.14, 0.16);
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

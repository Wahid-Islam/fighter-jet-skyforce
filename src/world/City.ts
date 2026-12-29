import * as THREE from 'three'
import { hash2 } from '../utils/noise'

/** Instanced procedural downtown grid with window emissives. */
export class City {
  readonly group = new THREE.Group()

  constructor(center = new THREE.Vector3(-180, 0, 80)) {
    this.group.position.copy(center)
    this.group.name = 'proceduralCity'
    this.build()
  }

  private build() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshStandardMaterial({ color: 0x1a1f28, metalness: 0.2, roughness: 0.9 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = 0.05
    ground.receiveShadow = true
    this.group.add(ground)

    // Roads
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x0e1116, metalness: 0.1, roughness: 0.95 })
    for (let i = -4; i <= 4; i++) {
      const h = new THREE.Mesh(new THREE.PlaneGeometry(220, 8), roadMat)
      h.rotation.x = -Math.PI / 2
      h.position.set(0, 0.08, i * 24)
      this.group.add(h)
      const v = new THREE.Mesh(new THREE.PlaneGeometry(8, 220), roadMat)
      v.rotation.x = -Math.PI / 2
      v.position.set(i * 24, 0.08, 0)
      this.group.add(v)
    }

    const buildingGeo = new THREE.BoxGeometry(1, 1, 1)
    buildingGeo.translate(0, 0.5, 0)
    const count = 180
    const mesh = new THREE.InstancedMesh(
      buildingGeo,
      new THREE.MeshStandardMaterial({
        color: 0x6a7585,
        metalness: 0.55,
        roughness: 0.35,
        envMapIntensity: 1.2,
      }),
      count,
    )
    mesh.castShadow = true
    mesh.receiveShadow = true

    const windowGeo = new THREE.PlaneGeometry(1, 1)
    const windowMesh = new THREE.InstancedMesh(
      windowGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffe0a8,
        emissive: new THREE.Color(0xffc878),
        emissiveIntensity: 1.4,
        metalness: 0,
        roughness: 1,
        side: THREE.DoubleSide,
      }),
      count * 4,
    )

    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    let wIdx = 0

    let bi = 0
    for (let gx = -4; gx <= 4; gx++) {
      for (let gz = -4; gz <= 4; gz++) {
        if (Math.abs(gx) < 1 && Math.abs(gz) < 1) continue
        if (bi >= count) break
        const n = hash2(gx + 20, gz + 40)
        if (n < 0.12) continue

        const w = 6 + hash2(gx, gz) * 10
        const d = 6 + hash2(gz, gx) * 10
        const h = 12 + hash2(gx * 3.1, gz * 2.7) * 70
        const x = gx * 24 + (hash2(gx, gz + 1) - 0.5) * 4
        const z = gz * 24 + (hash2(gx + 2, gz) - 0.5) * 4

        dummy.position.set(x, 0, z)
        dummy.scale.set(w, h, d)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        mesh.setMatrixAt(bi, dummy.matrix)

        const tone = 0.35 + hash2(gx * 1.7, gz * 2.3) * 0.4
        color.setRGB(tone * 0.7, tone * 0.75, tone * 0.85)
        mesh.setColorAt(bi, color)

        // Emissive window strips on 4 sides
        for (let s = 0; s < 4 && wIdx < count * 4; s++) {
          const lit = hash2(gx + s, gz + bi) > 0.35
          if (!lit) continue
          dummy.scale.set(w * 0.7, h * 0.75, 1)
          dummy.position.set(x, h * 0.5, z)
          dummy.rotation.set(0, (s * Math.PI) / 2, 0)
          const offset = (s % 2 === 0 ? d : w) * 0.51 + 0.05
          dummy.translateZ(offset)
          dummy.updateMatrix()
          windowMesh.setMatrixAt(wIdx++, dummy.matrix)
        }
        bi++
      }
    }
    mesh.count = bi
    windowMesh.count = wIdx
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    windowMesh.instanceMatrix.needsUpdate = true

    this.group.add(mesh)
    this.group.add(windowMesh)

    // Helipad landmark
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(8, 8, 0.4, 24),
      new THREE.MeshStandardMaterial({ color: 0x333840, metalness: 0.4, roughness: 0.6 }),
    )
    pad.position.set(0, 0.2, 0)
    this.group.add(pad)
    const hMark = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.MeshBasicMaterial({ color: 0xffcc33, side: THREE.DoubleSide }),
    )
    hMark.rotation.x = -Math.PI / 2
    hMark.position.y = 0.45
    this.group.add(hMark)
  }
}

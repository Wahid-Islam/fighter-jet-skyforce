import * as THREE from 'three'

/** Procedural high-detail fighter with PBR materials. */
export class Jet {
  readonly group = new THREE.Group()
  readonly exhaustPoints: THREE.Object3D[] = []
  private afterburnerMats: THREE.MeshBasicMaterial[] = []
  private canopy!: THREE.Mesh

  constructor() {
    this.buildAirframe()
    this.group.name = 'playerJet'
  }

  private metal(color: number, metalness = 0.92, roughness = 0.28): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      metalness,
      roughness,
      envMapIntensity: 1.35,
    })
  }

  private paint(color: number, roughness = 0.42): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      metalness: 0.35,
      roughness,
      envMapIntensity: 1.1,
    })
  }

  private buildAirframe() {
    const fuselageMat = this.paint(0xb8c4d4, 0.38)
    const darkMat = this.paint(0x1a2330, 0.45)
    const accentMat = this.paint(0xc45a2c, 0.4)
    const panelMat = this.metal(0x8a96a8, 0.88, 0.32)
    const intakeMat = this.metal(0x111820, 0.95, 0.2)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x88c8ff,
      metalness: 0.05,
      roughness: 0.05,
      transmission: 0.55,
      thickness: 0.4,
      transparent: true,
      opacity: 0.85,
      envMapIntensity: 1.6,
    })

    // Fuselage (elongated capsule-like body)
    const fuse = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 4.2, 8, 16), fuselageMat)
    fuse.rotation.z = Math.PI / 2
    fuse.castShadow = true
    fuse.receiveShadow = true
    this.group.add(fuse)

    // Nose cone
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.6, 16), panelMat)
    nose.rotation.z = -Math.PI / 2
    nose.position.x = 3.1
    nose.castShadow = true
    this.group.add(nose)

    // Radar radome tip
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), darkMat)
    tip.position.x = 3.85
    this.group.add(tip)

    // Cockpit canopy
    this.canopy = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), glassMat)
    this.canopy.scale.set(1.15, 0.75, 0.9)
    this.canopy.position.set(0.85, 0.42, 0)
    this.group.add(this.canopy)

    // Canopy frame
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 24, Math.PI), darkMat)
    frame.rotation.y = Math.PI / 2
    frame.position.set(0.85, 0.38, 0)
    this.group.add(frame)

    // Main wings
    const wingShape = new THREE.Shape()
    wingShape.moveTo(0, 0)
    wingShape.lineTo(-2.2, 3.4)
    wingShape.lineTo(-0.4, 3.6)
    wingShape.lineTo(1.2, 0.2)
    wingShape.closePath()
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 })
    const wingL = new THREE.Mesh(wingGeo, fuselageMat)
    wingL.rotation.x = -Math.PI / 2
    wingL.position.set(-0.4, -0.05, 0)
    wingL.castShadow = true
    this.group.add(wingL)
    const wingR = wingL.clone()
    wingR.scale.z = -1
    this.group.add(wingR)

    // Leading-edge extensions
    const lex = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.9), accentMat)
    lex.position.set(1.2, 0.05, 0.55)
    lex.rotation.y = 0.35
    this.group.add(lex)
    const lexR = lex.clone()
    lexR.position.z *= -1
    lexR.rotation.y *= -1
    this.group.add(lexR)

    // Vertical stabilizer
    const vert = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.5, 0.08), darkMat)
    vert.position.set(-2.1, 0.85, 0)
    vert.rotation.z = 0.15
    vert.castShadow = true
    this.group.add(vert)

    // Twin horizontal stabs
    const hstab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 1.8), fuselageMat)
    hstab.position.set(-2.35, 0.15, 0)
    this.group.add(hstab)

    // Twin intakes
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.6, 12, 1, true), intakeMat)
      intake.rotation.z = Math.PI / 2
      intake.position.set(-0.2, -0.15, side * 0.55)
      this.group.add(intake)
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 16), panelMat)
      lip.rotation.y = Math.PI / 2
      lip.position.set(0.55, -0.15, side * 0.55)
      this.group.add(lip)
    }

    // Twin engine nozzles + afterburner glow
    for (const side of [-1, 1]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.55, 14), this.metal(0x2a3340, 0.9, 0.25))
      nozzle.rotation.z = Math.PI / 2
      nozzle.position.set(-2.85, -0.12, side * 0.38)
      this.group.add(nozzle)

      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xff6a2a,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      this.afterburnerMats.push(glowMat)
      const glow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.9, 12, 1, true), glowMat)
      glow.rotation.z = Math.PI / 2
      glow.position.set(-3.4, -0.12, side * 0.38)
      this.group.add(glow)

      const exhaustAnchor = new THREE.Object3D()
      exhaustAnchor.position.set(-3.55, -0.12, side * 0.38)
      this.group.add(exhaustAnchor)
      this.exhaustPoints.push(exhaustAnchor)
    }

    // Missiles under wings
    for (const side of [-1, 1]) {
      for (const out of [1.8, 2.6]) {
        const missile = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), this.metal(0x333a44))
        missile.rotation.z = Math.PI / 2
        missile.position.set(0.1, -0.22, side * out)
        this.group.add(missile)
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.02), darkMat)
        fin.position.set(-0.4, -0.22, side * out)
        this.group.add(fin)
      }
    }

    // Panel lines (subtle detail boxes)
    for (let i = 0; i < 6; i++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.35), panelMat)
      panel.position.set(-1.2 + i * 0.55, 0.52, (i % 2 === 0 ? 0.15 : -0.15))
      this.group.add(panel)
    }

    // Nav lights
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2233 }))
    red.position.set(-0.5, 0.05, 3.5)
    this.group.add(red)
    const green = red.clone()
    ;(green.material as THREE.MeshBasicMaterial).color.set(0x22ff66)
    green.position.z = -3.5
    this.group.add(green)

    this.group.scale.setScalar(1.15)
  }

  setAfterburner(amount: number) {
    for (const m of this.afterburnerMats) {
      m.opacity = 0.15 + amount * 0.75
      m.color.setHSL(0.07 - amount * 0.03, 1, 0.55 + amount * 0.15)
    }
  }

  /** World-space exhaust positions for particles / vapor. */
  getExhaustWorld(out: THREE.Vector3[]): void {
    out.length = 0
    for (const p of this.exhaustPoints) {
      const v = new THREE.Vector3()
      p.getWorldPosition(v)
      out.push(v)
    }
  }
}

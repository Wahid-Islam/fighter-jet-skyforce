import * as THREE from 'three'
import { softDot } from '../utils/softDot'

export type JetDesign = 'kestrel' | 'wraith' | 'halberd'

/** Procedural high-detail fighter with PBR materials. */
export class Jet {
  readonly group = new THREE.Group()
  readonly exhaustPoints: THREE.Object3D[] = []
  readonly design: JetDesign
  private flames: THREE.Group[] = []
  private glows: THREE.Sprite[] = []
  private glowMat = new THREE.SpriteMaterial({
    map: softDot(),
    color: 0x6fb4ff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  private canopy!: THREE.Mesh

  constructor(design: JetDesign = 'wraith') {
    this.design = design
    this.buildAirframe()
    this.group.name = `playerJet-${design}`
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
    const paintColors: Record<JetDesign, { fuselage: number; accent: number; fin: number }> = {
      kestrel: { fuselage: 0xb7c4ce, accent: 0xd88737, fin: 0x536675 },
      wraith: { fuselage: 0x626e7c, accent: 0x354352, fin: 0x202c38 },
      halberd: { fuselage: 0xd7d8d1, accent: 0xa39e79, fin: 0x51564d },
    }
    const colors = paintColors[this.design]
    const fuselageMat = this.paint(colors.fuselage, this.design === 'wraith' ? 0.34 : 0.42)
    const darkMat = this.paint(0x1a2330, 0.45)
    const accentMat = this.paint(colors.accent, 0.4)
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
    if (this.design === 'kestrel') {
      wingShape.lineTo(-2.4, 3.8)
      wingShape.lineTo(-0.5, 4)
      wingShape.lineTo(1.4, 0.2)
    } else if (this.design === 'halberd') {
      wingShape.lineTo(1.9, 3.8)
      wingShape.lineTo(3, 3.9)
      wingShape.lineTo(1.1, 0.2)
    } else {
      wingShape.lineTo(-1.6, 3.4)
      wingShape.lineTo(-0.4, 3.6)
      wingShape.lineTo(1.2, 0.2)
    }
    wingShape.closePath()
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 })
    const wingL = new THREE.Mesh(wingGeo, fuselageMat)
    wingL.rotation.x = -Math.PI / 2
    wingL.position.set(-0.4, -0.05, 0)
    wingL.castShadow = true
    this.group.add(wingL)
    const wingR = wingL.clone()
    wingR.scale.y = -1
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

    // Twin canted tail fins with livery stripes
    const finShape = new THREE.Shape()
    finShape.moveTo(0.7, 0)
    finShape.lineTo(-0.35, 1.55)
    finShape.lineTo(-1.0, 1.55)
    finShape.lineTo(-0.8, 0)
    finShape.closePath()
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.07, bevelEnabled: false })
    finGeo.translate(0, 0, -0.035)
    const stripes: [number, number, number, number][] = [
      [1.42, -0.66, 0.72, colors.accent],
      [1.18, -0.55, 0.85, 0x11161f],
      [0.98, -0.45, 0.98, colors.accent],
    ]
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(finGeo, this.design === 'wraith' ? darkMat : fuselageMat)
      fin.position.set(-1.9, 0.3, side * 0.48)
      fin.rotation.x = side * 0.32
      fin.castShadow = true
      for (const [y, x, chord, color] of stripes) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(chord, 0.13, 0.09), this.paint(color))
        stripe.position.set(x, y, 0)
        fin.add(stripe)
      }
      this.group.add(fin)
    }

    if (this.design === 'kestrel') {
      for (const side of [-1, 1]) {
        const canard = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.07, 0.9), accentMat)
        canard.position.set(1.7, 0.04, side * 0.95)
        canard.rotation.y = side * -0.22
        canard.castShadow = true
        this.group.add(canard)
      }
    }

    // Twin horizontal stabs
    const hstab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 1.8), fuselageMat)
    hstab.position.set(-2.35, 0.15, 0)
    this.group.add(hstab)

    // Engine intakes
    const engineSides = this.design === 'kestrel' ? [0] : [-1, 1]
    for (const side of engineSides) {
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.6, 12, 1, true), intakeMat)
      intake.rotation.z = Math.PI / 2
      intake.position.set(-0.2, -0.15, side * 0.55)
      this.group.add(intake)
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 16), panelMat)
      lip.rotation.y = Math.PI / 2
      lip.position.set(0.55, -0.15, side * 0.55)
      this.group.add(lip)
    }

    // Engine nozzles + afterburner glow
    for (const side of engineSides) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.55, 14), this.metal(0x2a3340, 0.9, 0.25))
      nozzle.rotation.z = Math.PI / 2
      nozzle.position.set(-2.85, -0.12, side * 0.38)
      this.group.add(nozzle)

      const flame = new THREE.Group()
      flame.position.set(-3.1, -0.12, side * 0.38)
      flame.add(this.plume(0.25, 1, 0x2f7bff), this.plume(0.13, 0.55, 0xdff2ff))
      this.group.add(flame)
      this.flames.push(flame)

      const glow = new THREE.Sprite(this.glowMat)
      glow.position.copy(flame.position)
      this.group.add(glow)
      this.glows.push(glow)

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

  /** Additive cone, base at the nozzle, fading toward the tip. */
  private plume(radius: number, length: number, color: number): THREE.Mesh {
    const geo = new THREE.ConeGeometry(radius, length, 20, 8, true)
    geo.translate(0, length / 2, 0)
    const positions = geo.attributes.position
    const colors = new Float32Array(positions.count * 3)
    for (let i = 0; i < positions.count; i++) {
      const fade = Math.pow(Math.max(0, 1 - positions.getY(i) / length), 1.4)
      colors.fill(fade, i * 3, i * 3 + 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.rotateZ(Math.PI / 2)
    return new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color,
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
  }

  setAfterburner(amount: number) {
    const flicker = 0.92 + Math.random() * 0.16
    for (const flame of this.flames) flame.scale.set((0.9 + amount * 2.8) * flicker, 1, 1)
    for (const glow of this.glows) glow.scale.setScalar((0.7 + amount * 0.7) * flicker)
    this.glowMat.opacity = 0.35 + amount * 0.55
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

import * as THREE from 'three'
import { createJetModel } from './JetDesigns'

export type JetDesign = 'kestrel' | 'wraith' | 'halberd'

/** Selectable fighter assembled from the three supplied aircraft designs. */
export class Jet {
  readonly group = new THREE.Group()
  readonly exhaustPoints: THREE.Object3D[]
  readonly design: JetDesign
  private flames: THREE.Mesh[]
  private glows: THREE.Sprite[]

  constructor(design: JetDesign = 'wraith') {
    this.design = design
    const built = createJetModel(design)
    this.group.add(built.model)
    this.group.name = `playerJet-${design}`
    this.exhaustPoints = built.exhaustPoints
    this.flames = built.flames
    this.glows = built.glows
  }

  setAfterburner(amount: number) {
    const flicker = 0.92 + Math.random() * 0.16
    for (const flame of this.flames) {
      flame.scale.set(0.65, (0.7 + amount * 1.8) * flicker, 0.65)
      ;(flame.material as THREE.MeshBasicMaterial).opacity = 0.35 + amount * 0.55
    }
    for (const glow of this.glows) glow.scale.setScalar((0.55 + amount * 0.65) * flicker)
  }

  getExhaustWorld(out: THREE.Vector3[]): void {
    out.length = 0
    for (const point of this.exhaustPoints) {
      const position = new THREE.Vector3()
      point.getWorldPosition(position)
      out.push(position)
    }
  }
}

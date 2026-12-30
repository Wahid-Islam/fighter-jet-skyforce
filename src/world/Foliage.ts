import * as THREE from 'three'
import { hash2, fbm2 } from '../utils/noise'
import type { Terrain } from './Terrain'

/** Instanced woodland, alpine conifers and mountain rock outcrops. */
export class Foliage {
  readonly group = new THREE.Group()

  constructor(
    terrain: Terrain,
    count = 900,
    cityCenters: THREE.Vector3[] = [new THREE.Vector3(180, 0, 120)],
  ) {
    this.group.name = 'proceduralFoliage'
    this.scatter(terrain, count, cityCenters)
  }

  private scatter(terrain: Terrain, count: number, cityCenters: THREE.Vector3[]) {
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.3, 1, 6)
    trunkGeo.translate(0, 0.5, 0)
    const pineGeo = new THREE.ConeGeometry(1, 2.8, 7)
    pineGeo.translate(0, 1.75, 0)
    const broadGeo = new THREE.SphereGeometry(1, 9, 7)
    broadGeo.translate(0, 1.55, 0)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x493326, roughness: 0.96 })
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x285b31, roughness: 0.92, flatShading: true })
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count)
    const pines = new THREE.InstancedMesh(pineGeo, leafMat, count)
    const broadleaves = new THREE.InstancedMesh(broadGeo, leafMat, count)
    trunks.castShadow = pines.castShadow = broadleaves.castShadow = true

    // Groves now cover both lowlands and the high mountain belts, not just the west.
    const groves: [number, number, number][] = [
      [-540,-870,760],[-5200,-4700,1650],[-3900,-2500,1550],[-5000,400,1700],[-3900,3000,1600],
      [-2500,5100,1600],[-1800,-5200,1500],[-900,-3000,1500],[-700,4200,1650],
      [800,-5200,1550],[1500,3000,1550],[2600,-1600,1600],[3300,5000,1550],
      [4700,-4200,1750],[5200,1300,1650],[5000,4700,1600],[0,1600,1250],
      [-3000,1000,1450],[2600,4000,1500],[4000,-500,1450],[-5200,5200,1550],
    ]
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    let placed = 0, pineCount = 0, broadCount = 0
    let attempts = 0
    while (placed < count && attempts < count * 16) {
      attempts++
      const x = (hash2(attempts * 0.173, placed * 0.317) - 0.5) * terrain.size * 0.94
      const z = (hash2(placed * 0.237, attempts * 0.113) - 0.5) * terrain.size * 0.94
      if (cityCenters.some(c => Math.hypot(x-c.x,z-c.z) < 650)) continue
      const h = terrain.getHeight(x,z)
      if (h < 1.5 || h > 168) continue
      const density = fbm2(x * 0.012, z * 0.012)
      let grove = 0
      for (const [gx,gz,r] of groves) grove = Math.max(grove, 1 - Math.hypot(x-gx,z-gz)/r)
      const mountainBoost = THREE.MathUtils.smoothstep(h, 24, 92)
      // Alpine forest belts remain dense on ridges and upper slopes.
      if (grove < 0.025 && density < 0.17 + mountainBoost * 0.025) continue
      // Higher elevations carry thinner, darker conifers; valleys hold fuller trees.
      const scale = (0.72 + Math.pow(hash2(x,z), 0.82) * 5.8) * (h > 72 ? 0.96 : 1.12)
      dummy.position.set(x,h,z)
      dummy.scale.set(scale * 0.72,scale,scale * 0.72)
      dummy.rotation.set(0,hash2(z,x)*Math.PI*2,0)
      dummy.updateMatrix()
      trunks.setMatrixAt(placed,dummy.matrix)
      dummy.scale.set(scale,scale,scale)
      dummy.updateMatrix()
      const variation = 0.72 + hash2(x*2,z*2)*0.58
      color.setRGB((h>72?0.09:0.12)*variation,(h>72?0.25:0.34)*variation,(h>72?0.12:0.13)*variation)
      if (h > 58 || hash2(x*0.7,z*0.7) < 0.57) {
        pines.setMatrixAt(pineCount,dummy.matrix); pines.setColorAt(pineCount++,color)
      } else {
        broadleaves.setMatrixAt(broadCount,dummy.matrix); broadleaves.setColorAt(broadCount++,color)
      }
      placed++
    }
    trunks.count=placed; pines.count=pineCount; broadleaves.count=broadCount
    trunks.instanceMatrix.needsUpdate=true; pines.instanceMatrix.needsUpdate=true; broadleaves.instanceMatrix.needsUpdate=true
    if(pines.instanceColor) pines.instanceColor.needsUpdate=true
    if(broadleaves.instanceColor) broadleaves.instanceColor.needsUpdate=true
    this.group.add(trunks,pines,broadleaves)

    // Visible rocky ledges and boulders break up bare mountain slopes.
    const rockCount = Math.max(500, Math.floor(count * 0.16))
    const rockGeo = new THREE.DodecahedronGeometry(1, 0)
    const rocks = new THREE.InstancedMesh(rockGeo,new THREE.MeshStandardMaterial({color:0x77736b,roughness:1,flatShading:true}),rockCount)
    rocks.castShadow=true; rocks.receiveShadow=true
    let rockIndex=0
    for(let i=0;i<rockCount*12 && rockIndex<rockCount;i++){
      const x=(hash2(i*1.71,91)-0.5)*terrain.size*0.94
      const z=(hash2(17,i*2.13)-0.5)*terrain.size*0.94
      const h=terrain.getHeight(x,z)
      if(h<34 || h>145 || cityCenters.some(c=>Math.hypot(x-c.x,z-c.z)<700)) continue
      const s=1.8+hash2(i,x)*7.5
      dummy.position.set(x,h+s*0.12,z)
      dummy.scale.set(s*(0.7+hash2(z,i)),s*(0.45+hash2(i,z)*0.45),s*(0.7+hash2(x,z)))
      dummy.rotation.set(hash2(i,2)*0.5,hash2(z,x)*6,hash2(3,i)*0.35)
      dummy.updateMatrix(); rocks.setMatrixAt(rockIndex++,dummy.matrix)
    }
    rocks.count=rockIndex; rocks.instanceMatrix.needsUpdate=true
    this.group.add(rocks)

    // Low scrub is concentrated in open foothills, leaving the canopy readable.
    const scrubCount=Math.floor(count*0.28)
    const scrub=new THREE.InstancedMesh(new THREE.SphereGeometry(0.8,6,5),
      new THREE.MeshStandardMaterial({color:0x3b6333,roughness:1,flatShading:true}),scrubCount)
    let scrubIndex=0
    for(let i=0;i<scrubCount*8 && scrubIndex<scrubCount;i++){
      const x=(hash2(i*1.9,7.2)-0.5)*terrain.size*0.9
      const z=(hash2(3.3,i*2.1)-0.5)*terrain.size*0.9
      if(cityCenters.some(c=>Math.hypot(x-c.x,z-c.z)<560)) continue
      const h=terrain.getHeight(x,z); if(h<1 || h>48) continue
      const s=0.45+hash2(i,x)*1.0
      dummy.position.set(x,h+s*0.25,z); dummy.scale.set(s,s*0.65,s)
      dummy.rotation.set(0,hash2(z,i)*6,0); dummy.updateMatrix(); scrub.setMatrixAt(scrubIndex++,dummy.matrix)
    }
    scrub.count=scrubIndex; scrub.instanceMatrix.needsUpdate=true
    this.group.add(scrub)
  }
}

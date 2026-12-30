import * as THREE from 'three'
import { hash2 } from '../utils/noise'
import type { Terrain } from './Terrain'

/** Instanced daytime city blocks with varied massing, glazing, and rooftops. */
export class City {
  readonly group = new THREE.Group()
  private gridRadius = 24
  private citySeed = 0
  private terrain: Terrain
  private buildingBounds = new Map<string, THREE.Box3[]>()

  constructor(
    terrain: Terrain,
    center = new THREE.Vector3(180, 0, 120),
    cityScale = 1,
    gridRadius = 24,
    citySeed = 0,
  ) {
    this.terrain = terrain
    this.gridRadius = gridRadius
    this.citySeed = citySeed
    this.group.scale.setScalar(cityScale)
    this.group.position.set(center.x, this.terrain.getHeight(center.x, center.z), center.z)
    this.group.name = 'proceduralCity'
    this.build()
  }

  /** True when a sphere (the aircraft collision volume) intersects a solid building. */
  collidesSphere(worldPosition: THREE.Vector3, radius: number): boolean {
    this.group.updateMatrixWorld(true)
    const local = this.group.worldToLocal(worldPosition.clone())
    const localRadius = radius / Math.max(0.01, this.group.scale.x)
    const cellSize = 96
    const cx = Math.floor(local.x / cellSize)
    const cz = Math.floor(local.z / cellSize)
    const test = new THREE.Vector3()
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let z = cz - 1; z <= cz + 1; z++) {
        const boxes = this.buildingBounds.get(`${x},${z}`)
        if (!boxes) continue
        for (const box of boxes) {
          box.clampPoint(local, test)
          if (test.distanceToSquared(local) <= localRadius * localRadius) return true
        }
      }
    }
    return false
  }

  private build() {
    const gridRadius = this.gridRadius
    const cityHash = (a: number, b: number): number => hash2(a + this.citySeed * 37.17, b - this.citySeed * 19.73)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1290, 1290),
      new THREE.MeshStandardMaterial({ color: 0x64705c, roughness: 0.96 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.08
    ground.receiveShadow = true
    this.group.add(ground)

    const roadMat = new THREE.MeshStandardMaterial({ color: 0x343b40, metalness: 0.02, roughness: 0.96 })
    const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x77766c, roughness: 1 })
    const addRoad = (points: THREE.Vector3[], width: number, material: THREE.Material) => {
      const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
      const segments = Math.max(36, points.length * 18)
      const positions: number[] = []
      const indices: number[] = []
      // Stop each short street section just before its junction. A separate
      // junction pad below joins the four approaches without stacked meshes.
      const trim = Math.min(0.105, (width * 0.62) / Math.max(1, curve.getLength()))
      for (let i = 0; i <= segments; i++) {
        const t = trim + (1 - trim * 2) * (i / segments)
        const p = curve.getPoint(t)
        const tangent = curve.getTangent(t).normalize()
        const side = new THREE.Vector3(-tangent.z, 0, tangent.x)
        const leftX = p.x + side.x * width * 0.5, leftZ = p.z + side.z * width * 0.5
        const rightX = p.x - side.x * width * 0.5, rightZ = p.z - side.z * width * 0.5
        const clearance = material === roadMat ? 8.2 : 7.0
        positions.push(leftX, this.terrain.getHeight(this.group.position.x + leftX * this.group.scale.x, this.group.position.z + leftZ * this.group.scale.z) - this.group.position.y + clearance, leftZ)
        positions.push(rightX, this.terrain.getHeight(this.group.position.x + rightX * this.group.scale.x, this.group.position.z + rightZ * this.group.scale.z) - this.group.position.y + clearance, rightZ)
        if (i < segments) {
          const k = i * 2
          indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
        }
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.receiveShadow = true
      this.group.add(mesh)
    }
    const addJunction = (x: number, z: number, radius: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), material)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(x, this.terrain.getHeight(this.group.position.x + x * this.group.scale.x, this.group.position.z + z * this.group.scale.z) - this.group.position.y + (material === roadMat ? 3.7 : 2.8), z)
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    // A legible street plan: a connected, gently curved grid of avenues and
    // neighbourhood streets. Every segment shares exact junction coordinates,
    // so intersections meet instead of looking like unrelated road fragments.
    const edge = gridRadius * 24 - 18
    const streetLines = [-edge, -edge * 0.72, -edge * 0.44, -edge * 0.16, edge * 0.16, edge * 0.44, edge * 0.72, edge]
    const arterialPaths: THREE.Vector3[][] = []
    const localPaths: [number, number][][] = []
    const addConnectedStreet = (horizontal: boolean, fixed: number, from: number, to: number, bend: number) => {
      const mid = (from + to) * 0.5
      const points = horizontal
        ? [new THREE.Vector3(from, 0, fixed), new THREE.Vector3(mid, 0, fixed + bend), new THREE.Vector3(to, 0, fixed)]
        : [new THREE.Vector3(fixed, 0, from), new THREE.Vector3(fixed + bend, 0, mid), new THREE.Vector3(fixed, 0, to)]
      const isArterial = Math.abs(fixed) < edge * 0.2
      if (isArterial) arterialPaths.push(points)
      else localPaths.push(points.map(p => [p.x, p.z] as [number, number]))
    }
    for (let row = 0; row < streetLines.length; row++) {
      const z = streetLines[row]
      for (let col = 0; col < streetLines.length - 1; col++) {
        const x0 = streetLines[col], x1 = streetLines[col + 1]
        const bend = Math.sin((row + 1) * 1.7 + col * 0.9) * 8
        addConnectedStreet(true, z, x0, x1, bend)
      }
    }
    for (let col = 0; col < streetLines.length; col++) {
      const x = streetLines[col]
      for (let row = 0; row < streetLines.length - 1; row++) {
        const z0 = streetLines[row], z1 = streetLines[row + 1]
        const bend = Math.sin((col + 2) * 1.3 + row * 1.1) * 8
        addConnectedStreet(false, x, z0, z1, bend)
      }
    }
    for (const path of arterialPaths) {
      addRoad(path, 15, shoulderMat)
      addRoad(path, 10.5, roadMat)
    }
    for (const path of localPaths) {
      const points = path.map(([x, z]) => new THREE.Vector3(x, 0, z))
      addRoad(points, 9, shoulderMat)
      addRoad(points, 5.8, roadMat)
    }

    // Dedicated, single-surface junctions connect the trimmed road ends.
    // The shoulder is laid first, then one asphalt disc; approaches no longer
    // overlap each other at identical heights.
    for (const x of streetLines) {
      for (const z of streetLines) {
        addJunction(x, z, 7.2, shoulderMat)
        addJunction(x, z, 4.9, roadMat)
      }
    }

    // Use the actual curved street splines for both road clearance and
    // driveway endpoints (not straight chords between the spline control points).
    const roadCurves: { curve: THREE.CatmullRomCurve3; width: number }[] = [
      ...arterialPaths.map((points) => ({ curve: new THREE.CatmullRomCurve3(points, false, 'centripetal'), width: 8.5 })),
      ...localPaths.map((path) => ({
        curve: new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'),
        width: 4.2,
      })),
    ]
    const roadSamples = roadCurves.map((road) => ({
      width: road.width,
      samples: Array.from({ length: 121 }, (_, i) => {
        const t = i / 120
        return { point: road.curve.getPoint(t), tangent: road.curve.getTangent(t).normalize() }
      }),
    }))
    const closestRoadPoint = (x: number, z: number) => {
      let bestDistanceSq = Infinity
      let bestPoint = new THREE.Vector3()
      let bestTangent = new THREE.Vector3(1, 0, 0)
      let bestWidth = 4.2
      for (const road of roadSamples) {
        // Dense spline sampling makes the access point land on the visible road,
        // rather than on an imaginary straight line between its control points.
        for (const sample of road.samples) {
          const point = sample.point
          const distanceSq = (x - point.x) ** 2 + (z - point.z) ** 2
          if (distanceSq < bestDistanceSq) {
            bestDistanceSq = distanceSq
            bestPoint.copy(point)
            bestTangent.copy(sample.tangent)
            bestWidth = road.width
          }
        }
      }
      return { x: bestPoint.x, z: bestPoint.z, tangent: bestTangent, distance: Math.sqrt(bestDistanceSq), roadWidth: bestWidth }
    }
    const drivewayPositions: number[] = []
    const drivewayIndices: number[] = []
    const addDriveway = (x: number, z: number, width: number, depth: number) => {
      const road = closestRoadPoint(x, z)
      const dx = road.x - x
      const dz = road.z - z
      const distance = Math.hypot(dx, dz)
      if (distance < 0.01 || distance > 92) return
      const ux = dx / distance
      const uz = dz / distance
      const halfExtent = Math.abs(ux) * width * 0.5 + Math.abs(uz) * depth * 0.5
      const start = new THREE.Vector3(x + ux * (halfExtent + 1.2), 0, z + uz * (halfExtent + 1.2))
      const end = new THREE.Vector3(road.x, 0, road.z)
      const approach = Math.min(7, distance * 0.24)
      const roadControl = end.clone().addScaledVector(road.tangent, -approach)
      const bendSide = ((Math.floor(Math.abs(x * 13 + z * 7)) % 2) ? 1 : -1)
      const side = new THREE.Vector3(-uz, 0, ux)
      const bend = Math.min(11, distance * 0.16) * bendSide
      const buildingControl = start.clone().add(new THREE.Vector3(ux, 0, uz).multiplyScalar(distance * 0.28)).addScaledVector(side, bend)
      const curve = new THREE.CatmullRomCurve3([start, buildingControl, roadControl, end], false, 'centripetal')
      const segments = Math.max(12, Math.min(36, Math.ceil(distance / 3)))
      const halfRoad = 1.65
      const base = drivewayPositions.length / 3
      for (let i = 0; i <= segments; i++) {
        const t = i / segments
        const point = curve.getPoint(t)
        const tangent = curve.getTangent(t).normalize()
        const lateral = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(halfRoad)
        drivewayPositions.push(
          point.x + lateral.x, this.terrain.getHeight(this.group.position.x + (point.x + lateral.x) * this.group.scale.x, this.group.position.z + (point.z + lateral.z) * this.group.scale.z) - this.group.position.y + 8.4, point.z + lateral.z,
          point.x - lateral.x, this.terrain.getHeight(this.group.position.x + (point.x - lateral.x) * this.group.scale.x, this.group.position.z + (point.z - lateral.z) * this.group.scale.z) - this.group.position.y + 8.4, point.z - lateral.z,
        )
        if (i < segments) {
          const a = base + i * 2
          drivewayIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
        }
      }
    }

    const blockCount = (gridRadius * 2 + 1) * (gridRadius * 2 + 1)
    const buildingGeometries = [
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
      new THREE.BoxGeometry(1, 1, 1),
    ]
    for (const geometry of buildingGeometries) geometry.translate(0, 0.5, 0)

    const buildingMaterial = new THREE.MeshStandardMaterial({
      color: 0xe7e2d7,
      metalness: 0.08,
      roughness: 0.72,
      envMapIntensity: 0.7,
    })
    const buildings = buildingGeometries.map(
      (geometry) => new THREE.InstancedMesh(geometry, buildingMaterial, blockCount),
    )
    for (const mesh of buildings) {
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    const windowCapacity = blockCount * 120
    const windows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x7898a8,
        emissive: 0x162b39,
        emissiveIntensity: 0.22,
        metalness: 0.18,
        roughness: 0.28,
        side: THREE.DoubleSide,
      }),
      windowCapacity,
    )
    const rooftopUnits = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x85877f, roughness: 0.82 }),
      blockCount,
    )
    rooftopUnits.castShadow = true

    // Instanced facade trim and rooftop tanks; capacities are bounded by the lot count.
    const detailCapacity = blockCount * 24
    const facadeDetails = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xaaa99f, roughness: 0.78 }),
      detailCapacity,
    )
    facadeDetails.castShadow = true
    const roofTanks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
      new THREE.MeshStandardMaterial({ color: 0x737d80, roughness: 0.66, metalness: 0.12 }),
      blockCount,
    )
    roofTanks.castShadow = true

    const color = new THREE.Color()
    const palettes = [
      [0xd9d2c5, 0xb9c2c1, 0xaeb7b9, 0xc9c0b1, 0x9daeb6, 0xe0d9ca, 0xb6aa9c, 0xc58f67, 0x8eaaa0, 0xe0c58f],
      [0xd8bfa4, 0xb77d5e, 0xe0d4c1, 0x9d6f59, 0xc6a27e, 0xe7d6b8, 0x8e8f85, 0x6f9a91, 0xc5b2a0, 0xd9a878],
      [0x9eafb5, 0xc4cbd0, 0x788f9c, 0xd1c8b8, 0xa7b7a5, 0xe0ded2, 0x9b9b91, 0xb7a2a0, 0xd6c1a4, 0x7c9d9a],
      [0xc9bda5, 0xa3a99a, 0x8b9a8e, 0xd7c9b2, 0xb4a38e, 0x9da9a8, 0xe1d7c5, 0x879b83, 0xc6a98b, 0xb8c1b4],
    ]
    const palette = palettes[this.citySeed % palettes.length]
    const used = [0, 0, 0]
    const dummy = new THREE.Object3D()
    let windowIndex = 0
    let roofIndex = 0
    let detailIndex = 0
    let tankIndex = 0

    for (let gx = -gridRadius; gx <= gridRadius; gx++) {
      for (let gz = -gridRadius; gz <= gridRadius; gz++) {
        if (Math.abs(gx) < 1 && Math.abs(gz) < 1) continue
        const seed = cityHash(gx + 20, gz + 40)
        if (seed < 0.24) continue

        // Offset each lot and leave more empty plots to avoid a rigid checkerboard.
        const x = gx * 24 + (cityHash(gx, gz + 1) - 0.5) * 9
        const z = gz * 24 + (cityHash(gx + 2, gz) - 0.5) * 9
        const width = 5.5 + cityHash(gx, gz) * 8
        const depth = 5.5 + cityHash(gz, gx) * 8
        const nearestRoad = closestRoadPoint(x, z)
        const roadClearance = nearestRoad.roadWidth * 0.5 + Math.max(width, depth) * 0.5 + 8
        // Lots overlapping the road reserve remain open green verges / junction space.
        if (nearestRoad.distance < roadClearance) continue
        addDriveway(x, z, width, depth)
        const height = 8 + Math.pow(cityHash(gx * 3.1, gz * 2.7), 1.15 + (this.citySeed % 3) * 0.12) * (72 + (this.citySeed % 4) * 17)
        const type = Math.floor(cityHash(gx * 4.7, gz * 1.9) * buildingGeometries.length)
        const index = used[type]++
        const building = buildings[type]

        dummy.position.set(x, 0, z)
        dummy.scale.set(width, height, depth)
        dummy.rotation.set(0, type === 1 ? cityHash(z, x) * Math.PI : 0, 0)
        dummy.updateMatrix()
        building.setMatrixAt(index, dummy.matrix)
        // Keep a lightweight spatial index for real aircraft/building collisions.
        const halfX = type === 1 ? Math.max(width, depth) * 0.5 : width * 0.5
        const halfZ = type === 1 ? Math.max(width, depth) * 0.5 : depth * 0.5
        const bounds = new THREE.Box3(
          new THREE.Vector3(x - halfX, 0, z - halfZ),
          new THREE.Vector3(x + halfX, height, z + halfZ),
        )
        const cellSize = 96
        const minCellX = Math.floor(bounds.min.x / cellSize)
        const maxCellX = Math.floor(bounds.max.x / cellSize)
        const minCellZ = Math.floor(bounds.min.z / cellSize)
        const maxCellZ = Math.floor(bounds.max.z / cellSize)
        for (let bx = minCellX; bx <= maxCellX; bx++) {
          for (let bz = minCellZ; bz <= maxCellZ; bz++) {
            const key = `${bx},${bz}`
            const bucket = this.buildingBounds.get(key) ?? []
            bucket.push(bounds)
            this.buildingBounds.set(key, bucket)
          }
        }
        color.setHex(palette[Math.floor(seed * palette.length)])
        const tone = 0.78 + cityHash(gz, gx) * 0.32
        color.multiplyScalar(tone)
        building.setColorAt(index, color)

        if (type !== 1) {
          const columns = Math.max(2, Math.floor(width / 2.4))
          const floors = Math.max(2, Math.floor(height / 3.6))
          for (let side = 0; side < 4; side++) {
            const across = side < 2 ? width : depth
            const count = Math.min(columns, Math.max(2, Math.floor(across / 2.2)))
            for (let row = 0; row < floors; row++) {
              for (let column = 0; column < count; column++) {
                if (windowIndex >= windowCapacity || cityHash(seed + side * 4 + row, column + gz) < 0.14) continue
                const offset = (column - (count - 1) / 2) * (across / count)
                const u = (side === 0 || side === 1) ? offset : (side === 2 ? width / 2 + 0.025 : -width / 2 - 0.025)
                const v = (side === 0 ? depth / 2 + 0.025 : side === 1 ? -depth / 2 - 0.025 : offset)
                dummy.position.set(x + u, row * 3.6 + 2.4, z + v)
                dummy.scale.set(0.9, 1.35, 1)
                dummy.rotation.set(0, side * Math.PI / 2, 0)
                dummy.updateMatrix()
                windows.setMatrixAt(windowIndex++, dummy.matrix)
              }
            }
          }
        }

        // Slim floor slabs, corner columns and balconies give the facades depth.
        if (type !== 1 && height > 14) {
          const floorsForDetails = Math.min(12, Math.floor(height / 5.2))
          for (let floor = 1; floor < floorsForDetails; floor++) {
            if (detailIndex + 4 >= detailCapacity) break
            const y = floor * 5.2
            dummy.position.set(x, y, z + depth * 0.5 + 0.12)
            dummy.scale.set(width * 0.88, 0.16, 0.42)
            dummy.rotation.set(0, 0, 0); dummy.updateMatrix()
            facadeDetails.setMatrixAt(detailIndex++, dummy.matrix)
            if (cityHash(gx + floor, gz) > 0.48) {
              dummy.position.set(x, y + 0.45, z + depth * 0.5 + 0.34)
              dummy.scale.set(width * 0.42, 0.12, 0.72)
              dummy.updateMatrix()
              facadeDetails.setMatrixAt(detailIndex++, dummy.matrix)
            }
          }
          // A small rooftop water tank / service cylinder on many buildings.
          if (cityHash(gx * 2, gz * 3) > 0.45 && tankIndex < blockCount) {
            dummy.position.set(x - width * 0.2, height + 1.1, z + depth * 0.16)
            dummy.scale.set(1.15, 2.2, 1.15)
            dummy.rotation.set(0, 0, 0); dummy.updateMatrix()
            roofTanks.setMatrixAt(tankIndex++, dummy.matrix)
          }
        }

        if (cityHash(x, z) > 0.34) {
          dummy.position.set(x + width * 0.18, height + 0.7, z - depth * 0.12)
          dummy.scale.set(width * 0.32, 1.4, depth * 0.28)
          dummy.rotation.set(0, cityHash(z, x) * Math.PI, 0)
          dummy.updateMatrix()
          rooftopUnits.setMatrixAt(roofIndex++, dummy.matrix)
        }
      }
    }

    for (let i = 0; i < buildings.length; i++) {
      buildings[i].count = used[i]
      buildings[i].instanceMatrix.needsUpdate = true
      if (buildings[i].instanceColor) buildings[i].instanceColor!.needsUpdate = true
    }
    windows.count = windowIndex
    windows.instanceMatrix.needsUpdate = true
    rooftopUnits.count = roofIndex
    rooftopUnits.instanceMatrix.needsUpdate = true
    facadeDetails.count = detailIndex
    facadeDetails.instanceMatrix.needsUpdate = true
    roofTanks.count = tankIndex
    roofTanks.instanceMatrix.needsUpdate = true
    this.group.add(windows, rooftopUnits, facadeDetails, roofTanks)
    if (drivewayIndices.length) {
      const drivewayGeometry = new THREE.BufferGeometry()
      drivewayGeometry.setAttribute('position', new THREE.Float32BufferAttribute(drivewayPositions, 3))
      drivewayGeometry.setIndex(drivewayIndices)
      drivewayGeometry.computeVertexNormals()
      const driveways = new THREE.Mesh(drivewayGeometry, roadMat)
      driveways.receiveShadow = true
      this.group.add(driveways)
    }

    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(8, 8, 0.4, 24),
      new THREE.MeshStandardMaterial({ color: 0x51575b, roughness: 0.72 }),
    )
    pad.position.set(0, 0.2, 0)
    this.group.add(pad)
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.MeshBasicMaterial({ color: 0xf3c947, side: THREE.DoubleSide }),
    )
    mark.rotation.x = -Math.PI / 2
    mark.position.y = 0.45
    this.group.add(mark)
  }
}

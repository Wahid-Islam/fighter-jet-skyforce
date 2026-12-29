import * as THREE from 'three'

/**
 * Ray-marched vapor / condensation trails as a screen-space volume around
 * wingtip and exhaust anchors (billboard slabs with density ray-march).
 */
const vaporVert = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const vaporFrag = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
varying vec2 vUv;
varying vec3 vWorldPos;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n =
    mix(mix(mix(hash(i.xy), hash(i.xy + vec2(1,0)), f.x),
            mix(hash(i.xy + vec2(0,1)), hash(i.xy + vec2(1,1)), f.x), f.y),
        mix(mix(hash(i.xy + 17.0), hash(i.xy + vec2(1,0) + 17.0), f.x),
            mix(hash(i.xy + vec2(0,1) + 17.0), hash(i.xy + vec2(1,1) + 17.0), f.x), f.y),
        f.z);
  return n;
}

void main() {
  // Ray-march along UV depth into a soft cylindrical density
  vec2 uv = vUv * 2.0 - 1.0;
  float radial = length(uv);
  if (radial > 1.0) discard;

  float dens = 0.0;
  for (int i = 0; i < 6; i++) {
    float z = float(i) / 6.0;
    vec3 p = vec3(uv * 1.4, z * 2.0 - uTime * 2.5);
    float n = noise(p * 2.5 + vec3(0.0, uTime * 0.4, 0.0));
    float core = exp(-radial * radial * (2.5 + z * 4.0));
    dens += core * n * (1.0 - z);
  }
  dens *= 0.22 * uIntensity;
  if (dens < 0.02) discard;

  vec3 col = mix(vec3(0.75, 0.85, 0.95), vec3(1.0), dens);
  gl_FragColor = vec4(col, clamp(dens, 0.0, 0.65));
}
`

export class VaporTrails {
  readonly group = new THREE.Group()
  private mats: THREE.ShaderMaterial[] = []
  private meshes: THREE.Mesh[] = []

  constructor() {
    this.group.name = 'rayMarchedVapor'
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0.6 },
        },
        vertexShader: vaporVert,
        fragmentShader: vaporFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 8), mat)
      mesh.frustumCulled = false
      this.mats.push(mat)
      this.meshes.push(mesh)
      this.group.add(mesh)
    }
  }

  update(
    t: number,
    anchors: THREE.Vector3[],
    forward: THREE.Vector3,
    intensity: number,
    camera: THREE.Camera,
  ) {
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i]
      const mat = this.mats[i]
      mat.uniforms.uTime.value = t + i * 0.37
      mat.uniforms.uIntensity.value = intensity

      const anchor = anchors[i % anchors.length]
      if (!anchor) {
        mesh.visible = false
        continue
      }
      mesh.visible = intensity > 0.05
      // Trail stretches behind the jet
      const back = forward.clone().multiplyScalar(-1)
      mesh.position.copy(anchor).addScaledVector(back, 4 + i * 0.4)
      mesh.lookAt(camera.position)
      // Stretch along velocity in local Y by scaling
      mesh.scale.set(1 + intensity, 1.5 + intensity * 2.5, 1)
    }
  }
}

import * as THREE from 'three'

/**
 * Volumetric-looking cloud layer via ray-marched noise in a fullscreen-ish
 * shell sphere / dome shader. Cheap enough for mobile with few steps.
 */
const cloudVert = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vLocalPos;
void main() {
  vLocalPos = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const cloudFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform float uDensity;
uniform float uQuality;
varying vec3 vWorldPos;
varying vec3 vLocalPos;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * noise(p);
    p = p * 2.07 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}

float cloudDensity(vec3 p) {
  // Flatten into cloud layer altitude band in world Y
  float h = (p.y - 90.0) / 70.0;
  float layer = smoothstep(0.0, 0.2, h) * smoothstep(1.0, 0.55, h);
  vec3 q = p * 0.008;
  q.x += uTime * 0.015;
  q.z += uTime * 0.01;
  float n = fbm(q);
  n = n - 0.45 + uDensity * 0.15;
  return max(n, 0.0) * layer * 1.6;
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - cameraPosition);

  // Ray-march through cloud volume shell
  float t0 = 40.0;
  float t1 = 420.0;
  int steps = int(mix(8.0, 18.0, uQuality));
  float dt = (t1 - t0) / float(steps);

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  vec3 light = normalize(uSunDir);

  for (int i = 0; i < 18; i++) {
    if (i >= steps) break;
    float t = t0 + (float(i) + 0.5) * dt;
    vec3 p = ro + rd * t;
    float d = cloudDensity(p);
    if (d > 0.01) {
      // Cheap powdered-sugar lighting + silver lining
      float densLight = cloudDensity(p + light * 12.0);
      float powder = 1.0 - exp(-d * 2.0);
      float lightTerm = exp(-densLight * 3.5);
      vec3 c = mix(vec3(0.45, 0.5, 0.58), vec3(1.0, 0.97, 0.92), lightTerm);
      c += vec3(1.0, 0.85, 0.55) * lightTerm * powder * 0.35;
      float a = (1.0 - exp(-d * dt * 0.35)) * (1.0 - alpha);
      col += c * a;
      alpha += a;
      if (alpha > 0.95) break;
    }
  }

  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha * 0.92);
}
`

export class Clouds {
  readonly mesh: THREE.Mesh
  readonly material: THREE.ShaderMaterial

  constructor(quality = 1) {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.25).normalize() },
        uDensity: { value: 0.85 },
        uQuality: { value: quality },
      },
      vertexShader: cloudVert,
      fragmentShader: cloudFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), this.material)
    this.mesh.name = 'volumetricClouds'
    this.mesh.frustumCulled = false
  }

  update(t: number, sunDir: THREE.Vector3, camera: THREE.Camera) {
    this.material.uniforms.uTime.value = t
    this.material.uniforms.uSunDir.value.copy(sunDir)
    this.mesh.position.copy(camera.position)
  }
}

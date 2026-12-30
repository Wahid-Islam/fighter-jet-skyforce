import * as THREE from 'three'

/**
 * Ocean using a Gerstner / Phillips-inspired wave spectrum in the vertex shader.
 * Multiple frequency components approximate a wind-driven sea spectrum.
 */
const oceanVert = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vFresnel;

struct Wave { vec2 dir; float amp; float len; float speed; float steep; };

float gerstner(inout vec3 pos, inout vec3 tangent, inout vec3 binormal, Wave w) {
  float k = 6.28318530718 / w.len;
  float c = sqrt(9.8 / k) * w.speed;
  vec2 d = normalize(w.dir);
  float f = k * (dot(d, pos.xz) - c * uTime);
  float a = w.amp;
  float sa = sin(f);
  float ca = cos(f);

  pos.x += w.steep * a * d.x * ca;
  pos.z += w.steep * a * d.y * ca;
  pos.y += a * sa;

  tangent += vec3(
    -d.x * d.x * w.steep * a * k * sa,
    d.x * a * k * ca,
    -d.x * d.y * w.steep * a * k * sa
  );
  binormal += vec3(
    -d.x * d.y * w.steep * a * k * sa,
    d.y * a * k * ca,
    -d.y * d.y * w.steep * a * k * sa
  );
  return a * sa;
}

void main() {
  vec3 pos = position;
  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec3 binormal = vec3(0.0, 0.0, 1.0);

  // Phillips-like spectrum: longer waves stronger, wind-biased directions
  Wave waves[8];
  waves[0] = Wave(vec2(1.0, 0.2), 1.8, 48.0, 1.0, 0.35);
  waves[1] = Wave(vec2(0.7, 0.7), 1.1, 28.0, 1.1, 0.4);
  waves[2] = Wave(vec2(0.2, 1.0), 0.7, 16.0, 1.2, 0.45);
  waves[3] = Wave(vec2(-0.6, 0.8), 0.45, 10.0, 1.3, 0.5);
  waves[4] = Wave(vec2(0.9, -0.4), 0.35, 7.0, 1.4, 0.55);
  waves[5] = Wave(vec2(-0.3, -1.0), 0.22, 4.5, 1.5, 0.6);
  waves[6] = Wave(vec2(1.0, 0.8), 0.14, 2.8, 1.7, 0.65);
  waves[7] = Wave(vec2(-0.8, 0.5), 0.08, 1.6, 2.0, 0.7);

  for (int i = 0; i < 8; i++) {
    gerstner(pos, tangent, binormal, waves[i]);
  }

  vec3 normal = normalize(cross(binormal, tangent));
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vFresnel = pow(1.0 - max(dot(viewDir, vNormalW), 0.0), 3.0);

  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const oceanFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform float uTime;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vFresnel;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 H = normalize(L + V);

  float ndl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, H), 0.0), 128.0);

  float depthHint = smoothstep(-2.0, 18.0, length(vWorldPos.xz) * 0.01);
  vec3 water = mix(uShallow, uDeep, depthHint);

  // Spectrum foam on steep / high frequency crests via normal y
  float foam = smoothstep(0.92, 1.0, N.y) * 0.15 + smoothstep(0.4, 1.0, 1.0 - N.y) * 0.05;
  water = mix(water, vec3(0.85, 0.92, 0.98), foam);

  vec3 skyReflect = mix(vec3(0.25, 0.45, 0.75), vec3(0.9, 0.75, 0.55), pow(max(L.y, 0.0), 0.5));
  vec3 col = water * (0.25 + 0.75 * ndl);
  col = mix(col, skyReflect, vFresnel * 0.85);
  col += spec * vec3(1.0, 0.95, 0.85) * 1.4;

  // Soft distance haze
  float fog = 1.0 - exp(-0.0001167 * length(cameraPosition - vWorldPos));
  col = mix(col, vec3(0.55, 0.7, 0.85), fog * 0.55);

  gl_FragColor = vec4(col, 0.92);
}
`

export class Ocean {
  readonly mesh: THREE.Mesh
  readonly material: THREE.ShaderMaterial

  constructor(lowDetail = false) {
    const segments = lowDetail ? 216 : 360
    const geo = new THREE.PlaneGeometry(4800, 4800, segments, segments)
    geo.rotateX(-Math.PI / 2)
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
        uDeep: { value: new THREE.Color(0x053045) },
        uShallow: { value: new THREE.Color(0x1a6a7a) },
      },
      vertexShader: oceanVert,
      fragmentShader: oceanFrag,
      transparent: true,
      side: THREE.DoubleSide,
    })
    this.mesh = new THREE.Mesh(geo, this.material)
    this.mesh.position.set(1260, -2, 0)
    this.mesh.name = 'oceanSpectrum'
  }

  update(t: number, sunDir: THREE.Vector3) {
    this.material.uniforms.uTime.value = t
    this.material.uniforms.uSunDir.value.copy(sunDir)
  }
}

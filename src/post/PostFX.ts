import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

/**
 * Combined post stack:
 * - Approximate screen-space reflections (depth + normal reconstruction)
 * - God rays (radial light shafts from sun screen pos)
 * - Anamorphic lens (horizontal streak flare + chromatic vignette)
 */
const CombinedFXShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    sunScreen: { value: new THREE.Vector2(0.5, 0.7) },
    sunStrength: { value: 0.85 },
    time: { value: 0 },
    enableSSR: { value: 1 },
    enableRays: { value: 1 },
    enableAnamorphic: { value: 1 },
    cameraNear: { value: 0.5 },
    cameraFar: { value: 2000 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 resolution;
    uniform vec2 sunScreen;
    uniform float sunStrength;
    uniform float time;
    uniform float enableSSR;
    uniform float enableRays;
    uniform float enableAnamorphic;
    uniform float cameraNear;
    uniform float cameraFar;
    varying vec2 vUv;

    float linearize(float d) {
      float z = d * 2.0 - 1.0;
      return (2.0 * cameraNear * cameraFar) / (cameraFar + cameraNear - z * (cameraFar - cameraNear));
    }

    // Cheap screen-space reflection: march along reflected screen dir using depth discontinuities
    vec3 ssr(vec3 base, float depth) {
      float ndcDepth = depth;
      if (enableSSR < 0.001 || ndcDepth > 0.999) return base;

      // Fake normals from depth derivatives
      float dx = linearize(texture2D(tDepth, vUv + vec2(1.0 / resolution.x, 0.0)).x)
               - linearize(texture2D(tDepth, vUv - vec2(1.0 / resolution.x, 0.0)).x);
      float dy = linearize(texture2D(tDepth, vUv + vec2(0.0, 1.0 / resolution.y)).x)
               - linearize(texture2D(tDepth, vUv - vec2(0.0, 1.0 / resolution.y)).x);
      vec3 n = normalize(vec3(-dx, -dy, 1.5));

      // Reflect view roughly upward for water/metal highlights
      vec2 dir = normalize(vec2(n.x, n.y) + vec2(0.0, 0.35));
      vec3 refl = base;
      float hit = 0.0;
      vec2 uv = vUv;
      float stepLen = 0.012;
      for (int i = 0; i < 12; i++) {
        uv += dir * stepLen;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
        float sd = texture2D(tDepth, uv).x;
        float sceneZ = linearize(ndcDepth);
        float sampleZ = linearize(sd);
        if (sampleZ < sceneZ - 2.0 && sd < 0.999) {
          refl = texture2D(tDiffuse, uv).rgb;
          hit = 1.0 - float(i) / 12.0;
          break;
        }
      }
      float fresnel = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.0);
      // Favor reflective surfaces: darker / cooler base pixels (water/metal cue)
      float metalnessCue = smoothstep(0.35, 0.05, (base.r + base.g + base.b) / 3.0);
      return mix(base, mix(base, refl, 0.55 * hit), fresnel * metalnessCue * enableSSR);
    }

    vec3 godRays(vec3 color) {
      if (enableRays < 0.001) return color;
      vec2 uv = vUv;
      vec2 delta = (uv - sunScreen) / 6.0;
      float illumination = 0.0;
      vec2 coord = uv;
      for (int i = 0; i < 6; i++) {
        coord -= delta;
        illumination += texture2D(tDiffuse, clamp(coord, 0.0, 1.0)).r * 0.1;
      }
      float falloff = 1.0 - smoothstep(0.0, 0.85, length(uv - sunScreen));
      vec3 shafts = vec3(1.0, 0.92, 0.75) * illumination * falloff * sunStrength * enableRays;
      return color + shafts;
    }

    vec3 anamorphic(vec3 color) {
      if (enableAnamorphic < 0.001) return color;
      // Horizontal spectral streak (anamorphic lens flare character)
      vec2 px = 1.0 / resolution;
      vec3 streak = vec3(0.0);
      for (int i = 1; i <= 4; i++) {
        float w = 1.0 / float(i);
        vec2 o = vec2(px.x * float(i) * 6.0, 0.0);
        streak.r += texture2D(tDiffuse, vUv + o).r * w;
        streak.g += texture2D(tDiffuse, vUv + o * 0.85).g * w;
        streak.b += texture2D(tDiffuse, vUv - o).b * w;
        streak.r += texture2D(tDiffuse, vUv - o).r * w;
        streak.g += texture2D(tDiffuse, vUv - o * 0.85).g * w;
        streak.b += texture2D(tDiffuse, vUv + o).b * w;
      }
      streak /= 4.0;
      float bright = smoothstep(0.55, 0.95, (color.r + color.g + color.b) / 3.0);
      float flare = bright * 0.35 * enableAnamorphic;

      // Subtle chromatic vignette
      float vig = smoothstep(0.2, 1.35, length(vUv - 0.5));
      color.r += streak.r * flare;
      color.g += streak.g * flare * 0.7;
      color.b += streak.b * flare;
      color.r += vig * 0.03 * enableAnamorphic;
      color.b += vig * 0.05 * enableAnamorphic;
      return color;
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      float depth = 1.0;
      if (enableSSR > 0.001) depth = texture2D(tDepth, vUv).x;
      vec3 col = texel.rgb;
      col = ssr(col, depth);
      col = godRays(col);
      col = anamorphic(col);
      gl_FragColor = vec4(col, texel.a);
    }
  `,
}

export class PostFX {
  readonly composer: EffectComposer
  private fxPass: ShaderPass
  private depthTarget: THREE.WebGLRenderTarget
  private bloom: UnrealBloomPass
  sunWorld = new THREE.Vector3(400, 600, 200)

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {
    const w = window.innerWidth
    const h = window.innerHeight
    const pixelRatio = Math.min(window.devicePixelRatio, 1.75)

    this.depthTarget = new THREE.WebGLRenderTarget(w * pixelRatio, h * pixelRatio)
    this.depthTarget.depthTexture = new THREE.DepthTexture(w * pixelRatio, h * pixelRatio)
    this.depthTarget.depthTexture.type = THREE.UnsignedShortType

    this.composer = new EffectComposer(renderer)
    this.composer.addPass(new RenderPass(scene, camera))

    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.2, 0.4, 0.95)
    this.composer.addPass(this.bloom)

    this.fxPass = new ShaderPass(CombinedFXShader)
    this.fxPass.uniforms.resolution.value.set(w * pixelRatio, h * pixelRatio)
    this.fxPass.uniforms.tDepth.value = this.depthTarget.depthTexture
    this.fxPass.uniforms.cameraNear.value = camera.near
    this.fxPass.uniforms.cameraFar.value = camera.far
    this.composer.addPass(this.fxPass)
    this.composer.addPass(new OutputPass())
  }

  setQuality(mobile: boolean) {
    this.bloom.strength = mobile ? 0.08 : 0.12
    this.fxPass.uniforms.enableSSR.value = 0
    this.fxPass.uniforms.enableRays.value = 0
    this.fxPass.uniforms.enableAnamorphic.value = mobile ? 0.15 : 0.25
  }

  resize(w: number, h: number) {
    const pr = Math.min(window.devicePixelRatio, 1.75)
    this.composer.setSize(w, h)
    this.composer.setPixelRatio(pr)
    this.depthTarget.setSize(w * pr, h * pr)
    this.fxPass.uniforms.resolution.value.set(w * pr, h * pr)
    this.bloom.setSize(w, h)
  }

  render(time: number) {
    if (this.fxPass.uniforms.enableSSR.value > 0) {
      this.renderer.setRenderTarget(this.depthTarget)
      this.renderer.render(this.scene, this.camera)
      this.renderer.setRenderTarget(null)
    }

    // Project sun for god rays
    const sunNdc = this.sunWorld.clone().project(this.camera)
    this.fxPass.uniforms.sunScreen.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5)
    const inFront = sunNdc.z < 1
    this.fxPass.uniforms.sunStrength.value = inFront ? 0.9 : 0.15
    this.fxPass.uniforms.time.value = time
    this.fxPass.uniforms.tDepth.value = this.depthTarget.depthTexture
    this.fxPass.uniforms.cameraNear.value = this.camera.near
    this.fxPass.uniforms.cameraFar.value = this.camera.far

    this.composer.render()
  }

  dispose() {
    this.depthTarget.dispose()
    this.composer.dispose()
  }
}

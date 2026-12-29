/** Hash / value / fbm helpers shared by terrain, foliage, clouds, vapor. */

export function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

export function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return n - Math.floor(n)
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

export function valueNoise2(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = smoothstep(xf)
  const v = smoothstep(yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return lerp(lerp(a, b, u), lerp(c, d, u), v)
}

export function fbm2(x: number, y: number, octaves = 5): number {
  let amp = 0.5
  let freq = 1
  let sum = 0
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2(x * freq, y * freq)
    norm += amp
    amp *= 0.5
    freq *= 2
  }
  return sum / norm
}

/** Ridged multifractal — sharp mountain ridges. */
export function ridgedFbm2(x: number, y: number, octaves = 6): number {
  let amp = 0.5
  let freq = 1
  let sum = 0
  let norm = 0
  let weight = 1
  for (let i = 0; i < octaves; i++) {
    let n = valueNoise2(x * freq, y * freq)
    n = 1 - Math.abs(n * 2 - 1)
    n *= n
    n *= weight
    weight = Math.min(1, n * 2)
    sum += n * amp
    norm += amp
    amp *= 0.5
    freq *= 2.1
  }
  return sum / norm
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v))
}

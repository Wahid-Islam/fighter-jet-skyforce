export type FlightInput = {
  pitch: number
  roll: number
  yaw: number
  throttleDelta: number
  boost: boolean
  brake: boolean
  fire: boolean
  lookX: number
  lookY: number
}

export class Input {
  keys = new Set<string>()
  touchStick = { x: 0, y: 0 }
  fire = false
  boost = false
  brake = false
  lookX = 0
  lookY = 0
  private pointerLocked = false
  private stickActive = false
  private stickId: number | null = null
  private stickOrigin = { x: 0, y: 0 }

  constructor(private canvas: HTMLCanvasElement) {
    this.bindDesktop()
    this.bindTouch()
    this.detectTouch()
  }

  private detectTouch() {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0
    if (coarse || touch) document.body.classList.add('touch')
  }

  private bindDesktop() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code)
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault()
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))

    this.canvas.addEventListener('click', () => {
      if (!document.body.classList.contains('touch')) {
        this.canvas.requestPointerLock?.()
      }
    })
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas
    })
    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return
      this.lookX += e.movementX * 0.0022
      this.lookY += e.movementY * 0.0022
      this.lookY = Math.max(-0.45, Math.min(0.55, this.lookY))
    })
  }

  private bindTouch() {
    const stickZone = document.getElementById('stick-zone')
    const knob = document.getElementById('stick-knob')
    const fire = document.getElementById('btn-fire')
    const boost = document.getElementById('btn-boost')
    const brake = document.getElementById('btn-brake')

    const setBtn = (el: HTMLElement | null, flag: 'fire' | 'boost' | 'brake') => {
      if (!el) return
      const on = (e: Event) => {
        e.preventDefault()
        this[flag] = true
        el.classList.add('active')
      }
      const off = (e: Event) => {
        e.preventDefault()
        this[flag] = false
        el.classList.remove('active')
      }
      el.addEventListener('pointerdown', on)
      el.addEventListener('pointerup', off)
      el.addEventListener('pointercancel', off)
      el.addEventListener('pointerleave', off)
    }
    setBtn(fire, 'fire')
    setBtn(boost, 'boost')
    setBtn(brake, 'brake')

    if (!stickZone || !knob) return

    const radius = 36
    const moveKnob = (dx: number, dy: number) => {
      const len = Math.hypot(dx, dy) || 1
      const clamped = Math.min(len, radius)
      const nx = (dx / len) * clamped
      const ny = (dy / len) * clamped
      this.touchStick.x = nx / radius
      this.touchStick.y = ny / radius
      knob.style.transform = `translate(${nx}px, ${ny}px)`
    }

    stickZone.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      this.stickActive = true
      this.stickId = e.pointerId
      stickZone.setPointerCapture(e.pointerId)
      const rect = stickZone.getBoundingClientRect()
      this.stickOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      moveKnob(e.clientX - this.stickOrigin.x, e.clientY - this.stickOrigin.y)
    })
    stickZone.addEventListener('pointermove', (e) => {
      if (!this.stickActive || e.pointerId !== this.stickId) return
      moveKnob(e.clientX - this.stickOrigin.x, e.clientY - this.stickOrigin.y)
    })
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return
      this.stickActive = false
      this.stickId = null
      this.touchStick.x = 0
      this.touchStick.y = 0
      knob.style.transform = 'translate(0, 0)'
    }
    stickZone.addEventListener('pointerup', endStick)
    stickZone.addEventListener('pointercancel', endStick)
  }

  sample(): FlightInput {
    const k = this.keys
    let pitch = 0
    let roll = 0
    let yaw = 0
    let throttleDelta = 0

    if (k.has('KeyW') || k.has('ArrowUp')) pitch -= 1
    if (k.has('KeyS') || k.has('ArrowDown')) pitch += 1
    if (k.has('KeyA') || k.has('ArrowLeft')) roll -= 1
    if (k.has('KeyD') || k.has('ArrowRight')) roll += 1
    if (k.has('KeyQ')) yaw -= 1
    if (k.has('KeyE')) yaw += 1
    if (k.has('KeyR')) throttleDelta += 1
    if (k.has('KeyF')) throttleDelta -= 1

    // Touch stick: x = roll/yaw, y = pitch
    if (document.body.classList.contains('touch')) {
      roll += this.touchStick.x
      yaw += this.touchStick.x * 0.35
      pitch += this.touchStick.y
    }

    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      yaw: Math.max(-1, Math.min(1, yaw)),
      throttleDelta,
      boost: this.boost || k.has('ShiftLeft') || k.has('ShiftRight'),
      brake: this.brake || k.has('ControlLeft') || k.has('ControlRight'),
      fire: this.fire || k.has('Space'),
      lookX: this.lookX,
      lookY: this.lookY,
    }
  }
}

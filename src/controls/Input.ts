export type FlightInput = {
  pitch: number
  roll: number
  yaw: number
  throttleDelta: number
  boost: boolean
  brake: boolean
  fire: boolean
  missile: boolean
  lookX: number
  lookY: number
}

export class Input {
  keys = new Set<string>()
  touchStick = { x: 0, y: 0 }
  fire = false
  missile = false
  boost = false
  brake = false
  lookX = 0
  lookY = 0
  private pointerLocked = false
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
    window.addEventListener('blur', () => {
      this.keys.clear()
      this.fire = false
      this.boost = false
      this.brake = false
      this.endStick()
    })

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
      this.lookX += e.movementX * 0.0032
      this.lookY += e.movementY * 0.0032
      this.lookY = Math.max(-0.45, Math.min(0.55, this.lookY))
    })
  }

  private bindTouch() {
    const stickZone = document.getElementById('stick-zone')
    const base = document.getElementById('stick-base')
    const knob = document.getElementById('stick-knob')
    const fire = document.getElementById('btn-fire')
    const boost = document.getElementById('btn-boost')
    const brake = document.getElementById('btn-brake')
    const missile = document.getElementById('btn-missile')

    const setBtn = (el: HTMLElement | null, flag: 'fire' | 'boost' | 'brake' | 'missile') => {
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
      el.addEventListener('lostpointercapture', off)
    }
    setBtn(fire, 'fire')
    setBtn(boost, 'boost')
    setBtn(brake, 'brake')
    setBtn(missile, 'missile')

    // Drag on the open right-hand side to orbit the camera through a full 360 degrees.
    const lookPointers = new Map<number, { x: number; y: number }>()
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || e.clientX < window.innerWidth * 0.65) return
      if ((e.target as HTMLElement).closest('button')) return
      lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.canvas.setPointerCapture?.(e.pointerId)
    })
    this.canvas.addEventListener('pointermove', (e) => {
      const previous = lookPointers.get(e.pointerId)
      if (!previous) return
      e.preventDefault()
      this.lookX += (e.clientX - previous.x) * 0.008
      this.lookY += (e.clientY - previous.y) * 0.006
      lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    })
    const endLook = (e: PointerEvent) => lookPointers.delete(e.pointerId)
    this.canvas.addEventListener('pointerup', endLook)
    this.canvas.addEventListener('pointercancel', endLook)

    if (!stickZone || !base || !knob) return

    const radius = 60
    const moveKnob = (dx: number, dy: number) => {
      const len = Math.hypot(dx, dy)
      const scale = len > radius ? radius / len : 1
      const nx = dx * scale
      const ny = dy * scale
      knob.style.left = `${this.stickOrigin.x + nx}px`
      knob.style.top = `${this.stickOrigin.y + ny}px`
      const magnitude = Math.min(len / radius, 1)
      const output = magnitude < 0.12 ? 0 : Math.pow((magnitude - 0.12) / 0.88, 1.5)
      const directionLength = Math.hypot(nx, ny) || 1
      this.touchStick.x = (nx / directionLength) * output
      this.touchStick.y = (-ny / directionLength) * output
    }

    stickZone.addEventListener('pointerdown', (e) => {
      if (e.clientX > window.innerWidth * 0.65 || this.stickId !== null) return
      e.preventDefault()
      this.stickId = e.pointerId
      stickZone.setPointerCapture(e.pointerId)
      this.stickOrigin = { x: e.clientX, y: e.clientY }
      base.style.left = `${e.clientX}px`
      base.style.top = `${e.clientY}px`
      knob.style.left = `${e.clientX}px`
      knob.style.top = `${e.clientY}px`
      moveKnob(e.clientX - this.stickOrigin.x, e.clientY - this.stickOrigin.y)
    })
    stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return
      e.preventDefault()
      moveKnob(e.clientX - this.stickOrigin.x, e.clientY - this.stickOrigin.y)
    })
    const endStick = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) this.endStick()
    }
    stickZone.addEventListener('pointerup', endStick)
    stickZone.addEventListener('pointercancel', endStick)
    stickZone.addEventListener('lostpointercapture', endStick)
    window.addEventListener('resize', () => this.resetStickPosition())
    this.resetStickPosition()
  }

  private endStick() {
    if (this.stickId === null) return
    this.stickId = null
    this.touchStick.x = 0
    this.touchStick.y = 0
    this.resetStickPosition()
  }

  private resetStickPosition() {
    const base = document.getElementById('stick-base')
    const knob = document.getElementById('stick-knob')
    if (!base || !knob) return
    const x = 90
    const y = window.innerHeight - 100
    base.style.left = `${x}px`
    base.style.top = `${y}px`
    knob.style.left = `${x}px`
    knob.style.top = `${y}px`
  }

  sample(): FlightInput {
    const k = this.keys
    let x = 0
    let y = 0
    let yaw = 0
    let throttleDelta = 0

    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1
    if (k.has('KeyQ')) yaw -= 1
    if (k.has('KeyE')) yaw += 1
    if (k.has('KeyR')) throttleDelta += 1
    if (k.has('KeyF')) throttleDelta -= 1

    // Keyboard takes priority over the joystick, matching the desktop control feel.
    if (x !== 0 || y !== 0) {
      const length = Math.hypot(x, y)
      x /= length
      y /= length
    } else {
      x = this.touchStick.x
      y = this.touchStick.y
    }

    const lookX = this.lookX
    const lookY = this.lookY
    this.lookX = 0
    this.lookY = 0

    return {
      pitch: -y,
      roll: x,
      yaw: Math.max(-1, Math.min(1, yaw)),
      throttleDelta,
      boost: this.boost || k.has('ShiftLeft') || k.has('ShiftRight'),
      brake: this.brake || k.has('ControlLeft') || k.has('ControlRight'),
      fire: this.fire || k.has('Space'),
      missile: this.missile || k.has('KeyM'),
      lookX,
      lookY,
    }
  }
}

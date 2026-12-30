import './style.css'
import { Game } from './game/Game'

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement
if (!canvas) throw new Error('Missing #game-canvas')

// Prevent iOS rubber-band / gesture zoom
document.addEventListener(
  'touchmove',
  (e) => {
    if ((e.target as HTMLElement).closest('#touch-controls')) return
    e.preventDefault()
  },
  { passive: false },
)

if (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) {
  document.documentElement.classList.add('standalone')
}

new Game(canvas)

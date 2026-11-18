import { useEffect, useRef } from 'react'

const CELL = 14
const TICK_MS = 1000 / 12
const GLYPHS = 'tS%;x+'
const GREY = '#8b9099'
const INK = '#0f1012'

const GUSTS = [
  ['wwwww.ww..w'],
  ['wwwwwwww.ww...w'],
  [
    '..........www.',
    'wwwwwwww.....w',
    '..........w..w',
    '...........ww.',
  ],
  [
    '.......ww.',
    'wwwww....w',
    '.......w.w',
    '........w.',
  ],
]

interface Gust {
  x: number
  y: number
  speed: number
  shape: string[]
  alpha: number
}

function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 974634179) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export default function PixelWind() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0
    let H = 0
    let cols = 0
    let rows = 0
    let tick = 0
    let last = 0
    let raf = 0
    let gusts: Gust[] = []
    let dust: Gust[] = []

    const newGust = (spread: boolean): Gust => {
      const shape = GUSTS[Math.floor(Math.random() * GUSTS.length)]
      return {
        x: spread ? Math.random() * cols : -shape[0].length - Math.random() * cols * 0.4,
        y: Math.floor(Math.random() * rows),
        speed: 0.02 + Math.random() * 0.02,
        shape,
        alpha: 0.07 + Math.random() * 0.06,
      }
    }

    const newDust = (spread: boolean): Gust => ({
      x: spread ? Math.random() * cols : -1 - Math.random() * cols * 0.3,
      y: Math.random() * rows,
      speed: 0.01 + Math.random() * 0.01,
      shape: ['w'],
      alpha: 0.05 + Math.random() * 0.07,
    })

    const seed = () => {
      gusts = Array.from({ length: Math.max(2, Math.round((W * H) / 220000)) }, () => newGust(true))
      dust = Array.from({ length: Math.max(3, Math.round((W * H) / 120000)) }, () => newDust(true))
    }

    const cell = (gx: number, gy: number, alpha: number) => {
      if (gx < 0 || gy < 0 || gx >= cols || gy >= rows || alpha < 0.01) return
      const px = gx * CELL
      const py = gy * CELL
      ctx.globalAlpha = alpha
      ctx.fillStyle = GREY
      ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2)
      const g = GLYPHS[Math.floor(hash(gx, gy, Math.floor((tick + hash(gx, gy) * 120) / 48)) * GLYPHS.length)]
      ctx.globalAlpha = alpha * 0.8
      ctx.fillStyle = INK
      ctx.fillText(g, px + CELL / 2, py + CELL / 2 + 0.5)
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      for (const g of gusts) {
        const len = g.shape[0].length
        const gx = Math.round(g.x)
        const gy = g.y + Math.round(Math.sin((g.x + g.y) * 0.08))
        g.shape.forEach((line, y) => {
          for (let x = 0; x < line.length; x++) {
            if (line[x] === '.') continue
            cell(gx + x, gy + y, g.alpha * (0.35 + 0.65 * (x / len)))
          }
        })
      }
      for (const d of dust) {
        cell(Math.round(d.x), Math.round(d.y + Math.sin(d.x * 0.2) * 0.8), d.alpha)
      }
      ctx.globalAlpha = 1
    }

    const step = () => {
      for (let i = 0; i < gusts.length; i++) {
        gusts[i].x += gusts[i].speed
        if (gusts[i].x > cols + 2) gusts[i] = newGust(false)
      }
      for (let i = 0; i < dust.length; i++) {
        dust[i].x += dust[i].speed
        if (dust[i].x > cols + 1) dust[i] = newDust(false)
      }
    }

    const resize = () => {
      const colsBefore = cols
      W = window.innerWidth
      H = window.innerHeight
      cols = Math.ceil(W / CELL)
      rows = Math.ceil(H / CELL)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (cols !== colsBefore) seed()
      draw()
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (document.hidden || now - last < TICK_MS) return
      last = now
      tick++
      step()
      draw()
    }

    window.addEventListener('resize', resize)
    resize()
    if (!reduce) raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return <canvas ref={ref} className="pixel-wind" aria-hidden="true" />
}

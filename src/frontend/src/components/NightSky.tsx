import { useEffect, useRef } from 'react'

const CELL = 14
const TICK_MS = 1000 / 12
const GLYPHS = 'tS%;x+'
const INK = '#0f1012'

const COLORS: Record<string, string> = {
  a: '#f4a259', // amber
  A: '#f7b87e', // amber terang
  w: '#d9dbe0', // kartu dan bintang
  m: '#8b9099', // kelelawar
  k: '#2f3238', // siluet tubuh dan topi
  b: '#c98042', // pita topi
  f: '#e9e4da', // wajah pucat
  s: '#6f6c66', // bayangan topi di wajah
  e: '#ffd29a', // kilau mata
  t: '#8b9099', // tongkat
  c: '#3a3e46', // jubah
  C: '#6e4424', // lapisan dalam jubah
  r: '#1d1f23', // atap
  R: '#5a4630', // tepi atap
}

const FIGURE = [
  '...kkkkk..',
  '...kkkkk..',
  '...kkkkk..',
  '...bbbbb..',
  '.kkkkkkkkk',
  '...sssss..',
  '...fefef..',
  '...fffff..',
  '....fff...',
  '...kkkkk..',
  '..kkkkkkk.',
  '.kkkkkkkkk',
  '.kkkkkkkkk',
  'tkkkkkkkkk',
  't.kkkkkkkk',
  't.kkkkkkkk',
  't.kkkkkkkk',
  't..kkkkkkk',
  't..kk..kk.',
  't..kk..kk.',
  't..kk..kk.',
  'A.kkk.kkk.',
]
const FIGURE_W = FIGURE[0].length
const CAPE_TOP = 10
const CAPE_LEN = [1, 2, 2, 3, 3, 4, 4, 4, 3, 2]

const CARD = ['www', 'wAw', 'www', 'www']
const BAT = [
  ['m...m', '.mmm.'],
  ['.mmm.', 'm...m'],
]

interface Faller {
  x: number
  y: number
  speed: number
  phase: number
}

function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 974634179) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

export default function NightSky() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const host = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!canvas || !host || !ctx) return

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0
    let H = 0
    let cols = 0
    let rows = 0
    let tick = 0
    let last = 0
    let raf = 0
    let onScreen = true
    let dots: HTMLCanvasElement | null = null
    let stars: { x: number; y: number }[] = []
    let cards: Faller[] = []
    let bats: Faller[] = []

    const fade = (px: number, py: number) => {
      const fy = 1 - smooth(H * 0.42, H * 0.85, py)
      const dx = (px - W / 2) / (Math.min(W, 780) / 2)
      const dy = (py - 175) / 150
      const clear = 0.12 + 0.88 * smooth(0.55, 1.15, Math.hypot(dx, dy))
      return fy * clear
    }

    const cell = (gx: number, gy: number, color: string, alpha: number) => {
      if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return
      const px = gx * CELL
      const py = gy * CELL
      const a = alpha * fade(px + CELL / 2, py + CELL / 2)
      if (a < 0.02) return
      ctx.globalAlpha = a
      ctx.fillStyle = color
      ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2)
      const g = GLYPHS[Math.floor(hash(gx, gy, Math.floor((tick + hash(gx, gy) * 60) / 20)) * GLYPHS.length)]
      ctx.globalAlpha = a * 0.7
      ctx.fillStyle = INK
      ctx.fillText(g, px + CELL / 2, py + CELL / 2 + 0.5)
    }

    const sprite = (rowsArt: string[], gx: number, gy: number, alpha: number, glow = 1) => {
      rowsArt.forEach((line, y) => {
        for (let x = 0; x < line.length; x++) {
          const k = line[x]
          if (k === '.') continue
          if (k === 'e') cell(gx + x, gy + y, glow > 0.5 ? COLORS.e : COLORS.s, alpha)
          else cell(gx + x, gy + y, COLORS[k], alpha)
        }
      })
    }

    const seed = () => {
      stars = Array.from({ length: Math.round((W * H) / 45000) }, (_, i) => ({
        x: Math.floor(hash(i, 1) * cols),
        y: Math.floor(hash(i, 2) * rows * 0.6),
      }))
      cards = Array.from({ length: W < 720 ? 2 : 3 }, (_, i) => ({
        x: Math.floor(hash(i, 3) * cols),
        y: -hash(i, 4) * rows * 0.6,
        speed: 0.12 + hash(i, 5) * 0.1,
        phase: hash(i, 6) * 6,
      }))
      bats = Array.from({ length: W < 720 ? 1 : 2 }, (_, i) => ({
        x: -8 - hash(i, 7) * cols,
        y: 3 + Math.floor(hash(i, 8) * rows * 0.3),
        speed: 0.18 + hash(i, 9) * 0.12,
        phase: Math.floor(hash(i, 10) * 8),
      }))
    }

    const buildDots = () => {
      dots = document.createElement('canvas')
      dots.width = Math.ceil(W)
      dots.height = Math.ceil(H)
      const d = dots.getContext('2d')
      if (!d) return
      d.fillStyle = '#ededed'
      for (let gy = 0; gy < rows; gy += 2) {
        for (let gx = 0; gx < cols; gx += 2) {
          const a = 0.07 * fade(gx * CELL, gy * CELL)
          if (a < 0.01) continue
          d.globalAlpha = a
          d.fillRect(gx * CELL + CELL / 2 - 1, gy * CELL + CELL / 2 - 1, 2, 2)
        }
      }
    }

    const step = () => {
      for (const c of cards) {
        c.y += c.speed
        if (c.y > rows * 0.8) {
          c.y = -5
          c.x = Math.floor(Math.random() * cols)
        }
      }
      for (const b of bats) {
        b.x += b.speed
        if (b.x > cols + 6) {
          b.x = -8 - Math.random() * cols * 0.5
          b.y = 3 + Math.floor(Math.random() * rows * 0.3)
        }
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      if (dots) {
        ctx.globalAlpha = 1
        ctx.drawImage(dots, 0, 0)
      }

      for (const s of stars) {
        const tw = 0.5 + 0.5 * Math.sin(tick * 0.08 + hash(s.x, s.y) * 40)
        cell(s.x, s.y, COLORS.w, 0.08 + 0.22 * tw)
      }

      const showFigure = W >= 1000
      const fx = Math.round(Math.max(W / 2 + 385, W - 250) / CELL)
      const fy = 3

      const mr = showFigure ? (W >= 1300 ? 8 : 6) : W < 720 ? 3 : 4
      const mx = showFigure ? fx + (W >= 1300 ? 4 : 5) : Math.round((W * 0.86) / CELL)
      const my = showFigure ? fy + 7 : Math.round(110 / CELL)
      for (let y = -mr; y <= mr; y++) {
        for (let x = -mr; x <= mr; x++) {
          if (x * x + y * y > mr * mr + mr * 0.6) continue
          const crater = hash(x + 50, y + 50) < 0.18
          cell(mx + x, my + y, crater ? COLORS.a : COLORS.A, (crater ? 0.4 : 0.55) * (showFigure ? 0.75 : 1))
        }
      }

      for (const c of cards) {
        const sway = Math.round(Math.sin(c.y * 0.35 + c.phase) * 1.5)
        sprite(CARD, c.x + sway, Math.round(c.y), 0.4)
      }

      for (const b of bats) {
        const frame = BAT[Math.floor((tick + b.phase) / 4) % 2]
        const bob = Math.round(Math.sin((tick + b.phase * 10) * 0.12))
        sprite(frame, Math.round(b.x), b.y + bob, 0.55)
      }

      if (showFigure) {
        const roofY = fy + FIGURE.length

        for (let x = fx - 5; x < cols; x++) {
          cell(x, roofY, COLORS.R, 0.75)
          cell(x, roofY + 1, COLORS.r, 0.9)
          cell(x, roofY + 2, COLORS.r, 0.9)
        }
        for (let y = roofY - 4; y < roofY; y++) {
          for (let x = fx + 14; x < fx + 17; x++) cell(x, y, COLORS.r, 0.9)
        }

        CAPE_LEN.forEach((len, i) => {
          const wave = Math.round(Math.sin(tick * 0.12 - i * 0.6) * 1.2)
          const n = Math.max(1, len + wave)
          for (let j = 0; j < n; j++) {
            const lining = j === 0 && i >= 3 && i <= 7
            cell(fx + FIGURE_W + j, fy + CAPE_TOP + i, lining ? COLORS.C : COLORS.c, 0.95)
          }
        })

        const glow = tick % 90 < 6 ? 1 : 0
        sprite(FIGURE, fx, fy, 1, glow)
      }

      ctx.globalAlpha = 1
    }

    const resize = () => {
      const r = host.getBoundingClientRect()
      const widthChanged = Math.ceil(r.width / CELL) !== cols
      W = r.width
      H = r.height
      cols = Math.ceil(W / CELL)
      rows = Math.ceil(H / CELL)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (widthChanged || cards.length === 0) seed()
      buildDots()
      draw()
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!onScreen || document.hidden || now - last < TICK_MS) return
      last = now
      tick++
      step()
      draw()
    }

    const ro = new ResizeObserver(resize)
    ro.observe(host)
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
    })
    io.observe(canvas)
    resize()
    if (!reduce) raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  return <canvas ref={ref} className="night-sky" aria-hidden="true" />
}

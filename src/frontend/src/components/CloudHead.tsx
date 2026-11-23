import { useEffect, useRef } from 'react'

// Karakter pixel art di hero: pria berjas dan bertopi bowler yang wajahnya tertutup awan.
const GW = 34
const GH = 46
const BANK_PAD = 8 // awan penutup boleh melebar sejauh ini di kiri dan kanan kisi
const CX = 17
const TICK_MS = 1000 / 12
const GLYPHS = 'tS%;x+'

const C = {
  hat: '#1e2342',
  hatHi: '#3a4170',
  band: '#2c3150',
  cloud: ['#ffffff', '#e2eaf9', '#c5d3ee', '#a9bbe0'],
  suit: '#7c5e5b',
  suitLit: '#8a6a63',
  suitDark: '#5c4442',
  lapel: '#93726b',
  shirtA: '#e8eef9',
  shirtB: '#a3b6de',
  tieA: '#3d58a6',
  tieB: '#6c86cf',
  collar: '#f4f7fd',
  button: '#4a3634',
  speck: '#2a3050',
}
const INK = '#0e1330'
const CLOUD_INK = '#7d97cf'

const HEAD = { x: CX, y: 16.5 }
// gumpalan awan: lebih lebar dari topi dan bergelombang, seperti awan kumulus
const PUFFS = [
  [0, 0, 6.4],
  [-6.4, -1.4, 4.6],
  [6.6, -1.8, 4.8],
  [-10.2, 2, 3.8],
  [10.4, 2.4, 4],
  [-4.2, 4.6, 4.4],
  [4.6, 4.8, 4.4],
  [0, 6, 4],
  [-2.6, -4, 4.6],
  [3, -4.2, 4.4],
  [-8.2, -3.2, 3.2],
  [8.6, -3, 3.2],
  [-12.4, -0.4, 2.6],
  [12.8, 0, 2.6],
]

interface Wisp {
  x: number
  y: number
  r: number
  life: number
}

function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 974634179) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export default function CloudHead() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const host = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!canvas || !host || !ctx) return

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0
    let H = 0
    let cell = 12
    let ox = 0
    let oy = 0
    let tick = 0
    let last = 0
    let raf = 0
    let onScreen = true
    let wisps: Wisp[] = []

    const paint = (gx: number, gy: number, color: string, alpha = 1, ink = INK, inkAlpha = 0.28) => {
      if (gx < -BANK_PAD || gy < 0 || gx >= GW + BANK_PAD || gy >= GH) return
      const px = ox + gx * cell
      const py = oy + gy * cell
      ctx.globalAlpha = alpha
      ctx.fillStyle = color
      ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2)
      const g = GLYPHS[Math.floor(hash(gx, gy, Math.floor((tick + hash(gx, gy) * 60) / 20)) * GLYPHS.length)]
      ctx.globalAlpha = alpha * inkAlpha
      ctx.fillStyle = ink
      ctx.fillText(g, px + cell / 2, py + cell / 2 + 0.5)
    }

    const body = () => {
      // badan berhenti di baris 40; di bawahnya hanya awan yang memudar
      for (let y = 21; y < 40; y++) {
        if (y <= 24) {
          for (let dx = -3; dx <= 3; dx++) paint(CX + dx, y, Math.abs(dx) <= 1 ? C.shirtA : C.collar)
          continue
        }
        const hw = y === 25 ? 8 : y === 26 ? 11 : y === 27 ? 13 : y === 28 ? 14.5 : 15.5
        const v = Math.max(0, 3.5 - (y - 25) * 0.22)
        for (let x = 0; x < GW; x++) {
          const dx = x + 0.5 - CX
          const ad = Math.abs(dx)
          if (ad > hw) continue
          let color: string
          if (ad <= v && y <= 41) {
            const tie = ad <= 0.6 && y >= 26 && y <= 40
            color = tie ? (y % 2 ? C.tieA : C.tieB) : x % 2 ? C.shirtA : C.shirtB
          } else if (ad <= v + 2.2 && y <= 37) {
            color = C.lapel
          } else if (y >= 31 && ad >= 11.6 && ad <= 12.6) {
            color = C.suitDark
          } else if (y === 36 && dx >= -11 && dx <= -5.5) {
            color = C.suitDark
          } else if ((y === 40 || y === 43) && dx > -1.6 && dx < -0.4) {
            color = C.button
          } else {
            color = dx < -4 ? C.suitLit : C.suit
          }
          paint(x, y, color)
        }
      }
    }

    const puffAt = (i: number) => {
      const [px, py, r] = PUFFS[i]
      const t = reduce ? 0 : tick * 0.05
      return {
        x: HEAD.x + px + Math.sin(t + i * 1.7) * 0.45,
        y: HEAD.y + py + Math.cos(t * 0.8 + i * 2.1) * 0.35,
        r: r + Math.sin(t * 1.3 + i) * 0.25,
      }
    }

    const head = () => {
      const puffs = PUFFS.map((_, i) => puffAt(i))
      // gumpalan paling dominan di sel ini menentukan bayangannya (cahaya dari kiri atas)
      const dominant = (x: number, y: number) => {
        let best = -1
        let pick = puffs[0]
        for (const p of puffs) {
          const d = 1 - Math.hypot(x + 0.5 - p.x, (y + 0.5 - p.y) * 1.05) / p.r
          if (d > best) {
            best = d
            pick = p
          }
        }
        return { d: best, p: pick }
      }
      for (let y = 2; y < 30; y++) {
        for (let x = 0; x < GW; x++) {
          const { d, p } = dominant(x, y)
          if (d < 0) continue
          const lx = (x + 0.5 - p.x) / p.r
          const ly = (y + 0.5 - p.y) / p.r
          const light = -(lx * 0.55 + ly * 0.85) + d * 0.6
          const bottom = y > HEAD.y + 5
          const k = bottom && ly > 0.3 ? 3 : light > 0.45 ? 0 : light > 0.05 ? 1 : light > -0.35 ? 2 : 3
          paint(x, y, C.cloud[k], 1, CLOUD_INK, 0.3)
        }
      }
      // gumpalan kecil yang terlepas dan hanyut ke kanan atas
      for (const w of wisps) {
        const a = Math.min(1, w.life / 30) * 0.85
        for (let y = Math.floor(w.y - w.r); y <= w.y + w.r; y++) {
          for (let x = Math.floor(w.x - w.r); x <= w.x + w.r; x++) {
            if (Math.hypot(x + 0.5 - w.x, y + 0.5 - w.y) <= w.r) paint(x, y, C.cloud[1], a, CLOUD_INK, 0.3)
          }
        }
      }
    }

    const hat = () => {
      const bob = !reduce && tick % 140 < 8 ? -1 : 0
      const crown = [3, 4, 5, 5, 5, 5, 5]
      crown.forEach((hw, i) => {
        const y = 1 + i + bob
        for (let dx = -hw; dx < hw; dx++) paint(CX + dx, y, i === 6 ? C.band : dx < -hw + 2 && i > 0 ? C.hatHi : C.hat)
      })
      for (let dx = -9; dx < 9; dx++) paint(CX + dx, 8 + bob, Math.abs(dx + 0.5) > 7.5 ? C.hatHi : C.hat)
      paint(CX - 9, 7 + bob, C.hat)
      paint(CX + 8, 7 + bob, C.hat)
    }

    const specks = () => {
      for (let i = 0; i < 6; i++) {
        const t = reduce ? i * 40 : tick * (0.02 + hash(i, 2) * 0.02) + i * 7
        const rx = 11 + hash(i, 3) * 5
        const ry = 7 + hash(i, 4) * 5
        const x = Math.round(HEAD.x + Math.cos(t) * rx)
        const y = Math.round(HEAD.y - 1 + Math.sin(t * 1.3) * ry)
        paint(x, y, C.speck, 0.75, '#ffffff', 0)
      }
    }

    const step = () => {
      for (const w of wisps) {
        w.x += 0.12
        w.y -= 0.05
        w.life--
      }
      wisps = wisps.filter((w) => w.life > 0 && w.x < GW + 2)
      if (tick % 45 === 0 && wisps.length < 3) {
        wisps.push({ x: HEAD.x + 9 + hash(tick, 1) * 2, y: HEAD.y - 3 + hash(tick, 2) * 6, r: 1.4 + hash(tick, 3) * 1.2, life: 90 })
      }
    }

    // gugusan awan pixel yang menutupi batas bawah badan agar karakter tidak terpotong lurus
    const BANK = [
      [-5, 41, 5.2],
      [2, 40, 5.6],
      [9, 41.5, 5],
      [16, 39.6, 6],
      [23, 41, 5.4],
      [30, 40.2, 5.6],
      [37, 41.4, 5],
      [12, 44, 6],
      [26, 44, 6],
    ]
    const bank = () => {
      const t = reduce ? 0 : tick * 0.04
      const puffs = BANK.map(([x, y, r], i) => ({
        x: x + Math.sin(t + i * 1.3) * 0.5,
        y: y + Math.cos(t * 0.8 + i) * 0.3,
        r,
      }))
      for (let y = 32; y < GH; y++) {
        for (let x = -BANK_PAD; x < GW + BANK_PAD; x++) {
          let best = -1
          let p = puffs[0]
          for (const q of puffs) {
            const d = 1 - Math.hypot(x + 0.5 - q.x, (y + 0.5 - q.y) * 1.1) / q.r
            if (d > best) {
              best = d
              p = q
            }
          }
          // baris paling bawah selalu terisi agar tepi kanvas tertutup
          if (best < 0 && y < GH - 5) continue
          const lx = (x + 0.5 - p.x) / p.r
          const ly = (y + 0.5 - p.y) / p.r
          const light = -(lx * 0.55 + ly * 0.85) + Math.max(best, 0) * 0.6
          const k = light > 0.45 ? 0 : light > 0.05 ? 1 : light > -0.35 ? 2 : 3
          const edge = Math.min(1, (x + BANK_PAD + 1) / 4, (GW + BANK_PAD - x) / 4, ((GH - y) / 7) ** 2)
          paint(x, y, C.cloud[k], edge, CLOUD_INK, 0.3)
        }
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      body()
      head()
      hat()
      specks()
      bank()
      ctx.globalAlpha = 1
    }

    const resize = () => {
      const r = host.getBoundingClientRect()
      W = r.width
      H = r.height
      cell = Math.max(5, Math.floor(Math.min(H / GH, W / GW)))
      ox = Math.round((W - GW * cell) / 2)
      oy = 0
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.font = `600 ${Math.max(6, Math.round(cell * 0.62))}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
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

  return <canvas ref={ref} className="cloud-head" aria-hidden="true" />
}

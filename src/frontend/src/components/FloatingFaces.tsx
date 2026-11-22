import { useEffect, useRef } from 'react'


const LEFT = ['s05_05', 's13_01', 's21_02', 's30_02']
const RIGHT = ['s43_03', 's09_02']

const PALETTE = ['#16236b', '#22379d', '#3052d3', '#4f74e0', '#7a9fee', '#a9c6f6', '#d3e3fc', '#f6f9ff']
const PX_W = 20
const PX_H = 25
const WORD = 'IniMukaSiapa'
const PER_LANE = 230
// posisi lajur melintang pita (-1 dan 1 = tepi); tepi dibuat rapat agar pita terbaca seperti lintasan
const LANES = [-1, -0.93, -0.62, -0.3, 0, 0.3, 0.62, 0.93, 1]
const FONT_SIZES = [7, 8.5, 10]
const PERSPECTIVE = 700
const FRAME_MS = 1000 / 30
const CONTENT = 1080
const INTRO_MS = 1.6
const INTRO_STAGGER = 0.9
const PHOTO_DELAY = 1.3
const SCATTER_X = 220
const SCATTER_Y = 260
const REPEL_R = 110
const REPEL_PUSH = 52
// jumlah puntiran pita sepanjang lintasan, kecepatan puntir (rad/detik), dan laju aliran (px/detik)
const TWISTS = 1.35
const SPIN = 0.12
const FLOW = 14
const SAMPLES = 360

interface Photo {
  levels: Uint8Array | null
}

interface Ribbon {
  photos: Photo[]
  /** titik kendali lintasan dari bawah ke kanan atas, sebelum diayun */
  ctrl: [number, number][]
  halfWidth: number
  tile: number
}

interface Particle {
  u: number
  v: number
  jitter: number
  glyph: string
  dot: boolean
  /** indeks FONT_SIZES untuk huruf, atau jari-jari (px) untuk titik */
  size: number
}

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function toLevels(img: HTMLImageElement): Uint8Array {
  const c = document.createElement('canvas')
  c.width = PX_W
  c.height = PX_H
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, PX_W, PX_H)
  const { data } = ctx.getImageData(0, 0, PX_W, PX_H)
  const n = PX_W * PX_H
  const lum = new Float32Array(n)
  for (let i = 0; i < n; i++) lum[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
  const sorted = Array.from(lum).sort((a, b) => a - b)
  const lo = sorted[Math.floor(n * 0.02)]
  const hi = sorted[Math.floor(n * 0.98)]
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, (lum[i] - lo) / Math.max(1, hi - lo)))
    out[i] = Math.min(PALETTE.length - 1, Math.floor(t * PALETTE.length))
  }
  return out
}

export default function FloatingFaces() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const host = canvas?.parentElement?.parentElement // .hero-stage
    const ctx = canvas?.getContext('2d')
    if (!canvas || !host || !ctx) return

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0
    let H = 0
    let raf = 0
    let last = 0
    let onScreen = true
    const t0 = performance.now()

    const photos = (names: string[]): Photo[] => names.map(() => ({ levels: null }))
    const sides = [photos(LEFT), photos(RIGHT)]
    let ribbon: Ribbon | null = null
    let floaters: { ph: Photo; x: number; y: number; w: number; tilt: number; speed: number; phase: number }[] = []

    const particles: Particle[] = Array.from({ length: PER_LANE * LANES.length }, (_, i) => {
      const j = Math.floor(i / LANES.length)
      const lane = i % LANES.length
      const v = LANES[lane]
      const dot = hash(i, 4) < 0.55
      return {
        u: (j + lane * 0.37 + hash(i, 1) * 0.4) / PER_LANE,
        v: Math.max(-1, Math.min(1, v + (hash(i, 2) - 0.5) * (Math.abs(v) > 0.9 ? 0.03 : 0.22))),
        jitter: (hash(i, 3) - 0.5) * 0.5,
        glyph: WORD[(PER_LANE - 1 - j + lane * 4) % WORD.length],
        dot,
        size: dot ? (hash(i, 6) < 0.06 ? 1.9 : 0.5 + hash(i, 6) * 0.7) : Math.floor(hash(i, 6) * FONT_SIZES.length),
      }
    })
      .filter((p, i) => hash(i, 5) < (Math.abs(p.v) > 0.9 ? 0.9 : 0.5))
      // kelompokkan per ukuran huruf agar font tidak diganti di setiap partikel
      .sort((a, b) => (a.dot ? -1 : a.size) - (b.dot ? -1 : b.size))
    const N = particles.length
    const px = new Float32Array(N)
    const py = new Float32Array(N)
    const pa = new Float32Array(N)
    const pk = new Float32Array(N)
    const pz = new Float32Array(N)

    const layout = () => {
      const r = host.getBoundingClientRect()
      W = r.width
      H = r.height
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const gutter = (W - CONTENT) / 2 + 22
      const hw = Math.max(50, Math.min(115, gutter * 0.48))
      const tile = Math.max(64, Math.min(96, gutter * 0.46))
      const art = host.querySelector<HTMLElement>('.hero-art')
      const artBottom = art ? art.getBoundingClientRect().bottom - r.top - 40 : H * 0.6
      const rightTop = Math.min(artBottom, H - 280)
      const rx = W - gutter / 2
      floaters = [
        { ph: sides[1][0], x: rx - 14, y: rightTop + 90, w: tile * 1.1, tilt: 3, speed: 0.9, phase: 0 },
        { ph: sides[1][1], x: rx + 22, y: rightTop + 260, w: tile * 0.92, tilt: -3, speed: 0.75, phase: 2 },
      ]
      const A = hw * 0.85
      // liukan kiri tidak boleh terpotong tepi layar
      const cx = Math.max(gutter / 2, 0.65 * A + hw + 12)
      const bend = Math.max(80, Math.min(240, gutter * 0.95))
      const top = 30
      const span = H - top
      ribbon = {
        photos: sides[0],
        halfWidth: hw,
        tile,
        ctrl: [
          [cx - 0.3 * A, H + 90],
          [cx + 0.6 * A, H - 0.2 * span],
          [cx - 0.65 * A, H - 0.46 * span],
          [cx + 0.15 * A, H - 0.68 * span],
          [cx + bend * 0.45, top + 0.2 * span],
          [cx + bend + 0.6 * A, top - 20],
        ],
      }
    }

    // lintasan diambil sampelnya per bingkai (titik kendali sedikit berayun) lalu dibagi rata menurut panjang busur
    const sx = new Float32Array(SAMPLES)
    const sy = new Float32Array(SAMPLES)
    const stx = new Float32Array(SAMPLES)
    const sty = new Float32Array(SAMPLES)
    const RAW = 240
    const rx = new Float32Array(RAW)
    const ry = new Float32Array(RAW)
    const rl = new Float32Array(RAW)
    let pathLen = 1

    const buildPath = (rb: Ribbon, time: number) => {
      const P = rb.ctrl.map(([x, y], i) => {
        const inner = i > 0 && i < rb.ctrl.length - 1
        return [x + (inner && !reduce ? Math.sin(time * 0.22 + i * 1.9) * 14 : 0), y] as [number, number]
      })
      const segs = P.length - 1
      for (let i = 0; i < RAW; i++) {
        const g = (i / (RAW - 1)) * segs
        const k = Math.min(segs - 1, Math.floor(g))
        const t = g - k
        const p0 = P[Math.max(0, k - 1)]
        const p1 = P[k]
        const p2 = P[k + 1]
        const p3 = P[Math.min(segs, k + 2)]
        const t2 = t * t
        const t3 = t2 * t
        // spline Catmull-Rom
        rx[i] = 0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3)
        ry[i] = 0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3)
        rl[i] = i === 0 ? 0 : rl[i - 1] + Math.hypot(rx[i] - rx[i - 1], ry[i] - ry[i - 1])
      }
      pathLen = rl[RAW - 1]
      let j = 0
      for (let i = 0; i < SAMPLES; i++) {
        const target = (i / (SAMPLES - 1)) * pathLen
        while (j < RAW - 2 && rl[j + 1] < target) j++
        const f = (target - rl[j]) / Math.max(1e-6, rl[j + 1] - rl[j])
        sx[i] = rx[j] + (rx[j + 1] - rx[j]) * f
        sy[i] = ry[j] + (ry[j + 1] - ry[j]) * f
      }
      for (let i = 0; i < SAMPLES; i++) {
        const a = Math.max(0, i - 1)
        const b = Math.min(SAMPLES - 1, i + 1)
        const dx = sx[b] - sx[a]
        const dy = sy[b] - sy[a]
        const l = Math.hypot(dx, dy) || 1
        stx[i] = dx / l
        sty[i] = dy / l
      }
    }

    // titik pada permukaan pita: u sepanjang lintasan (0 bawah, 1 kanan atas), v melintang (-1..1)
    const onRibbon = (rb: Ribbon, u: number, v: number, time: number) => {
      const g = Math.min(SAMPLES - 1, Math.max(0, u * (SAMPLES - 1)))
      const i = Math.min(SAMPLES - 2, Math.floor(g))
      const f = g - i
      const cxp = sx[i] + (sx[i + 1] - sx[i]) * f
      const cyp = sy[i] + (sy[i + 1] - sy[i]) * f
      const tx = stx[i]
      const ty = sty[i]
      // pita menjauh ke kanan atas, jadi menyempit seperti lintasan dalam perspektif
      const taper = 1 - 0.4 * u
      const theta = u * TWISTS * Math.PI * 2 + time * SPIN
      const w = rb.halfWidth * taper
      const z = v * w * Math.sin(theta)
      const k = (PERSPECTIVE / (PERSPECTIVE - z)) * (0.7 + 0.3 * taper)
      const off = v * w * Math.cos(theta) * k
      // normal lintasan (-ty, tx) menunjuk ke kanan saat lintasan naik
      return { x: cxp - ty * off, y: cyp + tx * off, z: z / Math.max(1, w), k, theta, tx, ty }
    }

    const intro = (time: number, delay: number, dur: number) => {
      if (reduce) return 1
      const t = Math.min(1, Math.max(0, (time - delay) / dur))
      return 1 - (1 - t) ** 3
    }

    const endFade = (u: number) => smooth(0.02, 0.12, u) * (1 - smooth(0.86, 0.99, u))

    const mouse = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, on: 0, target: 0 }
    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      mouse.tx = e.clientX - r.left
      mouse.ty = e.clientY - r.top
      if (mouse.target === 0) {
        mouse.x = mouse.tx
        mouse.y = mouse.ty
      }
      mouse.target = 1
    }
    const onLeave = () => {
      mouse.target = 0
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)

    // foto pixel: kotak berjarak berpalet langit; sisi belakang dicerminkan dan diredupkan
    const pixelPhoto = (levels: Uint8Array, cx: number, cy: number, w: number, h: number, alpha: number, back: boolean) => {
      const cw = w / PX_W
      const ch = h / PX_H
      const gap = Math.min(1, cw * 0.18)
      const x0 = cx - w / 2
      const y0 = cy - h / 2
      ctx.globalAlpha = alpha
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.fillRect(x0 - 3, y0 - 3, w + 6, h + 6)
      for (let yy = 0; yy < PX_H; yy++) {
        for (let xx = 0; xx < PX_W; xx++) {
          const lvl = levels[yy * PX_W + (back ? PX_W - 1 - xx : xx)]
          ctx.fillStyle = PALETTE[back ? Math.max(0, lvl - 2) : lvl]
          ctx.fillRect(x0 + xx * cw, y0 + yy * ch, cw - gap, ch - gap)
        }
      }
    }

    const drawParticles = (front: boolean) => {
      let font = -1
      for (let i = 0; i < N; i++) {
        const a = pa[i]
        if (a < 0.03 || pz[i] >= 0 !== front) continue
        const p = particles[i]
        const x = px[i]
        const y = py[i]
        ctx.globalAlpha = a
        // langit di bagian bawah hero terang, jadi partikel di sana berwarna biru agar tetap terlihat
        ctx.fillStyle = y < H * 0.5 ? '#ffffff' : '#3052d3'
        if (p.dot) {
          const r = p.size * pk[i]
          if (r < 1) {
            ctx.fillRect(x - r, y - r, r * 2, r * 2)
          } else {
            ctx.beginPath()
            ctx.arc(x, y, r, 0, Math.PI * 2)
            ctx.fill()
          }
        } else {
          if (font !== p.size) {
            font = p.size
            ctx.font = `500 ${FONT_SIZES[font]}px ui-monospace, SFMono-Regular, Menlo, monospace`
          }
          ctx.fillText(p.glyph, x + p.jitter * 8, y)
        }
      }
    }

    const draw = (time: number) => {
      ctx.clearRect(0, 0, W, H)
      mouse.x += (mouse.tx - mouse.x) * 0.2
      mouse.y += (mouse.ty - mouse.y) * 0.2
      mouse.on += (mouse.target - mouse.on) * 0.12

      const rb = ribbon
      if (rb && H > 200) {
        buildPath(rb, time)
        const flow = (time * FLOW) / pathLen

        for (let i = 0; i < N; i++) {
          const p = particles[i]
          const u = (p.u + flow) % 1
          const q = onRibbon(rb, u, p.v, time)
          const e = intro(time, hash(i, 7) * INTRO_STAGGER, INTRO_MS)
          let x = q.x + (1 - e) * (hash(i, 8) - 0.5) * 2 * SCATTER_X
          let y = q.y + (1 - e) * (hash(i, 9) - 0.5) * 2 * SCATTER_Y
          if (mouse.on > 0.01) {
            const dx = x - mouse.x
            const dy = y - mouse.y
            const d = Math.hypot(dx, dy)
            if (d < REPEL_R && d > 0.001) {
              const f = (1 - d / REPEL_R) ** 2 * REPEL_PUSH * mouse.on * (0.7 + hash(i, 10) * 0.6)
              x += (dx / d) * f
              y += (dy / d) * f
            }
          }
          px[i] = x
          py[i] = y
          pk[i] = q.k
          pz[i] = q.z
          pa[i] = endFade(u) * (0.22 + 0.7 * (q.z + 1) / 2) * Math.min(1, 0.15 + e * 1.2)
        }

        drawParticles(false)

        const n = rb.photos.length
        const pin = intro(time, PHOTO_DELAY, 0.8)
        for (let i = 0; i < n; i++) {
          const levels = rb.photos[i].levels
          if (!levels) continue
          const u = (0.06 + i / n + flow * 0.8) % 1
          const q = onRibbon(rb, u, 0, time)
          const face = Math.cos(q.theta) // 1 = menghadap penonton, negatif = sisi belakang
          const a = endFade(u) * (face > 0 ? 0.55 + 0.45 * face : 0.3) * pin
          if (a < 0.03) continue
          const scale = q.k * (1 - 0.3 * u)
          ctx.save()
          ctx.translate(q.x, q.y)
          ctx.rotate(Math.atan2(q.tx, -q.ty) * 0.55)
          pixelPhoto(levels, 0, 0, rb.tile * scale * Math.max(0.08, Math.abs(face)), rb.tile * 1.25 * scale, a, face < 0)
          ctx.restore()
        }

        drawParticles(true)
      }

      for (const f of floaters) {
        const levels = f.ph.levels
        if (!levels) continue
        const bob = reduce ? 0 : Math.sin(time * f.speed + f.phase) * 7
        const a = 0.95 * intro(time, PHOTO_DELAY, 0.8)
        ctx.save()
        ctx.translate(f.x, f.y + bob)
        ctx.rotate((f.tilt * Math.PI) / 180)
        pixelPhoto(levels, 0, 0, f.w, f.w * 1.25, a, false)
        ctx.restore()
      }
      ctx.globalAlpha = 1
    }

    ;[LEFT, RIGHT].forEach((names, s) =>
      names.forEach((name, i) => {
        const img = new Image()
        img.onload = () => {
          sides[s][i].levels = toLevels(img)
          if (reduce) draw(0)
        }
        img.src = `/sim/${name}.jpg`
      }),
    )

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!onScreen || document.hidden || now - last < FRAME_MS) return
      last = now
      draw((now - t0) / 1000)
    }

    const ro = new ResizeObserver(() => {
      layout()
      draw(reduce ? 0 : (performance.now() - t0) / 1000)
    })
    ro.observe(host)
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
    })
    io.observe(canvas)
    layout()
    if (!reduce) raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  return (
    <div className="floating-faces" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  )
}

import { useEffect, useRef } from 'react'

// Foto dataset sebagai pixel art: berputar pada heliks 3D di kiri, melayang biasa di kanan.

const LEFT = ['s05_05', 's13_01', 's21_02', 's30_02']
const RIGHT = ['s43_03', 's09_02']

const PALETTE = ['#16236b', '#22379d', '#3052d3', '#4f74e0', '#7a9fee', '#a9c6f6', '#d3e3fc', '#f6f9ff']
const PX_W = 20
const PX_H = 25
// partikel ASCII mengeja nama aplikasi berulang-ulang di sepanjang tiap untai heliks
const WORD = 'IniMukaSiapa'
const PER_STRAND = 150
// tiap untai berupa pita beberapa lajur huruf yang sedikit bergeser sudutnya
const LANES = [-0.42, -0.2, 0, 0.2, 0.42]
const FONT_SIZES = [7, 8.5, 10]
const PERSPECTIVE = 700
const FRAME_MS = 1000 / 30
const CONTENT = 1080
const INTRO_MS = 1.6
const INTRO_STAGGER = 0.9
const PHOTO_DELAY = 1.3
const SCATTER_X = 220
const SCATTER_Y = 260

interface Photo {
  levels: Uint8Array | null
}

interface Strand {
  photos: Photo[]
  top: number
  bottom: number
  cx: number
  radius: number
  tile: number
  /** tinggi satu putaran; dibulatkan agar tinggi heliks berisi putaran utuh */
  turn: number
}

interface Particle {
  u: number
  strand: 0 | 1
  lane: number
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
    let strands: Strand[] = []
    let floaters: { ph: Photo; x: number; y: number; w: number; tilt: number; speed: number; phase: number }[] = []

    // huruf berjajar rapat di tiap untai (urutan u), jadi terbaca sebagai "IniMukaSiapa"
    const perRow = 2 * LANES.length
    const particles: Particle[] = Array.from({ length: PER_STRAND * perRow }, (_, i) => {
      const j = Math.floor(i / perRow)
      const lane = (i % perRow) >> 1
      return {
        u: (j + lane * 0.21 + hash(i, 1) * 0.35) / PER_STRAND,
        strand: (i % 2) as 0 | 1,
        lane: LANES[lane],
        jitter: (hash(i, 2) - 0.5) * 0.5,
        glyph: WORD[(PER_STRAND - 1 - j + lane * 4) % WORD.length],
        // banyak titik halus yang menyambung huruf-huruf menjadi pita yang berkesinambungan
        dot: hash(i, 4) < 0.55,
        size: hash(i, 4) < 0.55 ? (hash(i, 6) < 0.06 ? 1.9 : 0.5 + hash(i, 6) * 0.7) : Math.floor(hash(i, 6) * FONT_SIZES.length),
      }
    })
      // lajur tepi lebih jarang sehingga pita menipis ke pinggir
      .filter((p, i) => Math.abs(p.lane) < 0.1 || hash(i, 5) < (Math.abs(p.lane) > 0.3 ? 0.35 : 0.65))
      // kelompokkan per ukuran huruf agar font tidak diganti di setiap partikel
      .sort((a, b) => (a.dot ? -1 : a.size) - (b.dot ? -1 : b.size))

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
      // heliks dibuat lebar; sisi kanannya boleh sedikit masuk ke belakang kartu kaca
      const radius = Math.max(40, Math.min(130, gutter * 0.5))
      const tile = Math.max(64, Math.min(96, gutter * 0.46))
      const art = host.querySelector<HTMLElement>('.hero-art')
      const artBottom = art ? art.getBoundingClientRect().bottom - r.top - 40 : H * 0.6
      const rightTop = Math.min(artBottom, H - 280)
      const rx = W - gutter / 2
      floaters = [
        { ph: sides[1][0], x: rx - 14, y: rightTop + 90, w: tile * 1.1, tilt: 3, speed: 0.9, phase: 0 },
        { ph: sides[1][1], x: rx + 22, y: rightTop + 260, w: tile * 0.92, tilt: -3, speed: 0.75, phase: 2 },
      ]
      strands = [
        { photos: sides[0], top: 40, bottom: H - 20, cx: Math.max(gutter / 2, radius + 16), radius, tile, turn: fitTurn(H - 60) },
      ]
    }

    // sudut pada heliks bergantung pada ketinggian, sehingga titik yang naik ikut berputar
    const TURN_PX = 520
    const fitTurn = (span: number) => span / Math.max(1, Math.round(span / TURN_PX))
    const GOLDEN = Math.PI * (3 - Math.sqrt(5))
    const RISE = 18 // px per detik
    const angleAt = (y: number, s: Strand, time: number) => ((s.bottom - y) / s.turn) * Math.PI * 2 + time * 0.35

    const intro = (time: number, delay: number, dur: number) => {
      if (reduce) return 1
      const t = Math.min(1, Math.max(0, (time - delay) / dur))
      return 1 - (1 - t) ** 3
    }

    const project = (s: Strand, phi: number) => {
      const z = Math.cos(phi) * s.radius
      const k = PERSPECTIVE / (PERSPECTIVE - z)
      return { x: s.cx + Math.sin(phi) * s.radius * k, z, k }
    }

    const edgeFade = (s: Strand, y: number) => smooth(s.top, s.top + 70, y) * (1 - smooth(s.bottom - 70, s.bottom, y))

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
      for (let py = 0; py < PX_H; py++) {
        for (let px = 0; px < PX_W; px++) {
          const lvl = levels[py * PX_W + (back ? PX_W - 1 - px : px)]
          ctx.fillStyle = PALETTE[back ? Math.max(0, lvl - 2) : lvl]
          ctx.fillRect(x0 + px * cw, y0 + py * ch, cw - gap, ch - gap)
        }
      }
    }

    const draw = (time: number) => {
      ctx.clearRect(0, 0, W, H)
      for (const s of strands) {
        const span = s.bottom - s.top
        if (span < 120) continue

        let font = -1
        for (let pi = 0; pi < particles.length; pi++) {
          const p = particles[pi]
          const ty = s.bottom - ((p.u * span + time * RISE * 1.4) % span)
          const phi = angleAt(ty, s, time) + p.strand * Math.PI + p.lane + p.jitter * 0.2
          const { x: tx, z, k } = project(s, phi)
          // pembuka: huruf berangkat dari posisi acak lalu meluncur bergabung ke untai heliks
          const e = intro(time, hash(pi, 7) * INTRO_STAGGER, INTRO_MS)
          const x = tx + (1 - e) * (hash(pi, 8) - 0.5) * 2 * SCATTER_X
          const y = ty + (1 - e) * (hash(pi, 9) - 0.5) * 2 * SCATTER_Y
          const depth = (z / s.radius + 1) / 2
          const a = edgeFade(s, ty) * (0.25 + 0.7 * depth) * Math.min(1, 0.15 + e * 1.2)
          if (a < 0.03) continue
          ctx.globalAlpha = a
          // langit di bagian bawah hero terang, jadi partikel di sana berwarna biru agar tetap terlihat
          ctx.fillStyle = y < H * 0.5 ? '#ffffff' : '#3052d3'
          if (p.dot) {
            const r = p.size * k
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

        const n = s.photos.length
        const items = s.photos.map((ph, i) => {
          const y = s.bottom - (((i / n) * span + time * RISE) % span)
          // fase disebar dengan sudut emas agar foto bergantian depan, samping, dan belakang;
          // selisih sudut akibat jarak vertikal dinetralkan dulu supaya hasilnya tidak bergantung tinggi hero
          const spread = i * GOLDEN - ((i / n) * span * Math.PI * 2) / s.turn
          const phi = angleAt(y, s, time) + spread
          return { ph, y, phi, ...project(s, phi) }
        })
        items.sort((a, b) => a.z - b.z)
        for (const it of items) {
          const levels = it.ph.levels
          if (!levels) continue
          const face = Math.cos(it.phi) // 1 = menghadap penonton, negatif = sisi belakang
          const a = edgeFade(s, it.y) * (face > 0 ? 0.55 + 0.45 * face : 0.3) * intro(time, PHOTO_DELAY, 0.8)
          if (a < 0.03) continue
          const w = s.tile * it.k * Math.max(0.08, Math.abs(face))
          pixelPhoto(levels, it.x, it.y, w, s.tile * 1.25 * it.k, a, face < 0)
        }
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

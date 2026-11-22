import { useEffect, useMemo, useRef, useState } from 'react'

interface SimData {
  w: number
  h: number
  k: number
  sigma: number[]
  eta: number
  mean: number[]
  eigenfaces: number[][]
  train: { file: string; label: string; c: number[] }[]
  queries: { file: string; label: string; pixels: number[]; c: number[]; d: number[]; nearest: number }[]
}

const BASE = `${import.meta.env.BASE_URL}sim/`
const VB_W = 800
const VB_H = 380

// Durasi tiap fase (ms). Fase 0–3 praproses, 4–5 proyeksi, 6–7 pencocokan.
const DURATIONS = [1800, 1900, 1900, 2600, 2800, 3400, 2600, 3600]
const STAGE_START = [0, 4, 6]
const stageOf = (p: number) => (p >= 6 ? 2 : p >= 4 ? 1 : 0)

const SUB = '₀₁₂₃₄₅₆₇₈₉'
const sub = (n: number) => String(n).split('').map((d) => SUB[Number(d)]).join('')
const fmt = (n: number, d = 2) => n.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })
const gray = (v: number) => {
  const g = Math.round(Math.max(0, Math.min(1, v)) * 255)
  return `rgb(${g},${g},${g})`
}
// Biru langit untuk nilai positif, kuning untuk negatif, navy untuk nol.
function diverging(v: number, m: number) {
  const t = Math.max(-1, Math.min(1, v / m))
  const [r0, g0, b0] = [12, 35, 53]
  const [r1, g1, b1] = t >= 0 ? [157, 205, 249] : [243, 193, 107]
  const a = Math.abs(t)
  return `rgb(${Math.round(r0 + (r1 - r0) * a)},${Math.round(g0 + (g1 - g0) * a)},${Math.round(b0 + (b1 - b0) * a)})`
}

function pixelsToUrl(px: number[], w: number, h: number, scale = 8, normalize = false): string {
  const canvas = document.createElement('canvas')
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  let lo = 0
  let hi = 1
  if (normalize) {
    lo = Math.min(...px)
    hi = Math.max(...px)
  }
  const span = hi - lo || 1
  px.forEach((v, i) => {
    // Vektor disusun per kolom: indeks i = kolom * h + baris.
    const col = Math.floor(i / h)
    const row = i % h
    ctx.fillStyle = gray((v - lo) / span)
    ctx.fillRect(col * scale, row * scale, scale, scale)
  })
  return canvas.toDataURL()
}

const CAPTIONS = [
  'Foto Anda masuk dalam format RGB.',
  'Diubah ke grayscale: I = 0,299R + 0,587G + 0,114B.',
  'Ukurannya diperkecil. Simulasi ini memakai 12×15 piksel agar mudah dilihat, sedangkan aplikasi memakai 64×80 piksel.',
  'Piksel disusun kolom demi kolom menjadi vektor x dengan 180 elemen.',
  'Vektor dikurangi wajah rata-rata: a = x − μ. Biru berarti lebih terang daripada rata-rata, sedangkan kuning berarti lebih gelap.',
  'Hasilnya diproyeksikan ke 6 eigenface: c = Uₖᵀ a. Kini wajah tersebut cukup diwakili oleh 6 angka.',
  'Setiap foto di dataset juga memiliki koordinat c. Grafik ini hanya menampilkan c₁ dan c₂.',
  '',
]

export default function PipelineSim({ onStage }: { onStage?: (stage: number) => void }) {
  const [data, setData] = useState<SimData | null>(null)
  const [failed, setFailed] = useState(false)
  const [phase, setPhase] = useState(0)
  const [q, setQ] = useState(0)
  const [playing, setPlaying] = useState(
    () => typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [visible, setVisible] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    fetch(`${BASE}sim.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: SimData) => alive && setData(d))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!data || !playing || !visible) return
    const t = window.setTimeout(() => {
      if (phase === DURATIONS.length - 1) {
        setQ((n) => (n + 1) % data.queries.length)
        setPhase(0)
      } else setPhase(phase + 1)
    }, DURATIONS[phase])
    return () => window.clearTimeout(t)
  }, [data, playing, visible, phase])

  const stage = stageOf(phase)
  useEffect(() => onStage?.(stage), [stage, onStage])

  const eigenUrls = useMemo(
    () => (data ? data.eigenfaces.map((u) => pixelsToUrl(u, data.w, data.h, 8, true)) : []),
    [data],
  )

  const scatter = useMemo(() => {
    if (!data) return null
    const pts = [...data.train.map((t) => t.c), ...data.queries.map((x) => x.c)]
    const xs = pts.map((c) => c[0])
    const ys = pts.map((c) => c[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const L = 150
    const R = 650
    const T = 40
    const B = 330
    return (c: number[]) => ({
      x: L + ((c[0] - x0) / (x1 - x0 || 1)) * (R - L),
      y: B - ((c[1] - y0) / (y1 - y0 || 1)) * (B - T),
    })
  }, [data])

  if (failed) return null

  const query = data?.queries[q]
  const cells = query?.pixels ?? []
  const n = cells.length
  const h = data?.h ?? 15
  const aMax = data && query ? Math.max(...query.pixels.map((v, i) => Math.abs(v - data.mean[i]))) || 1 : 1
  const cMax = data ? Math.max(...data.queries.flatMap((x) => x.c.map(Math.abs))) || 1 : 1
  const nearest = data && query ? data.train[query.nearest] : null

  const caption =
    phase === 7 && query && nearest
      ? `Jarak terkecil ke foto ${nearest.file.replace('.jpg', '')} (d = ${fmt(query.d[query.nearest], 3)}) sehingga hasilnya ${nearest.label}. Jarak dihitung dalam 6 dimensi, bukan hanya 2.`
      : CAPTIONS[phase]

  // Posisi sel: grid 12×15 di tengah, atau satu baris panjang setelah di-flatten.
  const CELL = 10
  const GX = (VB_W - (n / h) * CELL) / 2
  const GY = 95
  const SW = (VB_W - 80) / Math.max(n, 1)
  const SX = 40
  const SY = 200
  const cellStyle = (i: number) => {
    const col = Math.floor(i / h)
    const row = i % h
    const flat = phase >= 3
    const x = flat ? SX + i * SW : GX + col * CELL
    const y = flat ? SY : GY + row * CELL
    const w = flat ? SW : CELL
    const ht = flat ? 30 : CELL
    return {
      transform: `translate(${x}px, ${y}px) scale(${w}, ${ht})`,
      transitionDelay: phase === 3 ? `${i * 5}ms` : phase === 4 ? `${i * 3}ms` : '0ms',
    }
  }

  return (
    <div className="sim card" ref={box}>
      <div className="window-bar" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="sim-head">
        <div className="sim-tabs" role="tablist" aria-label="Tahap simulasi">
          {['Persiapan', 'Peringkasan', 'Pencocokan'].map((t, i) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={stage === i}
              className={stage === i ? 'active' : ''}
              onClick={() => setPhase(STAGE_START[i])}
            >
              <span>0{i + 1}</span> {t}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="sim-play"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Jeda simulasi' : 'Putar simulasi'}
        >
          {playing ? (
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <rect x="3" y="2" width="3" height="10" rx="1" fill="currentColor" />
              <rect x="8" y="2" width="3" height="10" rx="1" fill="currentColor" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M4 2.5v9l7.5-4.5z" fill="currentColor" />
            </svg>
          )}
        </button>
      </div>

      <svg className="sim-stage" viewBox={`0 0 ${VB_W} ${VB_H}`} role="img" aria-label={caption}>
        {data && query && scatter && nearest && (
          <>
            {/* Fase 0–1: foto asli lalu grayscale */}
            <image
              href={BASE + query.file}
              x={(VB_W - 128) / 2}
              y={70}
              width={128}
              height={170}
              preserveAspectRatio="xMidYMid slice"
              className="sim-fade"
              style={{ opacity: phase <= 1 ? 1 : 0, filter: phase >= 1 ? 'grayscale(1)' : 'none' }}
            />

            {/* Fase 4: mean face sebagai vektor */}
            <g className="sim-fade" style={{ opacity: phase === 4 ? 1 : 0 }}>
              {data.mean.map((v, i) => (
                <rect key={i} x={SX + i * SW} y={130} width={SW + 0.3} height={30} fill={gray(v)} />
              ))}
              <text x={SX} y={120} className="sim-label">μ (mean face)</text>
            </g>

            {/* Fase 2–4: piksel bergerak dari grid ke vektor */}
            <g className="sim-fade" style={{ opacity: phase >= 2 && phase <= 4 ? 1 : 0 }}>
              {cells.map((v, i) => (
                <rect
                  key={i}
                  x={0}
                  y={0}
                  width={1.03}
                  height={1.03}
                  className="sim-cell"
                  fill={phase >= 4 ? diverging(v - data.mean[i], aMax) : gray(v)}
                  style={cellStyle(i)}
                />
              ))}
            </g>
            <g className="sim-fade" style={{ opacity: phase === 3 || phase === 4 ? 1 : 0 }}>
              <text x={SX} y={SY - 10} className="sim-label">
                {phase >= 4 ? 'a = x − μ' : 'x ∈ ℝ¹⁸⁰'}
              </text>
              <text x={SX} y={SY + 52} className="sim-sub">
                kolom 1
              </text>
              <text x={VB_W - SX} y={SY + 52} className="sim-sub" textAnchor="end">
                kolom 12
              </text>
            </g>

            {/* Fase 5: eigenface dan koefisien c */}
            <g className="sim-fade" style={{ opacity: phase === 5 ? 1 : 0 }}>
              {eigenUrls.map((url, j) => {
                const x = 70 + j * 115
                const c = query.c[j]
                const bh = (Math.abs(c) / cMax) * 70
                return (
                  <g key={j}>
                    <image href={url} x={x} y={40} width={72} height={90} className="sim-pixel" />
                    <text x={x + 36} y={150} className="sim-sub" textAnchor="middle">
                      u{sub(j + 1)}
                    </text>
                    <line x1={x - 8} x2={x + 80} y1={250} y2={250} className="sim-axis" />
                    <rect
                      x={x + 18}
                      width={36}
                      y={c >= 0 ? 250 - bh : 250}
                      height={Math.max(bh, 1)}
                      rx={4}
                      className={`sim-bar ${c >= 0 ? 'pos' : 'neg'}`}
                      style={{
                        transform: `scaleY(${phase === 5 ? 1 : 0})`,
                        transitionDelay: phase === 5 ? `${300 + j * 120}ms` : '0ms',
                      }}
                    />
                    <text x={x + 36} y={350} className="sim-value" textAnchor="middle">
                      c{sub(j + 1)} = {fmt(c)}
                    </text>
                  </g>
                )
              })}
            </g>

            {/* Fase 6–7: ruang eigenface (c1, c2) */}
            <g className="sim-fade" style={{ opacity: phase >= 6 ? 1 : 0 }}>
              <line x1={130} x2={670} y1={355} y2={355} className="sim-axis" />
              <line x1={130} x2={130} y1={25} y2={355} className="sim-axis" />
              <text x={670} y={372} className="sim-sub" textAnchor="end">c₁</text>
              <text x={118} y={30} className="sim-sub" textAnchor="end">c₂</text>
              {data.train.map((t, i) => {
                const p = scatter(t.c)
                const p0 = scatter(query.c)
                const isNear = i === query.nearest
                return (
                  <line
                    key={`l${i}`}
                    x1={p0.x}
                    y1={p0.y}
                    x2={p.x}
                    y2={p.y}
                    className={`sim-link ${isNear ? 'near' : ''}`}
                    style={{ opacity: phase === 7 ? (isNear ? 1 : 0.35) : 0 }}
                  />
                )
              })}
              {data.train.map((t, i) => {
                const p = scatter(t.c)
                const isNear = i === query.nearest && phase === 7
                return (
                  <g key={t.file} className="sim-fade" style={{ opacity: phase === 7 && !isNear ? 0.45 : 1 }}>
                    <image
                      href={BASE + t.file}
                      x={p.x - 13}
                      y={p.y - 17}
                      width={26}
                      height={34}
                      preserveAspectRatio="xMidYMid slice"
                    />
                    <rect
                      x={p.x - 13}
                      y={p.y - 17}
                      width={26}
                      height={34}
                      rx={3}
                      className={`sim-frame ${isNear ? 'near' : ''}`}
                    />
                  </g>
                )
              })}
              {(() => {
                const p = scatter(query.c)
                return (
                  <g>
                    <image
                      href={BASE + query.file}
                      x={p.x - 18}
                      y={p.y - 24}
                      width={36}
                      height={48}
                      preserveAspectRatio="xMidYMid slice"
                      style={{ filter: 'grayscale(1)' }}
                    />
                    <rect x={p.x - 18} y={p.y - 24} width={36} height={48} rx={4} className="sim-frame query" />
                    <text x={p.x} y={p.y - 32} className="sim-label" textAnchor="middle">
                      Anda
                    </text>
                  </g>
                )
              })()}
            </g>
          </>
        )}
      </svg>

      <div className="sim-foot">
        <div className="sim-progress" aria-hidden="true">
          {DURATIONS.map((_, i) => (
            <span key={i} className={i < phase ? 'done' : i === phase ? 'now' : ''} />
          ))}
        </div>
        <p className="sim-caption" aria-live="polite">
          {data ? caption : 'Memuat simulasi…'}
        </p>
      </div>
    </div>
  )
}

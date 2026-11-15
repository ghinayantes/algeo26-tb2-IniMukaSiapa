import { useEffect, useMemo, useState } from 'react'
import { errorMessage, getEigenfaces } from '../api/client'
import type { EigenfacesResponse } from '../api/types'
import { Banner, Reveal } from '../components/ui'
import { useModelStatus } from '../hooks/useModelStatus'

const pct = (x: number, d = 1) => `${(x * 100).toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })}%`
const num = (x: number, d = 2) => x.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })

function cumulativeEnergy(sigma: number[]): number[] {
  const sq = sigma.map((s) => s * s)
  const total = sq.reduce((a, b) => a + b, 0) || 1
  let run = 0
  return sq.map((v) => (run += v) / total)
}

export default function Eigenfaces() {
  const { status } = useModelStatus()
  const [data, setData] = useState<EigenfacesResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)

  const version = status?.version
  useEffect(() => {
    let alive = true
    getEigenfaces()
      .then((d) => {
        if (!alive) return
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [version, retry])

  const eta = useMemo(() => (data ? cumulativeEnergy(data.singular_values) : []), [data])
  const r = data?.singular_values.length ?? 0
  const k = data?.k ?? 0

  return (
    <>
      <section className="page-head">
        <div className="container">
          <Reveal>
            <p className="eyebrow">Eigenfaces</p>
            <h1 className="headline">Apa yang <em>dipelajari model?</em></h1>
            <p className="lede">
              Model tidak menyimpan foto mentah. Setiap foto disimpan sebagai mean face ditambah kombinasi linear dari
              beberapa eigenface. Di halaman ini kamu bisa lihat mean face, eigenface teratas, dan berapa komponen yang
              dipakai model.
            </p>
          </Reveal>
        </div>
      </section>

      {error && (
        <div className="container" style={{ marginBottom: 32 }}>
          <Banner tone="error">
            <strong>Eigenface belum bisa dimuat.</strong> {error}{' '}
            <button type="button" className="btn btn-quiet" style={{ minHeight: 32, marginLeft: 8 }} onClick={() => setRetry((n) => n + 1)}>
              Coba lagi
            </button>
          </Banner>
        </div>
      )}

      <section className="section dark">
        <div className="container mean-layout">
          <Reveal>
            {data ? (
              <img className="face mean-face" src={data.mean_face} alt="Mean face, rata-rata semua wajah training" />
            ) : (
              <div className="face mean-face skeleton-dark" aria-busy="true" />
            )}
          </Reveal>
          <Reveal delay={120}>
            <p className="eyebrow">Mean face</p>
            <h2 className="headline">Rata-rata <em>semua wajah</em></h2>
            <p className="lede">
              Gambar ini hasil rata-rata tiap piksel dari {status?.n_images ?? 'seluruh'} foto training, jadi wajar kalau
              hasilnya buram. Sebelum diproses lebih lanjut, setiap foto dikurangi mean face ini supaya yang tersisa hanya
              perbedaannya dari wajah rata-rata.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <Reveal>
            <p className="eyebrow">Eigenface teratas</p>
            <h2 className="headline">Arah variasi <em>terbesar</em></h2>
            <p className="lede" style={{ maxWidth: 720 }}>
              Eigenface diurutkan dari nilai singular (σ) terbesar. Persentase di bawah tiap gambar adalah porsi variansi
              yang ditangkap eigenface tersebut. Eigenface awal biasanya menangkap perbedaan pencahayaan dan bentuk kepala,
              sedangkan yang belakangan menangkap detail kecil seperti alis atau bentuk mulut.
            </p>
          </Reveal>

          <div className="eigen-grid" style={{ marginTop: 48 }}>
            {data
              ? data.eigenfaces.map((e, i) => (
                  <Reveal key={e.index} delay={Math.min(i, 8) * 40}>
                    <figure className="eigen-card">
                      <img className="face" src={e.image} alt={`Eigenface ke-${e.index}`} loading="lazy" />
                      <figcaption>
                        <span className="eigen-index">#{e.index}</span>
                        <span className="eigen-meta">
                          σ = {num(e.sigma)} · {pct((e.sigma * e.sigma) / data.singular_values.reduce((a, s) => a + s * s, 0))}
                        </span>
                      </figcaption>
                    </figure>
                  </Reveal>
                ))
              : !error &&
                Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '4 / 5.6' }} />)}
          </div>
        </div>
      </section>

      {data && r > 0 && (
        <section className="section section-alt">
          <div className="container">
            <Reveal>
              <p className="eyebrow">Memilih k</p>
              <h2 className="headline">Berapa komponen yang <em>dipakai?</em></h2>
              <p className="lede" style={{ maxWidth: 720 }}>
                Model memakai {k} dari {r} komponen yang tersedia. Grafik di bawah menunjukkan proporsi variansi η(k) yang
                dipertahankan untuk tiap nilai k. Perlu diingat, η(k) bukan akurasi pengenalan.
              </p>
            </Reveal>
            <Reveal delay={120}>
              <div className="card chart-card">
                <div className="stats light-stats chart-stats">
                  <div className="stat">
                    <div className="stat-value">{k}</div>
                    <div className="stat-label">k yang dipakai</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">{pct(eta[k - 1] ?? 0)}</div>
                    <div className="stat-label">Variansi dipertahankan</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">{r}</div>
                    <div className="stat-label">Komponen tersedia (r)</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">{pct(k / r)}</div>
                    <div className="stat-label">k dibanding r</div>
                  </div>
                </div>
                <EnergyChart eta={eta} k={k} />
                <EnergyTable eta={eta} k={k} />
              </div>
            </Reveal>
          </div>
        </section>
      )}
    </>
  )
}

const W = 720
const H = 300
const M = { top: 20, right: 24, bottom: 40, left: 64 }
const PW = W - M.left - M.right
const PH = H - M.top - M.bottom

function EnergyChart({ eta, k }: { eta: number[]; k: number }) {
  const r = eta.length
  const [hover, setHover] = useState<number | null>(null)
  const x = (i: number) => M.left + (r === 1 ? 0 : ((i - 1) / (r - 1)) * PW)
  const y = (v: number) => M.top + (1 - v) * PH

  const path = useMemo(() => {
    const step = Math.max(1, Math.floor(r / 360))
    const pts: string[] = []
    for (let i = 1; i <= r; i += step) pts.push(`${x(i).toFixed(1)},${y(eta[i - 1]).toFixed(1)}`)
    pts.push(`${x(r).toFixed(1)},${y(eta[r - 1]).toFixed(1)}`)
    return `M${pts.join('L')}`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eta, r])

  const xTicks = useMemo(() => {
    const raw = [1, Math.round(r * 0.25), Math.round(r * 0.5), Math.round(r * 0.75), r]
    return [...new Set(raw)].filter((t) => t >= 1)
  }, [r])

  const pick = (clientX: number, rect: DOMRect) => {
    const px = ((clientX - rect.left) / rect.width) * W
    const i = Math.round(((px - M.left) / PW) * (r - 1)) + 1
    setHover(Math.min(r, Math.max(1, i)))
  }

  const h = hover ?? null
  const kk = Math.min(Math.max(k, 1), r)
  const tipLeft = h ? (x(h) / W) * 100 : 0

  return (
    <div className="chart-wrap">
      <p className="chart-title">Proporsi variansi η(k) untuk tiap nilai k</p>
      <div className="chart-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Grafik proporsi variansi. Dengan k = ${kk}, variansi yang dipertahankan ${pct(eta[kk - 1])}.`}
          tabIndex={0}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(kk)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            const cur = hover ?? kk
            const jump = e.shiftKey ? 10 : 1
            if (e.key === 'ArrowRight') setHover(Math.min(r, cur + jump))
            else if (e.key === 'ArrowLeft') setHover(Math.max(1, cur - jump))
            else return
            e.preventDefault()
          }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} className="chart-grid" />
              <text x={M.left - 10} y={y(v)} className="chart-axis" textAnchor="end" dominantBaseline="middle">
                {v * 100}%
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t} x={x(t)} y={H - M.bottom + 22} className="chart-axis" textAnchor="middle">
              {t}
            </text>
          ))}
          <line x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} className="chart-baseline" />

          <path d={path} className="chart-line" />

          <line x1={x(kk)} x2={x(kk)} y1={y(0)} y2={y(eta[kk - 1])} className="chart-k-line" />
          <circle cx={x(kk)} cy={y(eta[kk - 1])} r={5} className="chart-k-dot" />
          <text
            x={x(kk) + (x(kk) > W * 0.7 ? -10 : 10)}
            y={y(eta[kk - 1]) + 22}
            textAnchor={x(kk) > W * 0.7 ? 'end' : 'start'}
            className="chart-k-label"
          >
            k = {kk} · {pct(eta[kk - 1])}
          </text>

          {h && (
            <g pointerEvents="none">
              <line x1={x(h)} x2={x(h)} y1={M.top} y2={y(0)} className="chart-crosshair" />
              <circle cx={x(h)} cy={y(eta[h - 1])} r={4} className="chart-hover-dot" />
            </g>
          )}
        </svg>
        {h && (
          <div
            className="chart-tip"
            style={{ left: `${tipLeft}%`, transform: `translateX(${tipLeft > 70 ? 'calc(-100% - 12px)' : '12px'})` }}
            aria-live="polite"
          >
            <strong>{pct(eta[h - 1], 2)}</strong>
            <span>variansi pada k = {h}</span>
          </div>
        )}
      </div>
      <p className="chart-note">Arahkan kursor ke grafik, atau klik grafiknya lalu pakai tombol panah kiri/kanan.</p>
    </div>
  )
}

function EnergyTable({ eta, k }: { eta: number[]; k: number }) {
  const r = eta.length
  const rows = [...new Set([1, 5, 10, 20, 50, 100, 200, k, r].filter((v) => v >= 1 && v <= r))].sort((a, b) => a - b)
  return (
    <details className="chart-table">
      <summary>Lihat sebagai tabel</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">k</th>
            <th scope="col">Variansi η(k)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v} className={v === k ? 'is-k' : undefined}>
              <td>
                {v}
                {v === k ? ' (dipakai)' : ''}
              </td>
              <td>{pct(eta[v - 1], 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

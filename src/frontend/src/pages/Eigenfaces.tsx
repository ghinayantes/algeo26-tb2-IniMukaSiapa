import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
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
            <h1 className="headline">Apa yang <em>dipelajari aplikasi?</em></h1>
            <p className="lede">
              Aplikasi tidak menghafal foto satu per satu. Aplikasi mempelajari wajah rata-rata, kemudian pola yang
              paling membedakan satu wajah dari wajah lain. Pola tersebut disebut eigenface.
            </p>
          </Reveal>
        </div>
      </section>

      {error && (
        <div className="container" style={{ marginBottom: 32 }}>
          <Banner tone="error">
            <strong>Eigenface belum dapat dimuat.</strong> {error}{' '}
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
              <img className="face mean-face" src={data.mean_face} alt="Wajah rata-rata dari semua foto" />
            ) : (
              <div className="face mean-face skeleton-dark" aria-busy="true" />
            )}
          </Reveal>
          <Reveal delay={120}>
            <h2 className="headline">Wajah <em>rata-rata</em></h2>
            <p className="lede">
              Gambar ini merupakan gabungan {status?.n_images ?? 'semua'} foto sehingga tampak buram. Setiap foto
              dibandingkan dengan wajah ini agar aplikasi hanya memperhatikan bagian yang berbeda.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <Reveal>
            <h2 className="headline">Pola yang paling <em>membedakan</em></h2>
            <p className="lede" style={{ maxWidth: 720 }}>
              Pola diurutkan dari yang paling berpengaruh. Pola awal umumnya menangkap pencahayaan dan bentuk kepala,
              sedangkan pola berikutnya menangkap detail seperti alis dan mulut.
            </p>
          </Reveal>

          <div className="eigen-grid" style={{ marginTop: 48 }}>
            {data
              ? data.eigenfaces.map((e, i) => (
                  <figure key={e.index} className="eigen-card" style={{ '--i': Math.min(i, 15) } as CSSProperties}>
                    <img className="face" src={e.image} alt={`Eigenface ke-${e.index}`} loading="lazy" />
                    <figcaption>
                      <span className="eigen-index">#{e.index}</span>
                      <span className="eigen-meta" title={`σ = ${num(e.sigma)}`}>
                        {pct((e.sigma * e.sigma) / data.singular_values.reduce((a, s) => a + s * s, 0))} pengaruh
                      </span>
                    </figcaption>
                  </figure>
                ))
              : !error &&
                Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="eigen-card is-loading">
                    <div className="skeleton face" />
                  </div>
                ))}
          </div>
        </div>
      </section>

      {data && r > 0 && (
        <section className="section section-alt">
          <div className="container">
            <Reveal>
              <h2 className="headline">Berapa pola yang <em>dipakai?</em></h2>
              <p className="lede" style={{ maxWidth: 720 }}>
                Aplikasi memakai <strong>{k} pola</strong> (k = {k}) dari {r} pola yang tersedia. Jumlah ini cukup
                untuk menyimpan {pct(eta[k - 1] ?? 0, 0)} variasi wajah.
                {status?.build_time_s != null &&
                  ` Seluruh proses pembelajaran memerlukan waktu ${num(status.build_time_s, 1)} detik.`}
              </p>
            </Reveal>
            <Reveal delay={120}>
              <div className="card chart-card">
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
      <p className="chart-title">Persentase variasi wajah yang tersimpan menurut jumlah pola</p>
      <div className="chart-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Grafik variasi wajah yang tersimpan. Dengan ${kk} pola, tersimpan ${pct(eta[kk - 1])}.`}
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
            {kk} pola, {pct(eta[kk - 1], 0)}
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
            <span>tersimpan dengan {h} pola</span>
          </div>
        )}
      </div>
      <p className="chart-note">Arahkan kursor ke grafik, atau klik grafik lalu gunakan tombol panah kiri dan kanan.</p>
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
            <th scope="col">Jumlah pola (k)</th>
            <th scope="col">Variasi tersimpan</th>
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

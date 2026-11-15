import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage, recognize, validateImageFile } from '../api/client'
import type { RecognizeResult } from '../api/types'
import FloatingFaces from '../components/FloatingFaces'
import PipelineSim from '../components/PipelineSim'
import { Banner, Dropzone, Reveal } from '../components/ui'
import { useObjectUrl } from '../hooks/useObjectUrl'
import { useModelStatus } from '../hooks/useModelStatus'

const fmt = (n: number, d = 4) => n.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })

export default function Recognize() {
  const { status } = useModelStatus()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<RecognizeResult | null>(null)
  const [simStage, setSimStage] = useState(0)
  const preview = useObjectUrl(file)
  const resultRef = useRef<HTMLElement>(null)

  const ready = status?.state === 'ready' || status?.state === 'training'
  const blockedReason = !status
    ? 'Sedang mengecek kesiapan model…'
    : status.state === 'empty'
      ? 'Model masih dibangun untuk pertama kalinya. Tunggu sebentar.'
      : status.state === 'error'
        ? `Model gagal dibangun${status.message ? `: ${status.message}` : '. Cek log backend.'}`
        : null

  const pick = (files: File[]) => {
    const f = files[0]
    const bad = validateImageFile(f)
    if (bad) {
      setError(bad)
      return
    }
    setError(null)
    setResult(null)
    setFile(f)
  }

  const run = async () => {
    if (!file) return
    setLoading(true)
    setError(null)
    try {
      setResult(await recognize(file))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [result])

  const reset = () => {
    setFile(null)
    setResult(null)
    setError(null)
  }

  return (
    <>
      <div className="hero-stage">
        <FloatingFaces />
        <section className="hero">
          <div className="container">
            <Reveal>
              <p className="eyebrow">Pengenalan wajah · Eigenfaces</p>
              <h1 className="display">Ini muka <em>siapa?</em></h1>
              <p className="lede">
                Unggah satu foto wajah, lalu sistem mencari orang yang paling mirip di dataset. Prosesnya cuma butuh
                beberapa milidetik.
              </p>
            </Reveal>
          </div>
        </section>

        <section className="section-tight" style={{ paddingTop: 16 }}>
          <div className="container recognize-shell stack">
            <Reveal delay={120}>
              {!file ? (
                <Dropzone
                  title="Taruh foto wajah di sini"
                  hint="PNG atau JPEG, maksimal 5 MB. Foto ini hanya dipakai untuk mencari, tidak ikut disimpan."
                  onFiles={pick}
                />
              ) : (
                <div className="card preview-card">
                  {preview && <img className="face" src={preview} alt="Pratinjau gambar kueri" />}
                  <div className="preview-meta">
                    <p className="eyebrow" style={{ marginBottom: 4 }}>
                      Gambar kueri
                    </p>
                    <h3>{file.name}</h3>
                    <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
                      {(file.size / 1024).toFixed(0)} KB · {file.type.replace('image/', '').toUpperCase()}
                    </p>
                    <div className="preview-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-lg btn-arrow"
                        onClick={run}
                        disabled={loading || !ready}
                      >
                        {loading && <span className="spinner" />}
                        {loading ? 'Mencari…' : 'Kenali'}
                      </button>
                      <button type="button" className="btn btn-quiet btn-lg" onClick={reset} disabled={loading}>
                        Ganti foto
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </Reveal>

            {blockedReason && file && <Banner tone="warn">{blockedReason}</Banner>}
            {status?.state === 'training' && (
              <Banner tone="info">
                Model sedang diperbarui ({status.phase ?? 'sedang berjalan'}). Sementara itu, pencarian masih memakai
                model v{status.version}.
              </Banner>
            )}
            {error && (
              <Banner tone="error" onClose={() => setError(null)}>
                {error}
              </Banner>
            )}
          </div>
        </section>

      </div>

      {result && (
        <section ref={resultRef} className="dark result" aria-live="polite">
          <div className="container center">
            <Reveal>
              {result.status === 'recognized' ? (
                <>
                  <p className="eyebrow">Paling mirip dengan</p>
                  <p className="result-label"><em>{result.label}</em></p>
                  <div className="tag-row">
                    <span className="tag">Dikenali</span>
                    <span className="tag tag-teal">Model v{result.model_version}</span>
                    <span className="tag tag-ghost">k = {result.k}</span>
                  </div>
                </>
              ) : (
                <>
                  <p className="eyebrow">Hasil</p>
                  <p className="result-label"><em>Tidak dikenal</em></p>
                  <div className="tag-row">
                    <span className="tag tag-grey">Di luar ambang</span>
                  </div>
                  <p className="lede">
                    Wajah terdekat pun masih terlalu jauh (ambangnya {result.threshold !== null && fmt(result.threshold)}),
                    jadi kemungkinan orang ini belum ada di dataset.
                  </p>
                </>
              )}
            </Reveal>

            <Reveal delay={150}>
              <div className="result-compare">
                <figure>
                  {preview && <img className="face" src={preview} alt="Foto yang kamu unggah" />}
                  <figcaption>Foto kamu</figcaption>
                </figure>
                <div className="result-link" aria-hidden="true">
                  <span className="result-link-line" />
                  paling dekat
                </div>
                <figure>
                  {result.matched_image ? (
                    <img className="face" src={result.matched_image} alt={`Citra pembanding ${result.label ?? ''}`} />
                  ) : (
                    <div className="face" />
                  )}
                  <figcaption>Foto terdekat di dataset{result.label ? ` · ${result.label}` : ''}</figcaption>
                </figure>
              </div>
            </Reveal>

            <Reveal delay={250}>
              <div className="stats">
                <div className="stat">
                  <div className="stat-value">{fmt(result.distance)}</div>
                  <div className="stat-label">Jarak Euclidean</div>
                </div>
                <div className="stat">
                  <div className="stat-value">{result.k}</div>
                  <div className="stat-label">Komponen k</div>
                </div>
                <div className="stat">
                  <div className="stat-value">{fmt(result.elapsed_ms, 1)} ms</div>
                  <div className="stat-label">Waktu pencarian</div>
                </div>
                <div className="stat">
                  <div className="stat-value">v{result.model_version}</div>
                  <div className="stat-label">Versi model</div>
                </div>
              </div>
              <div style={{ marginTop: 40, display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={reset}>
                  Coba foto lain
                </button>
                {result.label && (
                  <Link className="btn btn-ghost" to={`/galeri?subjek=${encodeURIComponent(result.label)}`}>
                    Lihat semua foto {result.label}
                  </Link>
                )}
              </div>
            </Reveal>
          </div>
        </section>
      )}

      <section className="section dark">
        <div className="container">
          <Reveal className="center">
            <p className="eyebrow">Cara kerja</p>
            <h2 className="headline">Gimana fotonya <em>dikenali?</em></h2>
          </Reveal>
          <Reveal delay={120}>
            <PipelineSim onStage={setSimStage} />
          </Reveal>
          <div className="steps">
            {[
              {
                n: '01',
                t: 'Praproses',
                d: 'Foto diubah ke grayscale dan di-resize ke 64×80 piksel. Matriks pikselnya lalu di-flatten per kolom jadi vektor dengan 5120 elemen.',
                f: 'x ∈ ℝ⁵¹²⁰',
              },
              {
                n: '02',
                t: 'Proyeksi',
                d: 'Vektor tadi dikurangi mean face, lalu diproyeksikan ke k eigenface teratas sehingga tersisa k koefisien. Eigenface-nya kami hitung lewat SVD yang kami implementasikan sendiri.',
                f: 'c = Uₖᵀ (x − μ)',
              },
              {
                n: '03',
                t: 'Pencocokan',
                d: 'Koefisien tersebut dihitung jarak Euclidean-nya ke koefisien setiap foto training. Label dari foto dengan jarak terkecil dipakai sebagai hasil prediksi.',
                f: 'argminᵢ ‖c − zᵢ‖',
              },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 120}>
                <div className={`step card ${simStage === i ? 'step-active' : ''}`}>
                  <div className="step-num">{s.n}</div>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                  <span className="formula">{s.f}</span>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="center" delay={360}>
            <p style={{ marginTop: 40 }}>
              <Link to="/teori" className="link-arrow">
                Penjelasan lengkap
              </Link>
            </p>
          </Reveal>
        </div>
      </section>

      <section className="section section-alt">
        <div className="container center">
          <Reveal>
            <h2 className="headline">Datanya dari <em>mana?</em></h2>
            <p className="lede">Foto training diambil dari Georgia Tech Face Database, ditambah foto yang diunggah lewat halaman Tambah Data.</p>
          </Reveal>
          <Reveal delay={120}>
            <div className="stats light-stats">
              <div className="stat">
                <div className="stat-value">{status?.n_images ?? '–'}</div>
                <div className="stat-label">Foto training</div>
              </div>
              <div className="stat">
                <div className="stat-value">{status?.n_subjects ?? '–'}</div>
                <div className="stat-label">Subjek</div>
              </div>
              <div className="stat">
                <div className="stat-value">{status?.k ?? '–'}</div>
                <div className="stat-label">
                  Komponen k{status?.n_components ? ` dari ${status.n_components}` : ''}
                </div>
              </div>
              <div className="stat">
                <div className="stat-value">
                  {status?.build_time_s != null ? `${fmt(status.build_time_s, 1)} s` : '–'}
                </div>
                <div className="stat-label">Waktu membangun model</div>
              </div>
            </div>
          </Reveal>
          <Reveal delay={200}>
            <div style={{ marginTop: 36, display: 'flex', gap: 24, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link to="/galeri" className="link-arrow">
                Lihat semua wajah
              </Link>
              <Link to="/tambah" className="link-arrow">
                Tambah wajah baru
              </Link>
              <Link to="/eigenfaces" className="link-arrow">
                Lihat eigenface-nya
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  )
}

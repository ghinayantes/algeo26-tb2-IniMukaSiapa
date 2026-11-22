import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage, recognize, RECOMMENDED_THRESHOLD, validateImageFile } from '../api/client'
import type { RecognizeResult } from '../api/types'
import FaceCropper from '../components/FaceCropper'
import FloatingFaces from '../components/FloatingFaces'
import NightSky from '../components/NightSky'
import PipelineSim from '../components/PipelineSim'
import SubjectDirectory from '../components/SubjectDirectory'
import WebcamCapture from '../components/WebcamCapture'
import { Banner, Dropzone, Reveal } from '../components/ui'
import { useObjectUrl } from '../hooks/useObjectUrl'
import { smoothScrollTo } from '../hooks/smoothScroll'
import { useModelStatus } from '../hooks/useModelStatus'
import { useSubjects } from '../hooks/useSubjects'

const fmt = (n: number, d = 4) => n.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })

const MAX_HISTORY = 8

const navOffset = () =>
  (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 64) + 16

// getUserMedia hanya ada di localhost atau HTTPS
const cameraSupported = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

interface CropJob {
  id: number
  file: File
  autoRun: boolean
}

interface HistoryEntry {
  id: number
  file: File
  thumb: string
  result: RecognizeResult
  at: Date
}

function imageFromClipboard(e: ClipboardEvent): File | null {
  for (const item of Array.from(e.clipboardData?.items ?? [])) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue
    const f = item.getAsFile()
    if (!f) continue
    const ext = f.type === 'image/jpeg' ? 'jpg' : f.type.replace('image/', '')
    return new File([f], `tempel-${Date.now()}.${ext}`, { type: f.type })
  }
  return null
}

export default function Recognize() {
  const { status } = useModelStatus()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<RecognizeResult | null>(null)
  const [simStage, setSimStage] = useState(0)
  const [camera, setCamera] = useState(false)
  const [cropping, setCropping] = useState<CropJob | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [thresholdInput, setThresholdInput] = useState<string>('')
  const thumbs = useRef(new Set<string>())
  const preview = useObjectUrl(file)
  const resultRef = useRef<HTMLElement>(null)

  const ready = status?.state === 'ready' || status?.state === 'training'
  const blockedReason = !status
    ? 'Sedang memeriksa kesiapan aplikasi…'
    : status.state === 'empty'
      ? 'Aplikasi sedang menyiapkan data untuk pertama kalinya. Mohon tunggu sebentar.'
      : status.state === 'error'
        ? `Data gagal disiapkan${status.message ? `: ${status.message}` : '. Periksa log server.'}`
        : null

  const pick = useCallback((files: File[], autoRun = false) => {
    const f = files[0]
    const bad = validateImageFile(f)
    if (bad) {
      setError(bad)
      return
    }
    setError(null)
    setCamera(false)
    setCropping({ id: Date.now(), file: f, autoRun })
  }, [])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (loading) return
      const f = imageFromClipboard(e)
      if (!f) return
      e.preventDefault()
      pick([f])
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [loading, pick])

  useEffect(() => {
    const set = thumbs.current
    return () => set.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  const remember = (f: File, r: RecognizeResult) => {
    const thumb = URL.createObjectURL(f)
    thumbs.current.add(thumb)
    setHistory((h) => {
      const next = [{ id: Date.now(), file: f, thumb, result: r, at: new Date() }, ...h]
      for (const old of next.slice(MAX_HISTORY)) {
        URL.revokeObjectURL(old.thumb)
        thumbs.current.delete(old.thumb)
      }
      return next.slice(0, MAX_HISTORY)
    })
  }

  const clearHistory = () => {
    history.forEach((h) => {
      URL.revokeObjectURL(h.thumb)
      thumbs.current.delete(h.thumb)
    })
    setHistory([])
  }

  const restore = (h: HistoryEntry) => {
    setCamera(false)
    setCropping(null)
    setError(null)
    setFile(h.file)
    setResult(h.result)
  }

  const run = async (f: File | null = file) => {
    if (!f || thresholdState.isInvalid) return
    setLoading(true)
    setError(null)
    try {
      const r = await recognize(f, thresholdState.value)
      setResult(r)
      remember(f, r)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  const thresholdState = (() => {
    const raw = thresholdInput.trim()
    if (raw === '') {
      return {
        value: null as number | null,
        isNotNumber: false,
        isNegative: false,
        isInvalid: false,
      }
    }
    const num = Number(raw)
    const isNotNumber = !Number.isFinite(num)
    const isNegative = !isNotNumber && num < 0
    return {
      value: isNotNumber || isNegative ? null : num,
      isNotNumber,
      isNegative,
      isInvalid: isNotNumber || isNegative,
    }
  })()
  const recommendedText = RECOMMENDED_THRESHOLD.toFixed(1)
  const usingRecommended = thresholdState.value === RECOMMENDED_THRESHOLD

  const seenRef = useRef<HTMLElement>(null)
  const outputRef = useRef<HTMLDivElement>(null)
  const showSeen = () => seenRef.current && smoothScrollTo(seenRef.current, { offset: navOffset() })

  // tunggu satu frame agar kartu hasil sudah ter-render
  useEffect(() => {
    if (!result) return
    const id = requestAnimationFrame(() => {
      // di layar sempit kedua panel bertumpuk, jadi langsung ke panel hasil
      const el = window.matchMedia('(max-width: 820px)').matches ? outputRef.current : resultRef.current
      if (el) smoothScrollTo(el, { offset: navOffset() })
    })
    return () => cancelAnimationFrame(id)
  }, [result])

  const onCapture = useCallback((f: File) => pick([f], false), [pick])

  const confirmCrop = (f: File) => {
    const autoRun = cropping?.autoRun
    setCropping(null)
    setResult(null)
    setFile(f)
    if (autoRun && ready) void run(f)
  }

  const reset = () => {
    setFile(null)
    setResult(null)
    setError(null)
  }

  return (
    <>
      <div className="hero-stage">
        <NightSky />
        <FloatingFaces />
        <section className="hero">
          <div className="container">
            <Reveal>
              <h1 className="display">Ini muka <em>siapa?</em></h1>
              <p className="lede">Unggah satu foto wajah. Kami akan mencarikan orang yang paling mirip.</p>
            </Reveal>
          </div>
        </section>

        <section className="section-tight studio-wrap">
          <div className="container">
            <Reveal delay={120}>
              <section ref={resultRef} className="card studio" aria-label="Pengenalan wajah">
                <div className="studio-panel">
                  <h2 className="studio-title">Foto Anda</h2>
                  {camera ? (
                    <WebcamCapture onCapture={onCapture} onClose={() => setCamera(false)} />
                  ) : cropping ? (
                    <FaceCropper
                      key={cropping.id}
                      file={cropping.file}
                      onConfirm={confirmCrop}
                      onCancel={() => setCropping(null)}
                    />
                  ) : !file ? (
                    <>
                      <Dropzone
                        title="Letakkan foto wajah di sini"
                        hint="Format PNG atau JPEG, maksimal 5 MB. Anda juga dapat menempelkan gambar dengan Ctrl+V. Foto Anda tidak disimpan."
                        onFiles={pick}
                      />
                      {cameraSupported() && (
                        <div className="camera-launch">
                          <span className="muted">atau</span>
                          <button type="button" className="btn btn-ghost" onClick={() => setCamera(true)}>
                            Ambil foto dari kamera
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="studio-preview">
                      {preview && <img className="face" src={preview} alt="Foto yang akan dikenali" />}
                      <style>{`
                        .th-wrap {
                          display: flex;
                          flex-direction: column;
                          gap: 8px;
                          width: 100%;
                          max-width: 320px;
                        }
                        .th-top {
                          display: flex;
                          align-items: center;
                          justify-content: space-between;
                          gap: 8px;
                          font-size: 0.875rem;
                        }
                        .th-label {
                          color: rgba(255, 255, 255, 0.82);
                          font-weight: 500;
                        }
                        .th-quick {
                          background: transparent;
                          border: 1px solid rgba(255, 255, 255, 0.14);
                          color: rgba(255, 255, 255, 0.72);
                          border-radius: 999px;
                          padding: 2px 10px;
                          font-size: 0.75rem;
                          cursor: pointer;
                        }
                        .th-quick:hover:not(:disabled) {
                          border-color: rgba(255, 255, 255, 0.32);
                          color: #fff;
                        }
                        .th-box {
                          display: flex;
                          align-items: center;
                          gap: 10px;
                          background: rgba(255, 255, 255, 0.035);
                          border: 1px solid rgba(255, 255, 255, 0.14);
                          border-radius: 999px;
                          padding: 10px 16px;
                          transition: border-color 0.15s ease, background 0.15s ease;
                        }
                        .th-box.is-invalid {
                          border-color: rgba(248, 113, 113, 0.65);
                          background: rgba(248, 113, 113, 0.05);
                        }

                        .th-box.is-invalid:focus-within {
                          border-color: rgba(248, 113, 113, 0.9);
                          background: rgba(248, 113, 113, 0.07);
                        }

                        .th-error {
                          margin: 0;
                          display: flex;
                          align-items: center;
                          gap: 6px;
                          font-size: 0.78rem;
                          line-height: 1.4;
                          color: #fca5a5;
                        }
                        .th-box:focus-within {
                          border-color: rgba(255, 255, 255, 0.36);
                          background: rgba(255, 255, 255, 0.055);
                        }
                        .th-prefix {
                          color: rgba(255, 255, 255, 0.45);
                          font-size: 0.95rem;
                          user-select: none;
                        }
                        .th-input {
                          width: 100%;
                          background: transparent;
                          border: none;
                          outline: none;
                          color: #fff;
                          font-size: 0.95rem;
                        }
                        .th-input::placeholder {
                          color: rgba(255, 255, 255, 0.38);
                        }
                        .th-input::-webkit-outer-spin-button,
                        .th-input::-webkit-inner-spin-button {
                          -webkit-appearance: none;
                          margin: 0;
                        }
                        .th-input[type='number'] {
                          -moz-appearance: textfield;
                        }
                        .th-hint {
                          margin: 0;
                          font-size: 0.78rem;
                          color: rgba(255, 255, 255, 0.52);
                        }
                      `}</style>

                      <div className="th-wrap">
                        <div className="th-top">
                          <label htmlFor="threshold-input" className="th-label">
                            Threshold
                          </label>
                          <button
                            type="button"
                            className="th-quick"
                            onClick={() => setThresholdInput(usingRecommended ? '' : recommendedText)}
                            disabled={loading}
                          >
                            {usingRecommended ? 'Kosongkan' : `Pakai ${recommendedText}`}
                          </button>
                        </div>
                        <div className={`th-box ${thresholdState.isInvalid ? 'is-invalid' : ''}`}>
                          <span className="th-prefix" aria-hidden="true">τ</span>
                          <input
                            id="threshold-input"
                            type="text"
                            inputMode="decimal"
                            className="th-input"
                            aria-invalid={thresholdState.isInvalid}
                            placeholder={`Misal: ${recommendedText} (kosongkan untuk menonaktifkan)`}
                            value={thresholdInput}
                            onChange={(e) => setThresholdInput(e.target.value)}
                            disabled={loading}
                          />
                        </div>
                        {thresholdState.isInvalid ? (
                          <p className="th-error" role="alert"><span aria-hidden="true">!</span><span>{thresholdState.isNotNumber ? 'Threshold harus berupa angka yang valid.' : 'Threshold tidak boleh kurang dari 0.'}</span></p>) : (
                          <p className="th-hint">Jarak lebih besar dari threshold dianggap belum dikenal.</p>
                          )}
                      </div>
                      <div className="preview-actions">
                        {!result && (
                          <button
                            type="button"
                            className="btn btn-primary btn-lg btn-arrow"
                            onClick={() => run()}
                            disabled={loading || !ready || thresholdState.isInvalid}
                          >
                            {loading && <span className="spinner" />}
                            {loading ? 'Mencari…' : 'Kenali'}
                          </button>
                        )}
                        <button type="button" className="btn btn-quiet btn-lg" onClick={reset} disabled={loading}>
                          {result ? 'Coba foto lain' : 'Ganti foto'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div ref={outputRef} className="studio-panel studio-output" aria-live="polite">
                  <h2 className="studio-title">Hasil pengenalan</h2>
                  {result ? (
                    <div className="studio-result">
                      <div className="studio-match">
                        {result.matched_image ? (
                          <img className="face" src={result.matched_image} alt={`Foto ${result.label ?? ''} di dataset`} />
                        ) : (
                          <div className="face face-none">
                            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path
                                d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                              />
                              <path
                                d="M10 9.5a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2v.5"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                              />
                              <circle cx="12" cy="16" r="0.9" fill="currentColor" />
                            </svg>
                            <span>Tidak ada yang cocok</span>
                          </div>
                        )}
                        <div>
                          {result.status === 'recognized' ? (
                            <p className="result-answer">
                              <span className="result-kicker">Ini muka</span>
                              <span className="result-label">{result.label}</span>
                            </p>
                          ) : (
                            <>
                              <p className="result-answer">
                                <span className="result-kicker">Ini muka</span>
                                <span className="result-label result-label-unknown">belum dikenal</span>
                              </p>
                              <p className="result-note">Orang ini kemungkinan belum terdaftar di dataset.</p>
                            </>
                          )}
                          {/* jarak wajib ditampilkan menurut spesifikasi */}
                          <p className="result-note">
                            Jarak <strong>{fmt(result.distance, 2)}</strong>
                            <span className="result-hint">. Makin kecil jaraknya, makin mirip wajahnya.</span>
                          </p>
                          <p className="result-note">
                            Threshold <strong>{result.threshold != null ? fmt(result.threshold, 2) : 'tidak aktif'}</strong>
                          </p>
                          <p className="result-time">
                            Pencarian selesai dalam {Math.max(1, Math.round(result.elapsed_ms))} ms.
                          </p>
                          {result.label && (
                            <Link className="link-arrow studio-more" to={`/galeri?subjek=${encodeURIComponent(result.label)}`}>
                              Foto {result.label} lainnya
                            </Link>
                          )}
                        </div>
                      </div>
                      {result.processed_image && (
                        <button type="button" className="studio-cue" onClick={showSeen}>
                          <span>
                            <strong>Lihat uraian proses gambarnya</strong>
                            <span className="muted">Bagaimana sistem membaca foto Anda, langkah demi langkah.</span>
                          </span>
                          <span className="studio-cue-arrow" aria-hidden="true">↓</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className={`studio-empty ${loading ? 'is-loading' : ''}`}>
                      <svg viewBox="0 0 160 160" aria-hidden="true">
                        {[76, 58, 40, 22].map((r) => (
                          <circle key={r} cx="80" cy="80" r={r} />
                        ))}
                      </svg>
                      <p>
                        {loading
                          ? 'Sedang mencari wajah yang paling mirip…'
                          : file
                            ? 'Tekan Kenali untuk mulai mencari.'
                            : 'Hasil pengenalan akan tampil di sini.'}
                      </p>
                    </div>
                  )}
                </div>
              </section>
            </Reveal>

            <div className="studio-below stack">
              {blockedReason && file && <Banner tone="warn">{blockedReason}</Banner>}
              {status?.state === 'training' && (
                <Banner tone="info">
                  Foto baru sedang diproses. Anda tetap dapat mencari, tetapi hasilnya masih memakai data sebelumnya.
                </Banner>
              )}
              {error && (
                <Banner tone="error" onClose={() => setError(null)}>
                  {error}
                </Banner>
              )}

              {history.length > 0 && (
                <div className="card history">
                  <div className="history-head">
                    <h3 className="history-title">Pencarian sebelumnya</h3>
                    <button type="button" className="history-clear" onClick={clearHistory}>
                      Hapus
                    </button>
                  </div>
                  <ul className="history-list">
                    {history.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          className={`history-item ${result === h.result ? 'history-active' : ''}`}
                          onClick={() => restore(h)}
                          disabled={loading}
                          title="Tampilkan lagi hasil ini"
                        >
                          <img className="history-thumb" src={h.thumb} alt="" />
                          <span className="history-text">
                            <span className="history-label">
                              {h.result.status === 'recognized' ? h.result.label : 'Belum dikenal'}
                            </span>
                            <span className="history-meta">
                              {h.at.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {result?.processed_image && result.reconstructed_image && (
        <section ref={seenRef} className="section-tight seen" aria-labelledby="seen-title">
          <div className="container">
            <Reveal className="center">
              <h2 id="seen-title" className="title">
                Apa yang <em>dilihat sistem?</em>
              </h2>
              <p className="lede seen-lede">
                Sistem tidak membaca foto Anda apa adanya. Berikut tahapan yang dilalui foto Anda sebelum dicocokkan.
              </p>
            </Reveal>
            <Reveal delay={120}>
              <ol className="seen-steps">
                <li>
                  {preview && <img className="face" src={preview} alt="Foto asli yang Anda unggah" />}
                  <h3>Foto Anda</h3>
                  <p>Foto asli yang Anda unggah.</p>
                </li>
                <li>
                  <img className="face seen-pixel" src={result.processed_image} alt="Foto setelah diubah menjadi hitam putih 64×80 piksel" />
                  <h3>Setelah disiapkan</h3>
                  <p>Foto diubah menjadi hitam putih dan diperkecil menjadi 64×80 piksel.</p>
                </li>
                <li>
                  <img className="face seen-pixel" src={result.reconstructed_image} alt={`Wajah yang dibangun ulang dari ${result.k} pola`} />
                  <h3>Pola yang ditangkap</h3>
                  <p>
                    Wajah dibangun ulang dari {result.k} pola utama. Bagian inilah yang dibandingkan dengan dataset,
                    sedangkan detail lainnya diabaikan.
                  </p>
                </li>
              </ol>
            </Reveal>
          </div>
        </section>
      )}

      <RegisteredSubjects />

      <section className="section dark">
        <div className="container">
          <Reveal className="center">
            <h2 className="headline">Bagaimana wajah <em>dikenali?</em></h2>
          </Reveal>
          <Reveal delay={120}>
            <PipelineSim onStage={setSimStage} />
          </Reveal>
          <div className="steps">
            {[
              {
                n: '01',
                t: 'Persiapan',
                d: 'Foto diubah menjadi hitam putih, diperkecil menjadi 64×80 piksel, lalu disusun menjadi deretan angka.',
              },
              {
                n: '02',
                t: 'Peringkasan',
                d: 'Wajah dibandingkan dengan wajah rata-rata, kemudian diringkas menjadi beberapa angka yang paling membedakan satu orang dari orang lain.',
              },
              {
                n: '03',
                t: 'Pencocokan',
                d: 'Ringkasan tersebut dibandingkan dengan semua foto di dataset. Foto dengan jarak terkecil menjadi jawabannya.',
              },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 120}>
                <div className={`step card ${simStage === i ? 'step-active' : ''}`}>
                  <div className="step-num">{s.n}</div>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="center" delay={360}>
            <p style={{ marginTop: 40 }}>
              <Link to="/teori" className="link-arrow">
                Pelajari matematikanya
              </Link>
            </p>
          </Reveal>
        </div>
      </section>

      <section className="section section-alt">
        <div className="container center">
          <Reveal>
            <h2 className="headline">Ingin menambah <em>wajah?</em></h2>
            <p className="lede">
              Foto baru langsung dipelajari tanpa perlu memulai ulang aplikasi, lalu dipakai pada pengenalan berikutnya.
            </p>
          </Reveal>
          <Reveal delay={200}>
            <div style={{ marginTop: 36, display: 'flex', gap: 24, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link to="/tambah" className="link-arrow">
                Tambah wajah baru
              </Link>
              <Link to="/eigenfaces" className="link-arrow">
                Lihat hasil pembelajaran
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  )
}

const HOME_SUBJECT_LIMIT = 20

function RegisteredSubjects() {
  const { subjects, error, reload, total } = useSubjects()
  return (
    <section className="section-tight" aria-labelledby="subjects-title">
      <div className="container">
        <Reveal>
          <h2 id="subjects-title" className="headline">Wajah yang sudah <em>terdaftar</em></h2>
          <p className="lede">
            {subjects
              ? `Saat ini aplikasi mengenali ${subjects.length} orang dari ${total} foto. `
              : 'Sedang memuat daftar wajah… '}
            Foto-foto tersebut berasal dari Georgia Tech Face Database dan dari unggahan melalui halaman Tambah Data.
            Pilih salah satu untuk melihat semua fotonya.
          </p>
        </Reveal>
        <div style={{ marginTop: 32 }}>
          <SubjectDirectory subjects={subjects} error={error} onRetry={reload} limit={HOME_SUBJECT_LIMIT} />
        </div>
      </div>
    </section>
  )
}

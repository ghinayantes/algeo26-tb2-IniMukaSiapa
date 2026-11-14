import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { addImages, ApiError, errorMessage, getSubjects, MAX_FILES, SUBJECT_RE, validateImageFile } from '../api/client'
import type { Subject } from '../api/types'
import { Banner, Dropzone, FileThumb, Reveal } from '../components/ui'
import { useModelStatus } from '../hooks/useModelStatus'

type Mode = 'existing' | 'new'

interface Job {
  fromVersion: number
  subject: string
  added: number
}

export default function AddData() {
  const { status, refresh } = useModelStatus()
  const [mode, setMode] = useState<Mode>('existing')
  const [subjects, setSubjects] = useState<Subject[] | null>(null)
  const [existing, setExisting] = useState('')
  const [newName, setNewName] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [rejected, setRejected] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [job, setJob] = useState<Job | null>(null)

  const version = status?.version
  useEffect(() => {
    getSubjects()
      .then((s) => {
        setSubjects(s)
        setExisting((cur) => cur || s[0]?.id || '')
      })
      .catch((e) => setError(errorMessage(e)))
  }, [version])

  const subject = mode === 'existing' ? existing : newName.trim()
  const nameInvalid = mode === 'new' && newName.length > 0 && !SUBJECT_RE.test(newName.trim())
  const nameTaken = mode === 'new' && !!subjects?.some((s) => s.id === newName.trim())
  const training = status?.state === 'training'
  const canSubmit =
    !sending && !training && files.length > 0 && subject.length > 0 && !nameInvalid && !nameTaken

  const addFiles = (incoming: File[]) => {
    const bad: string[] = []
    const ok: File[] = []
    for (const f of incoming) {
      const msg = validateImageFile(f)
      if (msg) bad.push(msg)
      else ok.push(f)
    }
    setFiles((cur) => {
      const merged = [...cur, ...ok]
      if (merged.length > MAX_FILES) bad.push(`Sekali kirim paling banyak ${MAX_FILES} foto. Sisanya tidak ikut.`)
      return merged.slice(0, MAX_FILES)
    })
    setRejected(bad)
  }

  const submit = async () => {
    if (!canSubmit || !status) return
    setSending(true)
    setError(null)
    try {
      const res = await addImages(mode, subject, files)
      setJob({ fromVersion: status.version, subject: res.subject, added: res.added })
      setFiles([])
      setNewName('')
      setRejected([])
      void refresh()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'UPDATE_IN_PROGRESS') void refresh()
      setError(errorMessage(e))
    } finally {
      setSending(false)
    }
  }

  const done = job && status && status.state === 'ready' && status.version > job.fromVersion
  const failed = job && status?.state === 'error'

  return (
    <>
      <section className="page-head">
        <div className="container">
          <Reveal>
            <p className="eyebrow">Tambah Data</p>
            <h1 className="headline">Kenalkan wajah <em>baru.</em></h1>
            <p className="lede">
              Tambahkan foto untuk orang yang sudah terdaftar, atau daftarkan orang baru. Model akan dihitung ulang
              di belakang layar, dan aplikasi tetap bisa dipakai selama proses itu.
            </p>
          </Reveal>
        </div>
      </section>

      <section style={{ paddingBottom: 96 }}>
        <div className="container">
          <Reveal delay={100}>
            <div className="card form-card">
              <div className="field">
                <span className="field-label" id="mode-label">Foto ini untuk</span>
                <div className="segmented" role="group" aria-labelledby="mode-label">
                  <button type="button" aria-pressed={mode === 'existing'} onClick={() => setMode('existing')}>
                    Orang yang sudah ada
                  </button>
                  <button type="button" aria-pressed={mode === 'new'} onClick={() => setMode('new')}>
                    Orang baru
                  </button>
                </div>
              </div>

              {mode === 'existing' ? (
                <div className="field">
                  <label className="field-label" htmlFor="subject-select">Subjek</label>
                  <select
                    id="subject-select"
                    className="select"
                    value={existing}
                    onChange={(e) => setExisting(e.target.value)}
                    disabled={!subjects}
                  >
                    {!subjects && <option>Sedang memuat…</option>}
                    {subjects?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} ({s.n_images} foto)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="field">
                  <label className="field-label" htmlFor="subject-new">Nama subjek baru</label>
                  <input
                    id="subject-new"
                    className={`input ${nameInvalid || nameTaken ? 'invalid' : ''}`}
                    placeholder="misalnya s51 atau budi_santoso"
                    value={newName}
                    maxLength={32}
                    onChange={(e) => setNewName(e.target.value)}
                    aria-invalid={nameInvalid || nameTaken}
                    aria-describedby="subject-new-hint"
                  />
                  <p id="subject-new-hint" className={`field-hint ${nameInvalid || nameTaken ? 'bad' : ''}`}>
                    {nameTaken
                      ? 'Nama ini sudah terdaftar. Kalau mau menambah fotonya, pilih “Orang yang sudah ada”.'
                      : 'Boleh pakai huruf, angka, garis bawah (_), dan tanda hubung (-). Paling banyak 32 karakter, tanpa spasi.'}
                  </p>
                </div>
              )}

              <div className="field">
                <span className="field-label">Foto wajah</span>
                <Dropzone
                  multiple
                  compact
                  title="Taruh beberapa foto di sini"
                  hint={`PNG atau JPEG, maksimal 5 MB per foto dan ${MAX_FILES} foto sekali kirim.`}
                  onFiles={addFiles}
                />
                {files.length > 0 && (
                  <>
                    <div className="thumbs">
                      {files.map((f, i) => (
                        <FileThumb
                          key={`${f.name}-${f.size}-${i}`}
                          file={f}
                          onRemove={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                        />
                      ))}
                    </div>
                    <p className="field-hint">{files.length} foto siap dikirim</p>
                  </>
                )}
                {rejected.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <Banner tone="warn" onClose={() => setRejected([])}>
                      <strong>Beberapa foto tidak ikut:</strong>
                      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                        {rejected.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </Banner>
                  </div>
                )}
              </div>

              {error && (
                <div className="field">
                  <Banner tone="error" onClose={() => setError(null)}>
                    {error}
                  </Banner>
                </div>
              )}

              <div className="form-actions">
                <button type="button" className="btn btn-primary btn-lg btn-arrow" disabled={!canSubmit} onClick={submit}>
                  {sending && <span className="spinner" />}
                  {sending ? 'Mengirim…' : training ? 'Tunggu pembaruan selesai…' : 'Tambahkan dan perbarui model'}
                </button>
              </div>

              {job && (
                <div className="progress" aria-live="polite">
                  {done ? (
                    <>
                      <div className="progress-row">
                        <span style={{ color: 'var(--ok)' }}>✓</span>
                        Selesai, model v{status.version} sudah dipakai
                      </div>
                      <div className="progress-bar done"><span /></div>
                      <p className="muted" style={{ margin: '12px 0 0', fontSize: 15 }}>
                        {job.added} foto masuk ke <strong>{job.subject}</strong>. Pencarian berikutnya sudah memakai model
                        baru. <Link to={`/galeri?subjek=${encodeURIComponent(job.subject)}`}>Lihat di galeri</Link>
                      </p>
                    </>
                  ) : failed ? (
                    <Banner tone="error">
                      <strong>Pembaruan gagal.</strong> {status?.message ?? 'Tenang, model lama masih dipakai.'}
                    </Banner>
                  ) : (
                    <>
                      <div className="progress-row">
                        <span className="spinner" style={{ color: 'var(--accent)' }} />
                        Sedang memperbarui model{status?.phase ? `: ${status.phase}…` : '…'}
                      </div>
                      <div className="progress-bar"><span /></div>
                      <p className="muted" style={{ margin: '12px 0 0', fontSize: 15 }}>
                        Wajah rata-rata, SVD, dan proyeksi dihitung ulang dari awal. Selama menunggu, pencarian masih
                        memakai model v{job.fromVersion}.
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          </Reveal>
        </div>
      </section>
    </>
  )
}

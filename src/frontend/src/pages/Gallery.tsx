import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { errorMessage, getSubjects } from '../api/client'
import type { Subject } from '../api/types'
import { Banner, CloseIcon, Reveal } from '../components/ui'
import { useModelStatus } from '../hooks/useModelStatus'

export default function Gallery() {
  const { status } = useModelStatus()
  const [subjects, setSubjects] = useState<Subject[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [params, setParams] = useSearchParams()
  const openId = params.get('subjek')

  const load = useCallback(async () => {
    try {
      const list = await getSubjects()
      setSubjects(list)
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [])

  const version = status?.version
  useEffect(() => {
    let alive = true
    getSubjects()
      .then((list) => {
        if (!alive) return
        setSubjects(list)
        setError(null)
      })
      .catch((e: unknown) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [version])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (subjects ?? []).filter((s) => s.id.toLowerCase().includes(q))
  }, [subjects, query])

  const open = subjects?.find((s) => s.id === openId) ?? null
  const close = () => {
    params.delete('subjek')
    setParams(params, { replace: true })
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const total = subjects?.reduce((a, s) => a + s.n_images, 0) ?? 0

  return (
    <>
      <section className="page-head">
        <div className="container">
          <Reveal>
            <p className="eyebrow">Galeri</p>
            <h1 className="headline">Semua wajah yang <em>dikenal</em> model.</h1>
            <p className="lede">
              {subjects ? `${subjects.length} orang, ${total} foto. Klik kartu untuk melihat semua fotonya.` : 'Sedang memuat daftar orang…'}
            </p>
          </Reveal>
        </div>
      </section>

      <section style={{ paddingBottom: 96 }}>
        <div className="container">
          <div className="toolbar">
            <label className="search">
              <span className="sr-only">Cari nama subjek</span>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="7" cy="7" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
                <path d="m11 11 3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                placeholder="Cari nama, misalnya s07"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            {subjects && query && <span className="muted" style={{ fontSize: 14 }}>{filtered.length} hasil</span>}
          </div>

          {error && (
            <Banner tone="error">
              <strong>Galeri belum bisa dimuat.</strong> {error}{' '}
              <button type="button" className="btn btn-quiet" style={{ minHeight: 32, marginLeft: 8 }} onClick={load}>
                Coba lagi
              </button>
            </Banner>
          )}

          {!subjects && !error && (
            <div className="grid" aria-busy="true" aria-label="Memuat">
              {Array.from({ length: 12 }, (_, i) => (
                <div key={i} className="skeleton" style={{ aspectRatio: '4 / 5.9' }} />
              ))}
            </div>
          )}

          {subjects && filtered.length === 0 && (
            <div className="empty">
              <h3>{subjects.length === 0 ? 'Dataset masih kosong' : 'Tidak ketemu'}</h3>
              <p>{subjects.length === 0 ? 'Mulai dengan menambahkan foto di halaman Tambah Data.' : `Tidak ada subjek bernama “${query}”. Coba ejaan lain.`}</p>
            </div>
          )}

          {subjects && filtered.length > 0 && (
            <div className="grid">
              {filtered.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="subject-card"
                  onClick={() => setParams({ subjek: s.id })}
                >
                  {s.images[0] ? (
                    <img className="face" src={s.images[0]} alt="" loading="lazy" />
                  ) : (
                    <div className="face" />
                  )}
                  <div className="subject-card-body">
                    <span className="subject-name">{s.id}</span>
                    <span className="subject-count">{s.n_images} foto</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {open && (
        <div className="sheet-backdrop" onClick={close}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-head">
              <div>
                <p className="eyebrow" style={{ marginBottom: 2 }}>Subjek</p>
                <h2 id="sheet-title" className="title">{open.id}</h2>
                <p className="muted" style={{ margin: '4px 0 0', fontSize: 15 }}>{open.n_images} foto</p>
              </div>
              <button type="button" className="icon-btn" onClick={close} aria-label="Tutup" autoFocus>
                <CloseIcon />
              </button>
            </div>
            <div className="sheet-grid">
              {open.images.map((src, i) => (
                <img key={src} className="face" src={src} alt={`Foto ${i + 1} milik ${open.id}`} loading="lazy" />
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Subject } from '../api/types'
import { Banner, CloseIcon } from './ui'

type Props = {
  subjects: Subject[] | null
  error: string | null
  onRetry: () => void
  limit?: number
}

export default function SubjectDirectory({ subjects, error, onRetry, limit }: Props) {
  const [query, setQuery] = useState('')
  const [params, setParams] = useSearchParams()
  const openId = params.get('subjek')
  const preview = limit !== undefined

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (subjects ?? []).filter((s) => s.id.toLowerCase().includes(q))
    return preview ? list.slice(0, limit) : list
  }, [subjects, query, preview, limit])
  const hidden = preview && subjects ? subjects.length - filtered.length : 0

  const open = subjects?.find((s) => s.id === openId) ?? null
  const close = () => {
    params.delete('subjek')
    setParams(params, { replace: true, preventScrollReset: true })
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

  return (
    <>
      {!preview && <div className="toolbar">
        <label className="search">
          <span className="sr-only">Cari nama</span>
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
      </div>}

      {error && (
        <Banner tone="error">
          <strong>Daftar wajah belum dapat dimuat.</strong> {error}{' '}
          <button type="button" className="btn btn-quiet" style={{ minHeight: 32, marginLeft: 8 }} onClick={onRetry}>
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
          <h3>{subjects.length === 0 ? 'Dataset masih kosong' : 'Nama tidak ditemukan'}</h3>
          <p>{subjects.length === 0 ? 'Tambahkan foto terlebih dahulu melalui halaman Tambah Data.' : `Tidak ada orang bernama “${query}”.`}</p>
        </div>
      )}

      {subjects && filtered.length > 0 && (
        <div className="grid">
          {filtered.map((s) => (
            <button
              key={s.id}
              type="button"
              className="subject-card"
              onClick={() => setParams({ subjek: s.id }, { preventScrollReset: true })}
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

      {hidden > 0 && (
        <p style={{ marginTop: 28, textAlign: 'center' }}>
          <Link to="/galeri" className="link-arrow">
            Lihat {hidden} orang lainnya di Galeri
          </Link>
        </p>
      )}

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

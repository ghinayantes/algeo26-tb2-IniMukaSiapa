import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { errorMessage, isAddedImage, removeSubject } from '../api/client'
import type { Subject } from '../api/types'
import { useModelStatus } from '../hooks/useModelStatus'
import SubjectFaceTip from './SubjectFaceTip'
import { Banner, CloseIcon } from './ui'

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

type Props = {
  subjects: Subject[] | null
  error: string | null
  onRetry: () => void
  limit?: number
  removable?: boolean
}

type Source = 'all' | 'base' | 'added'

const SOURCE_LABEL: Record<Source, string> = { all: 'Semua', base: 'Dataset awal', added: 'Ditambahkan' }

const hasAdded = (s: Subject) => s.images.some(isAddedImage)
const isNewSubject = (s: Subject) => s.images.length > 0 && s.images.every(isAddedImage)

export default function SubjectDirectory({ subjects, error, onRetry, limit, removable = false }: Props) {
  const [query, setQuery] = useState('')
  const [source, setSource] = useState<Source>('all')
  const [params, setParams] = useSearchParams()
  const openId = params.get('subjek')
  const preview = limit !== undefined

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (subjects ?? []).filter(
      (s) =>
        s.id.toLowerCase().includes(q) &&
        (source === 'all' || (source === 'added') === hasAdded(s)),
    )
    return preview ? list.slice(0, limit) : list
  }, [subjects, query, source, preview, limit])
  const hidden = preview && subjects ? subjects.length - filtered.length : 0

  const open = subjects?.find((s) => s.id === openId) ?? null
  const close = () => {
    params.delete('subjek')
    setParams(params, { replace: true, preventScrollReset: true })
  }

  const { status, refresh } = useModelStatus()
  // disimpan per subjek, supaya konfirmasi dan galat tidak terbawa ke subjek lain
  const [confirmFor, setConfirmFor] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [failure, setFailure] = useState<{ subject: string; message: string } | null>(null)
  const confirming = confirmFor !== null && confirmFor === openId
  const removeError = failure && failure.subject === openId ? failure.message : null
  const setRemoveError = (message: string | null) => setFailure(message && openId ? { subject: openId, message } : null)
  const setConfirming = (on: boolean) => setConfirmFor(on ? openId : null)
  const [removed, setRemoved] = useState<{ subject: string; whole: boolean; fromVersion: number } | null>(null)
  const nAdded = open ? open.images.filter(isAddedImage).length : 0
  const whole = !!open && nAdded === open.n_images

  const done = removed !== null && status?.state === 'ready' && status.version > removed.fromVersion
  useEffect(() => {
    if (!done) return
    const t = window.setTimeout(() => setRemoved(null), 6000)
    return () => window.clearTimeout(t)
  }, [done])

  const remove = async () => {
    if (!open || !status) return
    setRemoving(true)
    setRemoveError(null)
    try {
      const res = await removeSubject(open.id)
      setRemoved({ subject: res.subject, whole, fromVersion: status.version })
      setConfirming(false)
      close()
      void refresh()
    } catch (e) {
      setRemoveError(errorMessage(e))
    } finally {
      setRemoving(false)
    }
  }

  // tooltip wajah versi sistem, mengikuti kursor; posisinya diatur langsung lewat ref agar tidak memicu render
  const tipRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState<Subject | null>(null)
  const moveTip = (e: ReactPointerEvent) => {
    const tip = tipRef.current
    if (!tip) return
    const gap = 18
    const w = tip.offsetWidth
    const h = tip.offsetHeight
    let x = e.clientX + gap
    let y = e.clientY + gap
    if (x + w > window.innerWidth - 8) x = e.clientX - gap - w
    if (y + h > window.innerHeight - 8) y = e.clientY - gap - h
    tip.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`
  }

  const sheetRef = useRef<HTMLDivElement>(null)
  // tombol yang membuka dialog; fokus dikembalikan ke sini setelah dialog ditutup
  const openerRef = useRef<HTMLElement | null>(null)
  // bergantung pada id, bukan objek subjek, agar polling status tidak memicu ulang efek ini
  const openKey = open?.id ?? null

  useEffect(() => {
    if (!openKey) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close()
        return
      }
      const sheet = sheetRef.current
      if (e.key !== 'Tab' || !sheet) return
      const items = Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (!sheet.contains(active)) {
        e.preventDefault()
        first.focus()
      } else if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    document.body.style.setProperty('overflow', 'hidden')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.removeProperty('overflow')
      // dialog yang dibuka lewat tautan ?subjek= tidak punya pembuka; pakai kartu subjeknya
      const opener = openerRef.current?.isConnected
        ? openerRef.current
        : document.querySelector<HTMLElement>(`[data-subject="${CSS.escape(openKey)}"]`)
      openerRef.current = null
      opener?.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey])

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
        {subjects && (
          <div className="source-tabs" role="group" aria-label="Saring menurut asal foto">
            {(Object.keys(SOURCE_LABEL) as Source[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={source === key}
                className={source === key ? 'on' : undefined}
                onClick={() => setSource(key)}
              >
                {SOURCE_LABEL[key]}
              </button>
            ))}
          </div>
        )}
        {subjects && (
          <p className="source-summary" aria-live="polite">
            {filtered.length} dari {subjects.length} orang
          </p>
        )}
      </div>}

      {removed && (
        <div style={{ marginBottom: 20 }}>
          {status?.state === 'error' ? (
            <Banner tone="error" onClose={() => setRemoved(null)}>
              <strong>Foto {removed.subject} batal dihapus.</strong> {status.message} Semua foto tetap tersimpan seperti semula.
            </Banner>
          ) : done ? (
            <Banner tone="ok" onClose={() => setRemoved(null)}>
              <strong>Selesai.</strong>{' '}
              {removed.whole ? `${removed.subject} sudah tidak ada di daftar wajah.` : `Foto tambahan milik ${removed.subject} sudah dihapus.`}
            </Banner>
          ) : (
            <Banner tone="info">
              Sedang menghapus foto milik <strong>{removed.subject}</strong>. Daftar akan diperbarui dalam beberapa saat.
            </Banner>
          )}
        </div>
      )}

      {error && (
        <Banner tone="error">
          <strong>Daftar wajah belum dapat dimuat.</strong> {error}{' '}
          <button type="button" className="btn btn-quiet" style={{ minHeight: 32, marginLeft: 8 }} onClick={onRetry}>
            Coba lagi
          </button>
        </Banner>
      )}

      {!subjects && !error && (
        <div className="subject-grid" aria-busy="true" aria-label="Memuat">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="subject-cell is-loading">
              <div className="skeleton subject-photo" />
              <div className="skeleton" style={{ height: 14, width: '60%', borderRadius: 4 }} />
            </div>
          ))}
        </div>
      )}

      {subjects && filtered.length === 0 && (
        <div className="empty">
          {subjects.length === 0 ? (
            <>
              <h3>Dataset masih kosong</h3>
              <p>Tambahkan foto terlebih dahulu melalui halaman <Link to="/tambah">Tambah Data</Link>.</p>
            </>
          ) : query.trim() ? (
            <>
              <h3>Nama tidak ditemukan</h3>
              <p>
                Tidak ada orang bernama “{query.trim()}”
                {source === 'base' ? ' di dataset awal' : source === 'added' ? ' di antara foto yang Anda tambahkan' : ''}.
              </p>
            </>
          ) : source === 'added' ? (
            <>
              <h3>Belum ada foto yang ditambahkan</h3>
              <p>Orang yang Anda tambahkan melalui halaman <Link to="/tambah">Tambah Data</Link> akan muncul di sini.</p>
            </>
          ) : (
            <>
              <h3>Dataset awal kosong</h3>
              <p>Semua orang di daftar ini berasal dari foto yang Anda tambahkan.</p>
            </>
          )}
        </div>
      )}

      {subjects && filtered.length > 0 && (
        <div className="subject-grid">
          {filtered.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className="subject-cell"
              style={{ '--i': Math.min(i, 15) } as CSSProperties}
              data-subject={s.id}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'mouse') return
                setHovered(s)
                moveTip(e)
              }}
              onPointerMove={(e) => e.pointerType === 'mouse' && moveTip(e)}
              onPointerLeave={() => setHovered(null)}
              onClick={(e) => {
                setHovered(null)
                openerRef.current = e.currentTarget
                setParams({ subjek: s.id }, { preventScrollReset: true })
              }}
            >
              <span className="subject-photo">
                {s.images[0] && <img src={s.images[0]} alt="" loading="lazy" />}
              </span>
              <span className="subject-meta">
                <span className="subject-name">
                  {s.id}
                  {isNewSubject(s) && <span className="subject-badge">baru</span>}
                </span>
                <span className="subject-count">{s.n_images} foto</span>
              </span>
              <span className="subject-go" aria-hidden="true">→</span>
            </button>
          ))}
        </div>
      )}

      <SubjectFaceTip
        tipRef={tipRef}
        subject={open ? null : (hovered?.id ?? null)}
        nImages={hovered?.n_images ?? 0}
        version={status?.version}
      />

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
            ref={sheetRef}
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
            {removable && nAdded > 0 && (
              <div className="sheet-remove">
                {removeError && (
                  <Banner tone="error" onClose={() => setRemoveError(null)}>
                    {removeError}
                  </Banner>
                )}
                {confirming ? (
                  <>
                    <p>
                      {whole
                        ? `Semua ${nAdded} foto ${open.id} akan dihapus dan wajah ini tidak akan dikenali lagi. Foto yang sudah dihapus tidak dapat dikembalikan.`
                        : `${nAdded} foto yang Anda tambahkan akan dihapus. ${open.n_images - nAdded} foto bawaan dataset tetap tersimpan.`}
                    </p>
                    <div className="preview-actions">
                      <button type="button" className="btn btn-danger" onClick={remove} disabled={removing}>
                        {removing && <span className="spinner" />}
                        Ya, hapus
                      </button>
                      <button
                        type="button"
                        className="btn btn-quiet"
                        onClick={() => setConfirming(false)}
                        disabled={removing}
                        autoFocus
                      >
                        Batal
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-quiet"
                    onClick={() => setConfirming(true)}
                    disabled={status?.state === 'training'}
                    title={status?.state === 'training' ? 'Tunggu hingga proses yang sedang berjalan selesai.' : undefined}
                  >
                    {whole ? `Hapus ${open.id}` : `Hapus ${nAdded} foto tambahan`}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

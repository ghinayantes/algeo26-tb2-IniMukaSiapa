import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useModelStatus } from '../hooks/useModelStatus'
import { useObjectUrl } from '../hooks/useObjectUrl'

export function FaceMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="9.5" cy="10.5" r="1" fill="currentColor" />
      <circle cx="14.5" cy="10.5" r="1" fill="currentColor" />
      <path d="M9.5 15c1.4 1.1 3.6 1.1 5 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function UploadIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function CloseIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
      <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function Nav() {
  const [floating, setFloating] = useState(false)

  useEffect(() => {
    const onScroll = () => setFloating(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className={floating ? 'nav is-floating' : 'nav'}>
      <nav className="container nav-inner" aria-label="Navigasi utama">
        <img className="nav-logo" src="/itb-stei.png" alt="Institut Teknologi Bandung dan STEI ITB" />
        <NavLink to="/" className="brand" end>
          <FaceMark className="brand-mark" />
          <span className="brand-text">IniMukaSiapa</span>
        </NavLink>
        <ul className="nav-links">
          <li>
            <NavLink to="/" end>
              Kenali
            </NavLink>
          </li>
          <li>
            <NavLink to="/galeri">Galeri</NavLink>
          </li>
          <li>
            <NavLink to="/tambah">Tambah Data</NavLink>
          </li>
          <li>
            <NavLink to="/eigenfaces">Eigenfaces</NavLink>
          </li>
          <li>
            <NavLink to="/teori">Teori</NavLink>
          </li>
        </ul>
        <span className="nav-spacer" />
        <StatusPill />
      </nav>
    </header>
  )
}

const STATE_TEXT = {
  ready: 'Siap',
  training: 'Memperbarui',
  empty: 'Menyiapkan',
  error: 'Bermasalah',
} as const

function StatusGlyph({ state }: { state: string }) {
  return (
    <span className={`status-glyph ${state}`} aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ '--i': i } as CSSProperties} />
      ))}
    </span>
  )
}

export function StatusPill() {
  const { status, error } = useModelStatus()
  if (error && !status) {
    return (
      <span className="status-pill" role="status" title={error}>
        <StatusGlyph state="offline" />
        <span className="status-text">Terputus</span>
      </span>
    )
  }
  if (!status) {
    return (
      <span className="status-pill" role="status">
        <StatusGlyph state="checking" />
        <span className="status-text">Memeriksa…</span>
      </span>
    )
  }
  const ready = status.state === 'ready'
  const detail = status.state === 'training' ? 'foto baru' : null
  return (
    <span
      className="status-pill"
      role="status"
      aria-live="polite"
      aria-label={ready ? `Model siap, dataset saat ini ${status.n_subjects} orang` : `Model ${STATE_TEXT[status.state]}`}
      title={status.message ?? `Model versi ${status.version}, memakai ${status.k} komponen`}
    >
      <StatusGlyph state={status.state === 'empty' ? 'training' : status.state} />
      <span className="status-text">
        {ready ? (
          <>
            Dataset saat ini: <b>{status.n_subjects}</b> orang
          </>
        ) : (
          STATE_TEXT[status.state]
        )}
      </span>
      {detail && <span className="status-detail">{detail}</span>}
    </span>
  )
}

export function Banner({
  tone,
  children,
  onClose,
}: {
  tone: 'error' | 'warn' | 'info' | 'ok'
  children: ReactNode
  onClose?: () => void
}) {
  return (
    <div className={`banner banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
      {onClose && (
        <button type="button" className="banner-close" onClick={onClose} aria-label="Tutup">
          ×
        </button>
      )}
    </div>
  )
}

export function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true)
          io.disconnect()
        }
      },
      { threshold: 0.15 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={`reveal ${shown ? 'in' : ''} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  )
}

export function Dropzone({
  multiple = false,
  compact = false,
  title,
  hint,
  onFiles,
  disabled = false,
}: {
  multiple?: boolean
  compact?: boolean
  title: string
  hint: string
  onFiles: (files: File[]) => void
  disabled?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const take = (list: FileList | null) => {
    if (!list || list.length === 0) return
    onFiles(multiple ? Array.from(list) : [list[0]])
  }

  return (
    <div
      className={`dropzone ${dragging ? 'dragging' : ''} ${compact ? 'compact' : ''}`}
      role="button"
      tabIndex={0}
      aria-disabled={disabled}
      onClick={() => !disabled && input.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          input.current?.click()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!disabled) take(e.dataTransfer.files)
      }}
    >
      <div className="dropzone-icon">
        <UploadIcon />
      </div>
      <p className="dropzone-title">{title}</p>
      <p className="dropzone-hint">{hint}</p>
      <span className="btn btn-quiet" aria-hidden="true">
        Pilih dari komputer
      </span>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        multiple={multiple}
        hidden
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}

export function FileThumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useObjectUrl(file)
  return (
    <div className="thumb">
      {url && <img className="face" src={url} alt={file.name} />}
      <button type="button" className="thumb-remove" onClick={onRemove} aria-label={`Hapus ${file.name}`}>
        <CloseIcon size={10} />
      </button>
    </div>
  )
}

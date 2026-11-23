import { useCallback, useEffect, useRef, useState } from 'react'
import { isTouchDevice } from '../lib/device'

const ASPECT = 4 / 5

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError') return 'Akses kamera ditolak. Izinkan akses kamera melalui pengaturan peramban, lalu coba lagi.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Kamera tidak ditemukan di perangkat ini.'
  if (name === 'NotReadableError') return 'Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi tersebut, lalu coba lagi.'
  return 'Kamera tidak dapat dibuka. Pastikan halaman ini dibuka melalui localhost atau HTTPS.'
}

export default function WebcamCapture({
  onCapture,
  onClose,
}: {
  onCapture: (file: File) => void
  onClose: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [facing, setFacing] = useState<'user' | 'environment'>('user')
  const [canSwitch, setCanSwitch] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        if (video.current) video.current.srcObject = s
        // daftar kamera baru lengkap setelah izin diberikan
        return navigator.mediaDevices.enumerateDevices().then((list) => {
          if (!cancelled) setCanSwitch(list.filter((d) => d.kind === 'videoinput').length > 1)
        })
      })
      .catch((e) => !cancelled && setError(cameraError(e)))
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [facing])

  const snap = useCallback(() => {
    const v = video.current
    if (!v || !v.videoWidth) return
    let sw = v.videoWidth
    let sh = v.videoHeight
    if (sw / sh > ASPECT) sw = Math.round(sh * ASPECT)
    else sh = Math.round(sw / ASPECT)
    const sx = (v.videoWidth - sw) / 2
    const sy = (v.videoHeight - sh) / 2
    const scale = Math.min(1, 800 / sh)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(sw * scale)
    canvas.height = Math.round(sh * scale)
    canvas.getContext('2d')?.drawImage(v, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) return setError('Gagal mengambil foto dari kamera. Coba lagi.')
      onCapture(new File([blob], `kamera-${Date.now()}.png`, { type: 'image/png' }))
    }, 'image/png')
  }, [onCapture])

  useEffect(() => {
    if (!ready || error) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      e.preventDefault() // cegah scroll dan klik tombol yang sedang fokus
      snap()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ready, error, snap])

  return (
    <div className="card camera-card">
      <div className="camera-frame">
        {error ? (
          <p className="camera-error">{error}</p>
        ) : (
          <>
            <video
              ref={video}
              className={`camera-video ${facing === 'user' ? 'mirrored' : ''}`}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => setReady(true)}
              aria-label="Tampilan kamera"
            />
            {!ready && <span className="spinner camera-spinner" aria-label="Membuka kamera" />}
            <span className="camera-guide" aria-hidden="true" />
          </>
        )}
      </div>
      <p className="muted camera-hint">
        Posisikan wajah di dalam oval dan hadapkan ke kamera dengan pencahayaan yang cukup.
        {!isTouchDevice && (
          <>
            {' '}
            Tekan <kbd>Spasi</kbd> untuk mengambil foto.
          </>
        )}
      </p>
      <div className="preview-actions camera-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={snap} disabled={!ready || !!error}>
          Ambil foto {!isTouchDevice && <kbd className="kbd-on-accent">Spasi</kbd>}
        </button>
        {canSwitch && !error && (
          <button
            type="button"
            className="btn btn-ghost btn-lg"
            onClick={() => {
              setReady(false)
              setFacing((f) => (f === 'user' ? 'environment' : 'user'))
            }}
          >
            {facing === 'user' ? 'Gunakan kamera belakang' : 'Gunakan kamera depan'}
          </button>
        )}
        <button type="button" className="btn btn-quiet btn-lg" onClick={onClose}>
          Batal
        </button>
      </div>
    </div>
  )
}

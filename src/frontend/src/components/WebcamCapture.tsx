import { useCallback, useEffect, useRef, useState } from 'react'

// Rasio sama dengan citra training (64×80), supaya wajah tidak ikut terpotong saat di-resize.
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

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        if (video.current) video.current.srcObject = s
      })
      .catch((e) => !cancelled && setError(cameraError(e)))
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const snap = useCallback(() => {
    const v = video.current
    if (!v || !v.videoWidth) return
    // potong bagian tengah frame ke rasio 4:5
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

  // Spasi = ambil foto (kecuali sedang mengetik di input)
  useEffect(() => {
    if (!ready || error) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      e.preventDefault() // cegah halaman ikut scroll / tombol yang sedang fokus ikut terklik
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
              className="camera-video"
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
        Posisikan wajah di dalam oval dan hadapkan ke kamera dengan pencahayaan yang cukup. Tekan <kbd>Spasi</kbd>{' '}
        untuk mengambil foto.
      </p>
      <div className="preview-actions camera-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={snap} disabled={!ready || !!error}>
          Ambil foto <kbd className="kbd-on-accent">Spasi</kbd>
        </button>
        <button type="button" className="btn btn-quiet btn-lg" onClick={onClose}>
          Batal
        </button>
      </div>
    </div>
  )
}

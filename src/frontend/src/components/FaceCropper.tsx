import { useCallback, useState } from 'react'
import Cropper, { type Area, type MediaSize } from 'react-easy-crop'
import { coversWhole, cropAspect, cropToFile, DEFAULT_ASPECT } from '../lib/cropImage'
import { useObjectUrl } from '../hooks/useObjectUrl'
import { Banner } from './ui'

const MIN_ZOOM = 1
const MAX_ZOOM = 4

// pemanggil memberi key per foto, sehingga posisi dan zoom kembali ke awal setiap foto berganti
export default function FaceCropper({
  file,
  onConfirm,
  onCancel,
  cancelLabel = 'Batal',
  progress,
}: {
  file: File
  onConfirm: (file: File) => void
  onCancel: () => void
  cancelLabel?: string
  progress?: string
}) {
  const url = useObjectUrl(file)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(MIN_ZOOM)
  const [area, setArea] = useState<Area | null>(null)
  const [media, setMedia] = useState<MediaSize | null>(null)
  const aspect = media ? cropAspect(media.naturalWidth, media.naturalHeight) : DEFAULT_ASPECT
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onComplete = useCallback((_: Area, pixels: Area) => setArea(pixels), [])

  const confirm = async () => {
    if (!area) return
    setBusy(true)
    setError(null)
    try {
      // kotak tidak diubah: kirim foto asli agar hasilnya sama dengan tanpa dipotong
      const untouched = media && coversWhole(area, media.naturalWidth, media.naturalHeight)
      onConfirm(untouched ? file : await cropToFile(file, area))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Foto gagal dipotong. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cropper">
      {progress && <p className="cropper-progress">{progress}</p>}
      <div className="cropper-stage">
        {url && (
          <Cropper
            image={url}
            crop={crop}
            zoom={zoom}
            aspect={aspect}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            objectFit="contain"
            showGrid={false}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onComplete}
            onMediaLoaded={setMedia}
            classes={{ cropAreaClassName: 'cropper-area' }}
          />
        )}
      </div>
      <p className="cropper-hint">Atur kotak agar seluruh kepala terlihat, mulai dari rambut hingga dagu dan sedikit leher, seperti foto di Galeri. Jangan memotong terlalu rapat ke wajah, karena hasil pengenalan akan kurang tepat. Jika foto sudah seperti itu, langsung tekan Pakai.</p>
      <label className="cropper-zoom">
        <span>Perbesar</span>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        />
      </label>
      {error && (
        <Banner tone="error" onClose={() => setError(null)}>
          {error}
        </Banner>
      )}
      <div className="preview-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={confirm} disabled={!area || busy}>
          {busy && <span className="spinner" />}
          Pakai
        </button>
        <button type="button" className="btn btn-quiet btn-lg" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
      </div>
    </div>
  )
}

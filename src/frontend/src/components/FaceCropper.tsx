import { useCallback, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { cropToFile } from '../lib/cropImage'
import { useObjectUrl } from '../hooks/useObjectUrl'
import { Banner } from './ui'

// sama dengan rasio citra training 64×80
const ASPECT = 4 / 5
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onComplete = useCallback((_: Area, pixels: Area) => setArea(pixels), [])

  const confirm = async () => {
    if (!area) return
    setBusy(true)
    setError(null)
    try {
      onConfirm(await cropToFile(file, area))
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
            aspect={ASPECT}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            objectFit="contain"
            showGrid={false}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onComplete}
            classes={{ cropAreaClassName: 'cropper-area' }}
          />
        )}
      </div>
      <p className="cropper-hint">Geser dan perbesar foto hingga wajah, dari dahi sampai dagu, mengisi oval.</p>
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

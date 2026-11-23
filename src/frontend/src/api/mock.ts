import { ApiError } from './errors'
import type { AddImagesResult, EigenfacesResponse, ModelStatus, RecognizeResult, RemoveSubjectResult, Subject, SubjectFace } from './types'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function faceSvg(seed: number): string {
  const hue = 220
  const tone = 30 + ((seed * 13) % 40)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 80">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="hsl(${hue} 4% 20%)"/><stop offset="1" stop-color="hsl(${hue} 4% 11%)"/></linearGradient></defs>
<rect width="64" height="80" fill="url(#g)"/>
<ellipse cx="32" cy="34" rx="15" ry="19" fill="hsl(${hue} 3% ${tone + 20}%)"/>
<path d="M8 80c2-16 12-22 24-22s22 6 24 22z" fill="hsl(${hue} 3% ${tone}%)"/>
</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

const subjects: Subject[] = Array.from({ length: 50 }, (_, i) => {
  const id = `s${String(i + 1).padStart(2, '0')}`
  return {
    id,
    n_images: 11,
    images: Array.from({ length: 11 }, (_, j) => faceSvg(i * 11 + j)),
  }
})

const status: ModelStatus = {
  state: 'ready',
  phase: null,
  version: 1,
  k: 50,
  n_components: 549,
  build_time_s: 4.2,
  n_images: 550,
  n_subjects: 50,
  message: null,
}

export async function getModelStatus(): Promise<ModelStatus> {
  await sleep(120)
  return { ...status }
}

export async function getSubjects(): Promise<Subject[]> {
  await sleep(400)
  return subjects.map((s) => ({ ...s, images: [...s.images] }))
}

// perkiraan kasar untuk mode tiruan; rekonstruksi asli hanya ada di backend
async function mockConversions(file: File): Promise<[string, string] | [null, null]> {
  try {
    const bmp = await createImageBitmap(file)
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 80
    const g = c.getContext('2d')!
    const s = Math.max(64 / bmp.width, 80 / bmp.height)
    g.filter = 'grayscale(1)'
    g.drawImage(bmp, (64 - bmp.width * s) / 2, (80 - bmp.height * s) / 2, bmp.width * s, bmp.height * s)
    const processed = c.toDataURL('image/png')
    const r = document.createElement('canvas')
    r.width = 64
    r.height = 80
    const rg = r.getContext('2d')!
    rg.filter = 'blur(2.2px) contrast(0.85)'
    rg.drawImage(c, 0, 0)
    return [processed, r.toDataURL('image/png')]
  } catch {
    return [null, null]
  }
}

export async function recognize(file: File, threshold?: number | null): Promise<RecognizeResult> {
  if (threshold != null && (!Number.isFinite(threshold) || threshold < 0)){
    throw new ApiError('INVALID_REQUEST', 'Threshold harus bilangan tidak negatif.', 400)
  }
  const [processed_image, reconstructed_image] = await mockConversions(file)
  await sleep(700)
  if (status.state === 'empty') throw new ApiError('MODEL_NOT_READY', 'Model belum siap.', 503)
  const idx = file.size % subjects.length
  const s = subjects[idx]
  const distance = 3 + (file.size % 1000) / 250
  const isUnknown = threshold != null && distance > threshold
  return {
    status: isUnknown ? 'unknown' : 'recognized',
    label: isUnknown ? null : s.id,
    distance,
    matched_image: isUnknown ? null : s.images[file.size % s.images.length],
    k: status.k,
    model_version: status.version,
    elapsed_ms: 8 + (file.size % 90) / 10,
    threshold: threshold ?? null,
    processed_image,
    reconstructed_image,
  }
}

export async function addImages(
  mode: 'existing' | 'new',
  subject: string,
  files: File[],
): Promise<AddImagesResult> {
  await sleep(500)
  if (status.state === 'training')
    throw new ApiError('UPDATE_IN_PROGRESS', 'Pembaruan model sedang berjalan.', 409)
  const existing = subjects.find((s) => s.id === subject)
  if (mode === 'new' && existing)
    throw new ApiError('SUBJECT_EXISTS', `Subjek "${subject}" sudah ada.`, 409)
  if (mode === 'existing' && !existing)
    throw new ApiError('SUBJECT_NOT_FOUND', `Subjek "${subject}" tidak ditemukan.`, 404)

  const urls = files.map((f) => URL.createObjectURL(f))
  status.state = 'training'
  const phases = ['memuat citra', 'menghitung SVD', 'memproyeksikan']
  phases.forEach((p, i) => setTimeout(() => (status.phase = p), i * 1500))
  setTimeout(() => {
    if (existing) {
      existing.images.push(...urls)
      existing.n_images += urls.length
    } else {
      subjects.push({ id: subject, n_images: urls.length, images: urls })
    }
    status.state = 'ready'
    status.phase = null
    status.version += 1
    status.n_images += urls.length
    status.n_subjects = subjects.length
    status.n_components = status.n_images - 1
  }, phases.length * 1500)

  return { state: 'training', added: files.length, subject }
}

export async function removeSubject(subject: string): Promise<RemoveSubjectResult> {
  await sleep(400)
  if (status.state === 'training')
    throw new ApiError('UPDATE_IN_PROGRESS', 'Pembaruan model sedang berjalan.', 409)
  const idx = subjects.findIndex((s) => s.id === subject)
  const s = subjects[idx]
  const added = s ? s.images.filter((u) => u.startsWith('blob:')) : []
  if (!s || added.length === 0)
    throw new ApiError('SUBJECT_NOT_FOUND', `Subjek '${subject}' tidak memiliki foto tambahan yang dapat dihapus.`, 404)

  status.state = 'training'
  status.phase = 'memuat citra'
  setTimeout(() => {
    s.images = s.images.filter((u) => !u.startsWith('blob:'))
    s.n_images = s.images.length
    if (s.n_images === 0) subjects.splice(idx, 1)
    added.forEach((u) => URL.revokeObjectURL(u))
    status.state = 'ready'
    status.phase = null
    status.version += 1
    status.n_images -= added.length
    status.n_subjects = subjects.length
    status.n_components = status.n_images - 1
  }, 1500)

  return { state: 'training', removed: added.length, subject }
}

function grayFaceSvg(seed: number, mean: boolean): string {
  const a = 20 + ((seed * 37) % 60)
  const b = 100 - a
  const body = mean
    ? `<ellipse cx="32" cy="36" rx="17" ry="22" fill="#9a9a9a"/><ellipse cx="25" cy="32" rx="4" ry="2.5" fill="#555"/><ellipse cx="39" cy="32" rx="4" ry="2.5" fill="#555"/><rect x="30" y="36" width="4" height="9" rx="2" fill="#7a7a7a"/><rect x="25" y="49" width="14" height="3" rx="1.5" fill="#5e5e5e"/>`
    : `<ellipse cx="32" cy="36" rx="${14 + (seed % 5)}" ry="${18 + (seed % 7)}" fill="hsl(0 0% ${a}%)"/><ellipse cx="${24 + (seed % 3)}" cy="32" rx="5" ry="3" fill="hsl(0 0% ${b}%)"/><ellipse cx="${40 - (seed % 3)}" cy="32" rx="5" ry="3" fill="hsl(0 0% ${b}%)"/><rect x="22" y="${46 + (seed % 4)}" width="20" height="4" rx="2" fill="hsl(0 0% ${b}%)"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 80"><defs><filter id="f"><feGaussianBlur stdDeviation="${mean ? 2.2 : 3}"/></filter></defs><rect width="64" height="80" fill="hsl(0 0% ${mean ? 45 : b}%)"/><g filter="url(#f)">${body}</g></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export async function getEigenfaces(): Promise<EigenfacesResponse> {
  await sleep(500)
  const r = status.n_images - 1
  const singular_values = Array.from({ length: r }, (_, i) => 42 * Math.pow(i + 1, -0.75))
  return {
    model_version: status.version,
    k: status.k,
    mean_face: grayFaceSvg(0, true),
    eigenfaces: Array.from({ length: 16 }, (_, i) => ({
      index: i + 1,
      image: grayFaceSvg(i + 1, false),
      sigma: singular_values[i],
    })),
    singular_values,
  }
}

export async function getSubjectFace(subject: string): Promise<SubjectFace> {
  await sleep(250)
  const idx = subjects.findIndex((s) => s.id === subject)
  if (idx < 0) throw new ApiError('SUBJECT_NOT_FOUND', `Subjek dengan ID ${subject} tidak ditemukan di model.`, 404)
  return { subject, model_version: status.version, k: status.k, image: grayFaceSvg(idx + 1, true) }
}

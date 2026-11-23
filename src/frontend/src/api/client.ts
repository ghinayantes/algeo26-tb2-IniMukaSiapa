import type {
  AddImagesResult,
  EigenfacesResponse,
  ErrorBody,
  ModelStatus,
  RecognizeResult,
  RemoveSubjectResult,
  Subject,
  SubjectFace,
} from './types'
import { ApiError } from './errors'
import * as mock from './mock'

export { ApiError }

export const USE_MOCK = import.meta.env.VITE_API_MOCK === 'true'

function isErrorBody(x: unknown): x is ErrorBody {
  if (typeof x !== 'object' || x === null || !('error' in x)) return false
  const e = (x as { error: unknown }).error
  return typeof e === 'object' && e !== null && 'code' in e && 'message' in e
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Server tidak dapat dihubungi. Pastikan server sudah berjalan di port 8000.')
  }

  let body: unknown = null
  const text = await res.text()
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
  }

  if (!res.ok) {
    if (isErrorBody(body)) throw new ApiError(body.error.code, body.error.message, res.status)
    if (res.status === 413) throw new ApiError('FILE_TOO_LARGE', 'Ukuran foto terlalu besar.', 413)
    throw new ApiError('INTERNAL_ERROR', `Terjadi masalah pada server (kode ${res.status}). Silakan coba beberapa saat lagi.`, res.status)
  }
  return body as T
}

export function getModelStatus(): Promise<ModelStatus> {
  if (USE_MOCK) return mock.getModelStatus()
  return request<ModelStatus>('/api/model/status')
}

export function getSubjects(): Promise<Subject[]> {
  if (USE_MOCK) return mock.getSubjects()
  return request<Subject[]>('/api/subjects')
}

export function getEigenfaces(): Promise<EigenfacesResponse> {
  if (USE_MOCK) return mock.getEigenfaces()
  return request<EigenfacesResponse>('/api/eigenfaces')
}

export function getSubjectFace(subject: string): Promise<SubjectFace> {
  if (USE_MOCK) return mock.getSubjectFace(subject)
  return request<SubjectFace>(`/api/subjects/${encodeURIComponent(subject)}/face`)
}

export function recognize(file: File, threshold?: number | null): Promise<RecognizeResult> {
  if (USE_MOCK) return mock.recognize(file, threshold)
  const fd = new FormData()
  fd.append('file', file)
  const query = threshold != null ? `?threshold=${encodeURIComponent(threshold)}` : ''
  return request<RecognizeResult>(`/api/recognize${query}`, { method: 'POST', body: fd })
}

export const RECOMMENDED_THRESHOLD = 9.0

export function addImages(
  mode: 'existing' | 'new',
  subject: string,
  files: File[],
): Promise<AddImagesResult> {
  if (USE_MOCK) return mock.addImages(mode, subject, files)
  const fd = new FormData()
  fd.append('mode', mode)
  fd.append('subject', subject)
  for (const f of files) fd.append('files', f)
  return request<AddImagesResult>('/api/dataset/images', { method: 'POST', body: fd })
}

export function removeSubject(subject: string): Promise<RemoveSubjectResult> {
  if (USE_MOCK) return mock.removeSubject(subject)
  return request<RemoveSubjectResult>(`/api/subjects/${encodeURIComponent(subject)}`, { method: 'DELETE' })
}

// foto tambahan dilayani dari /api/images/added/, versi tiruan memakai blob URL
export function isAddedImage(src: string): boolean {
  return src.startsWith('/api/images/added/') || src.startsWith('blob:')
}

export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const MAX_FILES = 20
export const SUBJECT_RE = /^[A-Za-z0-9_-]{1,32}$/

export function validateImageFile(f: File): string | null {
  if (!['image/png', 'image/jpeg'].includes(f.type)) return `${f.name} bukan berformat PNG atau JPEG.`
  if (f.size > MAX_FILE_BYTES) return `${f.name} berukuran lebih dari 5 MB.`
  return null
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    switch (e.code) {
      case 'UPDATE_IN_PROGRESS':
        return 'Masih ada foto yang sedang diproses. Silakan kirim ulang beberapa saat lagi.'
      case 'MODEL_NOT_READY':
        return 'Aplikasi masih bersiap. Silakan coba lagi beberapa detik lagi.'
      default:
        return e.message
    }
  }
  return 'Terjadi kesalahan. Silakan muat ulang halaman.'
}

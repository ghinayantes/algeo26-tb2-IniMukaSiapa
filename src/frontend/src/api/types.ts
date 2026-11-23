export type ModelState = 'empty' | 'training' | 'ready' | 'error'

export interface ModelStatus {
  state: ModelState
  phase: string | null
  version: number
  k: number
  n_components: number | null
  build_time_s: number | null
  n_images: number
  n_subjects: number
  message: string | null
}

export interface Subject {
  id: string
  n_images: number
  images: string[]
}

export interface SubjectFace {
  subject: string
  model_version: number
  k: number
  /** data URL PNG 64×80, rata-rata bobot citra subjek yang disusun ulang dari eigenface */
  image: string
}

export interface RecognizeResult {
  status: 'recognized' | 'unknown'
  label: string | null
  distance: number
  matched_image: string | null
  k: number
  model_version: number
  elapsed_ms: number
  threshold: number | null
  /** data URL PNG 64×80 */
  processed_image?: string | null
  reconstructed_image?: string | null
}

export interface AddImagesResult {
  state: ModelState
  added: number
  subject: string
}

export interface RemoveSubjectResult {
  state: ModelState
  removed: number
  subject: string
}

export type ErrorCode =
  | 'INVALID_IMAGE'
  | 'INVALID_K'
  | 'INVALID_SUBJECT'
  | 'SUBJECT_NOT_FOUND'
  | 'SUBJECT_EXISTS'
  | 'FILE_TOO_LARGE'
  | 'MODEL_NOT_READY'
  | 'UPDATE_IN_PROGRESS'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR'
  | 'INVALID_REQUEST'

export interface ErrorBody {
  error: { code: ErrorCode; message: string }
}

export interface Eigenface {
  index: number
  image: string
  sigma: number
}

export interface EigenfacesResponse {
  model_version: number
  k: number
  mean_face: string
  eigenfaces: Eigenface[]
  singular_values: number[]
}

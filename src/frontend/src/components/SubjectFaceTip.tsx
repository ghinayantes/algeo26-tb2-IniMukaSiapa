import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { getSubjectFace } from '../api/client'
import type { SubjectFace } from '../api/types'

// disimpan per versi model, supaya kartu yang sudah pernah disorot tidak meminta ulang
const cache = new Map<string, Promise<SubjectFace>>()

function load(subject: string, version: number): Promise<SubjectFace> {
  const key = `${version}:${subject}`
  let p = cache.get(key)
  if (!p) {
    p = getSubjectFace(subject)
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return p
}

type Props = {
  tipRef: RefObject<HTMLDivElement | null>
  subject: string | null
  nImages: number
  version: number | undefined
}

export default function SubjectFaceTip({ tipRef, subject, nImages, version }: Props) {
  const [face, setFace] = useState<{ key: string; data: SubjectFace | null } | null>(null)
  const key = subject && version !== undefined ? `${version}:${subject}` : null

  useEffect(() => {
    if (!subject || version === undefined) return
    let alive = true
    const k = `${version}:${subject}`
    // jeda singkat agar kursor yang hanya melintas tidak memicu permintaan
    const t = window.setTimeout(() => {
      load(subject, version).then(
        (data) => alive && setFace({ key: k, data }),
        () => alive && setFace({ key: k, data: null }),
      )
    }, 120)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [subject, version])

  const current = face && face.key === key ? face : null

  return (
    <div ref={tipRef} className={`face-tip${subject ? ' on' : ''}`} aria-hidden="true">
      {subject && (
        <>
          <span className="face-tip-img">
            {current?.data ? (
              <img src={current.data.image} alt="" />
            ) : current ? (
              <span className="face-tip-miss">Belum tersedia</span>
            ) : (
              <span className="skeleton" />
            )}
          </span>
          <span className="face-tip-text">
            <strong>Wajah {subject} di mata sistem</strong>
            {current?.data
              ? `Sistem merangkum ${nImages} foto menjadi satu wajah ini menggunakan ${current.data.k} eigenface.`
              : current
                ? 'Sistem masih memproses foto orang ini. Wajahnya akan muncul setelah proses selesai.'
                : 'Memuat wajah…'}
          </span>
        </>
      )}
    </div>
  )
}

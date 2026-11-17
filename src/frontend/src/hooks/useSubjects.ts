import { useCallback, useEffect, useState } from 'react'
import { errorMessage, getSubjects } from '../api/client'
import type { Subject } from '../api/types'
import { useModelStatus } from './useModelStatus'

export function useSubjects() {
  const { status } = useModelStatus()
  const [subjects, setSubjects] = useState<Subject[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setSubjects(await getSubjects())
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [])

  const version = status?.version
  useEffect(() => {
    let alive = true
    getSubjects()
      .then((list) => {
        if (!alive) return
        setSubjects(list)
        setError(null)
      })
      .catch((e: unknown) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [version])

  const total = subjects?.reduce((a, s) => a + s.n_images, 0) ?? 0
  return { subjects, error, reload, total }
}

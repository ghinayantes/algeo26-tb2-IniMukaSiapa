import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, errorMessage, getModelStatus } from '../api/client'
import type { ModelStatus } from '../api/types'

interface Ctx {
  status: ModelStatus | null
  error: string | null
  refresh: () => Promise<void>
}

const ModelStatusContext = createContext<Ctx | null>(null)

export function ModelStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ModelStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const tick = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    let alive = true
    const run = async () => {
      let next: ModelStatus | null = null
      try {
        next = await getModelStatus()
        if (!alive) return
        setStatus(next)
        setError(null)
      } catch (e) {
        if (!alive) return
        setError(e instanceof ApiError ? errorMessage(e) : 'Status model belum bisa dibaca.')
      }
      const delay = next?.state === 'training' || next?.state === 'empty' ? 2000 : 10000
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(run, delay)
    }
    tick.current = run
    void run()
    return () => {
      alive = false
      window.clearTimeout(timer.current)
    }
  }, [])

  const refresh = useCallback(() => tick.current(), [])

  return (
    <ModelStatusContext.Provider value={{ status, error, refresh }}>
      {children}
    </ModelStatusContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useModelStatus(): Ctx {
  const ctx = useContext(ModelStatusContext)
  if (!ctx) throw new Error('useModelStatus harus dipakai di dalam ModelStatusProvider')
  return ctx
}

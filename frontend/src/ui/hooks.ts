import { useCallback, useEffect, useRef, useState } from 'react'
import { errorText } from './errors'

/** Load on mount and whenever `key` changes; stale answers are ignored. */
export function useLoad<T>(load: () => Promise<T>, key = '') {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const latest = useRef(load)
  latest.current = load
  const turn = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++turn.current
    setLoading(true)
    setError('')
    try {
      const value = await latest.current()
      if (mine === turn.current) setData(value)
    } catch (e) {
      if (mine === turn.current) { setData(null); setError(errorText(e)) }
    } finally {
      if (mine === turn.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    setData(null)
    void reload()
    return () => { turn.current++ }
  }, [key, reload])

  return { data, error, loading, reload }
}

/** Run one change at a time and keep its failure message next to the control that caused it. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function run(operation: () => Promise<unknown>, success = ''): Promise<boolean> {
    setBusy(true)
    setError('')
    setDone('')
    try {
      await operation()
      setDone(success)
      return true
    } catch (e) {
      setError(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, done, run, clear: () => { setError(''); setDone('') } }
}

import { useCallback, useState } from 'react'

/**
 * Small per-browser lists the server does not keep: the conversations someone starred, and how they rated an answer.
 * Both stay on this device only; nothing here is sent anywhere.
 */
function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the choice lasts for this visit only */
  }
}

/** Starred conversations, per person. */
export function useFavourites(userId: string | null) {
  const key = `ai-platform.favourites.${userId ?? 'anon'}`
  // the person becomes known after the first render, so the list follows the key rather than the first read
  const [saved, setSaved] = useState(() => ({ key, ids: read<string[]>(key, []) }))
  const ids = saved.key === key ? saved.ids : read<string[]>(key, [])
  const save = useCallback((next: string[]) => { setSaved({ key, ids: next }); write(key, next) }, [key])
  const toggle = useCallback((id: string) => save(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]), [ids, save])
  const add = useCallback((id: string) => { if (!ids.includes(id)) save([...ids, id]) }, [ids, save])
  return { ids, toggle, add }
}

export type Vote = 'up' | 'down'
const VOTES = 'ai-platform.votes'

/** How this person rated one answer, keyed by the request that produced it. */
export function useVote(requestId: string) {
  const [vote, setVote] = useState<Vote | null>(() => read<Record<string, Vote>>(VOTES, {})[requestId] ?? null)
  const choose = useCallback((v: Vote) => {
    const all = read<Record<string, Vote>>(VOTES, {})
    const next = all[requestId] === v ? null : v
    if (next) all[requestId] = next
    else delete all[requestId]
    write(VOTES, all)
    setVote(next)
    return next
  }, [requestId])
  return { vote, choose }
}

import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'
const KEY = 'ai-platform.theme'
const listeners = new Set<() => void>()

/** The saved choice wins; with none saved the original dark look is used. */
export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try { localStorage.setItem(KEY, theme) } catch { /* storage blocked: the choice lasts until reload */ }
  listeners.forEach((l) => l())
}

/** The landing page keeps the visitor's choice (dark unless they picked light); every other page is light. */
export const LANDING_FREE = /^\/(login|app|admin|department|account)(\/|$)/
export function savedTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}
/** Show a theme without saving it as the visitor's choice. */
export function showTheme(theme: Theme) {
  if (currentTheme() === theme) return
  document.documentElement.dataset.theme = theme
  listeners.forEach((l) => l())
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb) } },
    currentTheme,
    () => 'dark',
  )
}

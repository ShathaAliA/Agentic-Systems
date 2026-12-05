import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

interface Tip { text: string; x: number; y: number; below: boolean }

const DELAY = 450

/**
 * Glass tooltips for every element with a `title`, in place of the browser's grey box.
 * The first time an element is pointed at or focused, its `title` moves to `data-tip` (so the native box never
 * shows); an element that had no other accessible name keeps the text as its `aria-label`.
 */
export default function Tips() {
  const [tip, setTip] = useState<Tip | null>(null)

  useEffect(() => {
    let timer = 0
    let current: HTMLElement | null = null

    function adopt(el: HTMLElement) {
      const title = el.getAttribute('title')
      if (!title) return
      el.setAttribute('data-tip', title)
      el.removeAttribute('title')
      if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.textContent?.trim()) el.setAttribute('aria-label', title)
    }
    function target(node: EventTarget | null) {
      const el = node instanceof Element ? node.closest<HTMLElement>('[title], [data-tip]') : null
      if (el) adopt(el)
      return el
    }
    function show(el: HTMLElement) {
      const text = el.getAttribute('data-tip')
      if (!text) return
      const r = el.getBoundingClientRect()
      const below = r.top < 56
      setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below })
    }
    function enter(e: Event) {
      const el = target(e.target)
      if (el === current) return
      current = el
      window.clearTimeout(timer)
      setTip(null)
      if (el) timer = window.setTimeout(() => show(el), e.type === 'focusin' ? 0 : DELAY)
    }
    function leave(e: Event) {
      const to = (e as MouseEvent).relatedTarget
      if (current && to instanceof Node && current.contains(to)) return
      current = null
      window.clearTimeout(timer)
      setTip(null)
    }
    function hide() { current = null; window.clearTimeout(timer); setTip(null) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }

    document.addEventListener('mouseover', enter)
    document.addEventListener('focusin', enter)
    document.addEventListener('mouseout', leave)
    document.addEventListener('focusout', leave)
    document.addEventListener('pointerdown', hide)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', hide, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mouseover', enter)
      document.removeEventListener('focusin', enter)
      document.removeEventListener('mouseout', leave)
      document.removeEventListener('focusout', leave)
      document.removeEventListener('pointerdown', hide)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', hide, true)
    }
  }, [])

  if (!tip) return null
  return createPortal(
    <div className={`tip${tip.below ? ' tip--below' : ''}`} role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>,
    document.body,
  )
}

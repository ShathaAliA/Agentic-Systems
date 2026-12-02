import { useId, useState, type ReactNode } from 'react'

/** One screen, several short views: keeps a busy page to one subject at a time. */
export default function Tabs({ label, tabs }: { label: string; tabs: { name: string; content: () => ReactNode }[] }) {
  const [active, setActive] = useState(0)
  const id = useId()
  return (
    <div className="ad-tabs">
      <div className="ad-tabs__list" role="tablist" aria-label={label}>
        {tabs.map((t, i) => (
          <button key={t.name} type="button" role="tab" id={`${id}-tab-${i}`} aria-selected={i === active} aria-controls={`${id}-panel`}
            tabIndex={i === active ? 0 : -1} className="ad-tabs__tab"
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              // right-to-left: the left arrow moves forward
              const step = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0
              if (!step) return
              const next = (i + step + tabs.length) % tabs.length
              setActive(next)
              document.getElementById(`${id}-tab-${next}`)?.focus()
            }}>
            {t.name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="ad-tabs__panel" key={active}>
        {tabs[active].content()}
      </div>
    </div>
  )
}

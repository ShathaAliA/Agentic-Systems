import type { ReactNode } from 'react'

/** Line icons for the rail and the side navigation: 24px grid, 1.7 stroke. */
const PATHS = {
  chat: 'M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4A8 8 0 1 1 20 12z',
  home: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z',
  admin: 'M12 3.5 19 6v5.5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z M9 12l2 2 4-4',
  department: 'M4 8.5h16V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z M9 8.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2.5 M4 13h16',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20c1.2-3.4 4-5 7.5-5s6.3 1.6 7.5 5',
  chart: 'M4 16.5 9 11l3.5 3.5L20 6.5 M15 6.5h5v5',
  users: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M3 19.5c.8-3 3-4.500 6-4.500s5.2 1.5 6 4.5 M16 5a3.2 3.2 0 0 1 0 6.2 M17.500 15.300c1.9.600 3.100 2 3.500 4.200',
  building: 'M5 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15 M15 10h3a1 1 0 0 1 1 1v9 M3 20h18 M8.500 8h3 M8.500 12h3 M8.500 16h3',
  key: 'M14.500 14a5 5 0 1 0-4.600-3L4 17v3h3.500v-2.500H10V15l1.200-1.200a5 5 0 0 0 3.300.200z M16 8h.01',
  gauge: 'M4.500 17a8.500 8.500 0 1 1 15 0 M12 14l4-4',
  swap: 'M5 8h13l-3-3 M19 16H6l3 3',
  folder: 'M3.5 7.5A1.5 1.5 0 0 1 5 6h4.2l2 2H19a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17z M3.5 11.5h17',
  upload: 'M12 16V4.500 M7.500 9 12 4.500 16.500 9 M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3',
  file: 'M6 3.500h8l4 4V20a.500.500 0 0 1-.500.500h-11A.500.500 0 0 1 6 20z M14 3.500v4h4 M9 12h6 M9 16h6',
  inbox: 'M3.500 13.500 6 6a2 2 0 0 1 1.900-1.400h8.200A2 2 0 0 1 18 6l2.500 7.500V18a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 18z M3.500 13.500H9a3 3 0 0 0 6 0h5.500',
  requests: 'M7.500 11.500a2.750 2.750 0 1 0 0-5.500 2.750 2.750 0 0 0 0 5.500z M2.500 19.500c.600-2.900 2.600-4.500 5-4.500s4.400 1.600 5 4.500z M11 5.500h8.500A1.500 1.500 0 0 1 21 7v7.500a1.500 1.500 0 0 1-1.500 1.500H12.500 M14.500 9h1.500 M18 9h.5 M14.500 12h4',
  wallet: 'M4 7.500A1.500 1.500 0 0 1 5.500 6H18v3 M4 7.500V18a1 1 0 0 0 1 1h15V9H5.500A1.500 1.500 0 0 1 4 7.500z M16 14h.01',
  logout: 'M10 4.500H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h4 M15 8l-4 4 4 4 M11 12h9',
} as const

export type IconName = keyof typeof PATHS

/** Icons drawn with a heavier line than the set's 1.7. */
const STROKE: Partial<Record<IconName, number>> = { requests: 2.2 }

/**
 * The rail's three main icons are drawn rather than stroked: a sticker-style home, two speech bubbles for the chat,
 * and a person among three soft shapes for the account. All take their colour from `currentColor`.
 */
const DRAWN: Partial<Record<IconName, ReactNode>> = {
  home: (
    <>
      <path d="M4.6 11.6c-1.100-.700-.800-2.300.400-2.800l6-3.400a2 2 0 0 1 2 0l6 3.400c1.200.500 1.500 2.100.400 2.800l-.900.500V17a3 3 0 0 1-3 3H8.500a3 3 0 0 1-3-3v-4.900z"
        fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M8.600 10.600 12 8.700l3.400 1.900" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.500 20v-2.600a1.500 1.500 0 0 1 3 0V20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M15.300 6.800l1.300.700" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="1.1" strokeLinecap="round" />
    </>
  ),
  chat: (
    <>
      <mask id="icon-chat-cut">
        <rect width="24" height="24" fill="#fff" />
        <path d="M6.500 3.600h7a3.900 3.900 0 0 1 3.900 3.900v3.400a3.900 3.900 0 0 1-3.900 3.900H9.600l-5.200 3.400 1.300-3.900a3.900 3.900 0 0 1-3.100-3.400V7.500a3.900 3.900 0 0 1 3.900-3.900z" fill="#000" />
      </mask>
      <path mask="url(#icon-chat-cut)" d="M13 8.600h4.600a3.400 3.400 0 0 1 3.400 3.400v2.700a3.400 3.400 0 0 1-2.400 3.300l1.100 2.900-4.300-2.800H13a3.400 3.400 0 0 1-3.400-3.400v-2.700A3.400 3.400 0 0 1 13 8.600z" fill="currentColor" />
      <path d="M6.500 4.500h7a3 3 0 0 1 3 3v3.400a3 3 0 0 1-3 3H9.300l-4 2.600.900-2.800a3 3 0 0 1-2.700-3V7.500a3 3 0 0 1 3-3z"
        fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="7" cy="9.200" r="1" fill="currentColor" /><circle cx="10" cy="9.200" r="1" fill="currentColor" /><circle cx="13" cy="9.200" r="1" fill="currentColor" />
    </>
  ),
  account: (
    <>
      <ellipse cx="12" cy="3.900" rx="4.200" ry="2.300" fill="currentColor" fillOpacity="0.4" />
      <ellipse cx="3.800" cy="12" rx="2.300" ry="4.200" fill="currentColor" fillOpacity="0.4" />
      <ellipse cx="20.200" cy="12" rx="2.300" ry="4.200" fill="currentColor" fillOpacity="0.4" />
      <circle cx="12" cy="11" r="3.300" fill="currentColor" />
      <ellipse cx="12" cy="19" rx="5" ry="2.800" fill="currentColor" />
    </>
  ),
}

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const drawn = DRAWN[name]
  if (drawn) return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">{drawn}</svg>
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={STROKE[name] ?? 1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  )
}

export function Mark() {
  return (
    <svg viewBox="0 0 34 34" width="32" height="32" aria-hidden="true">
      <rect x="1" y="1" width="32" height="32" rx="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M9 22V12l8 6 8-6v10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

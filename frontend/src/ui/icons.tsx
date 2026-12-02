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
  file: 'M6 3.500h8l4 4V20a.500.500 0 0 1-.500.500h-11A.500.500 0 0 1 6 20z M14 3.500v4h4 M9 12h6 M9 16h6',
  inbox: 'M3.500 13.500 6 6a2 2 0 0 1 1.900-1.400h8.200A2 2 0 0 1 18 6l2.500 7.500V18a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 18z M3.500 13.500H9a3 3 0 0 0 6 0h5.500',
  wallet: 'M4 7.500A1.500 1.500 0 0 1 5.500 6H18v3 M4 7.500V18a1 1 0 0 0 1 1h15V9H5.500A1.500 1.500 0 0 1 4 7.500z M16 14h.01',
  logout: 'M10 4.500H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h4 M15 8l-4 4 4 4 M11 12h9',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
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

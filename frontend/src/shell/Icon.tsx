import { ReactNode } from 'react'
import type { IconName } from './nav'

/** Line icons (24 × 24, currentColor) for navigation and header - purely decorative, the text always carries the meaning. */
const PATHS: Record<IconName, ReactNode> = {
  home: <path d="M3.5 10.5 12 3.5l8.5 7V20a.5.5 0 0 1-.5.5h-5v-6h-6v6H4a.5.5 0 0 1-.5-.5z" />,
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><rect x="13.5" y="13.5" width="7" height="7" rx="1" /></>,
  trend: <><path d="M3.5 17.5 9 12l4 4 7.5-8" /><path d="M15 8h5.5v5.5" /></>,
  slides: <><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M12 16v4M8 20h8" /></>,
  radar: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12 18 6" /><circle cx="15.5" cy="14.5" r="1" fill="currentColor" stroke="none" /></>,
  layers: <><path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z" /><path d="m3.5 12 8.5 4.5 8.5-4.5" /><path d="m3.5 16 8.5 4.5 8.5-4.5" /></>,
  flag: <><path d="M5 21V4" /><path d="M5 4.5h11l-2 3.5 2 3.5H5" /></>,
  server: <><rect x="3.5" y="4" width="17" height="6.5" rx="1.5" /><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.5" /><path d="M7 7.25h.01M7 16.75h.01" /></>,
  network: <><circle cx="12" cy="5" r="2.2" /><circle cx="5" cy="18.5" r="2.2" /><circle cx="19" cy="18.5" r="2.2" /><path d="M10.9 6.9 6.1 16.6M13.1 6.9l4.8 9.7M7.2 18.5h9.6" /></>,
  shield: <><path d="M12 3.5 19.5 6v5.5c0 4.6-3.2 7.9-7.5 9-4.3-1.1-7.5-4.4-7.5-9V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></>,
  checklist: <><path d="M10 6.5h10M10 12h10M10 17.5h10" /><path d="m3.5 6.5 1.5 1.5 2.5-3M3.5 12l1.5 1.5 2.5-3M3.5 17.5 5 19l2.5-3" /></>,
  box: <><path d="M20.5 7.5 12 3 3.5 7.5v9L12 21l8.5-4.5z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.8-4.8" /></>,
  play: <path d="M7.5 4.5v15l12-7.5z" />,
  menu: <path d="M4 6.5h16M4 12h16M4 17.5h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  left: <path d="M19 12H5m6-6.5L4.5 12l6.5 6.5" />,
  right: <path d="M5 12h14m-6-6.5 6.5 6.5-6.5 6.5" />,
  external: <><path d="M14 4h6v6M20 4l-8.5 8.5" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  download: <><path d="M12 4v11m-5-5 5 5 5-5" /><path d="M4.5 19.5h15" /></>,
  section: <><path d="M4 6h16M4 12h10M4 18h13" /></>,
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" />,
  apps: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><path d="M16.75 13.5v6.5M13.5 16.75H20" /></>,
}

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className ? `icon ${className}` : 'icon'} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  )
}

/** Brand mark like the favicon: four tiles in the status colors. */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="6" fill="#13294b" />
      <rect x="6" y="6" width="9" height="9" rx="1.5" fill="#d03b3b" />
      <rect x="17" y="6" width="9" height="9" rx="1.5" fill="#fab219" />
      <rect x="6" y="17" width="9" height="9" rx="1.5" fill="#fab219" />
      <rect x="17" y="17" width="9" height="9" rx="1.5" fill="#0ca30c" />
    </svg>
  )
}

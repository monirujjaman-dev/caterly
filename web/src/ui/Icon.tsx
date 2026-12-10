/*
 * Authored outline icons, 24 × 24 grid, 1.75 stroke, round caps. Drawn for Caterly because the
 * icon library is not chosen yet (needs an ADR). Decorative by default: the adjacent text
 * carries the meaning, so icons are aria-hidden.
 */
const PATHS = {
  plate: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4.5" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  checkCircle: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16.5 9.5" /></>,
  userCheck: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M15.5 11l2 2 3.5-3.5" /></>,
  sparkle: <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5zM18.5 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z" />,
  slash: <><circle cx="12" cy="12" r="8.5" /><path d="M6 18L18 6" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8.5 10.5V7.5a3.5 3.5 0 017 0v3" /></>,
  calendarX: <><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M10 13.5l4 4M14 13.5l-4 4" /></>,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.8v.2" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  alert: <><path d="M12 4l9 16H3l9-16z" /><path d="M12 10v4.5M12 17.3v.2" /></>,
  chevronLeft: <path d="M14.5 6l-6 6 6 6" />,
  chevronRight: <path d="M9.5 6l6 6-6 6" />,
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  users: <><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" /><path d="M16 5.2a3.5 3.5 0 010 6.6M18.5 14c1.9.9 3 2.9 3 6" /></>,
  pot: <><path d="M4 11h16v3.5a5.5 5.5 0 01-5.5 5.5h-5A5.5 5.5 0 014 14.5V11z" /><path d="M2 11h20M9 7.5c0-1 .8-1.5.8-2.5M13 7.5c0-1 .8-1.5.8-2.5" /></>,
  receipt: <><path d="M6 3.5h12V21l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5V3.5z" /><path d="M9 8h6M9 11.5h6M9 15h3.5" /></>,
  clipboard: <><rect x="5" y="4.5" width="14" height="16" rx="2" /><path d="M9 4.5V3.5h6v1M8.5 10h7M8.5 13.5h7M8.5 17h4" /></>,
  truck: <><path d="M3 6.5h11v10H3zM14 9.5h4l3 3.5v3.5h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  upload: <path d="M12 15.5V4.5M7.5 9L12 4.5 16.5 9M4.5 15v3.5a2 2 0 002 2h11a2 2 0 002-2V15" />,
  history: <><path d="M4 12a8 8 0 102.4-5.7L4 8.5" /><path d="M4 4.5v4h4M12 8v4.5l3 1.8" /></>,
  building: <><path d="M5 20.5V5l8-2v17.5M13 8.5l6 2v10M3 20.5h18" /><path d="M8.5 8v.5M8.5 11.5v.5M8.5 15v.5M16 13v.5M16 16.5v.5" /></>,
  swap: <path d="M7 4.5L3.5 8 7 11.5M3.5 8h13M17 12.5l3.5 3.5-3.5 3.5M20.5 16h-13" />,
  forward: <path d="M4 6.5l7 5.5-7 5.5V6.5zM12.5 6.5l7 5.5-7 5.5V6.5z" />,
  reset: <><path d="M4.5 12a7.5 7.5 0 107.5-7.5H8" /><path d="M10.5 1.5L7.5 4.5l3 3" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15l1.5-2z" /><path d="M10 20.5a2 2 0 004 0" /></>,
  book: <><path d="M5 4.5h10.5a3 3 0 013 3v13H8a3 3 0 01-3-3v-13z" /><path d="M5 17.5a3 3 0 013-3h10.5" /></>,
  wallet: <><rect x="3.5" y="6" width="17" height="13" rx="2" /><path d="M3.5 9.5h17M15.5 14h2" /></>,
  scale: <><path d="M12 4v16M6 20h12M5 7.5h14" /><path d="M5 7.5L2.5 13a2.5 2.5 0 005 0L5 7.5zM19 7.5L16.5 13a2.5 2.5 0 005 0L19 7.5z" /></>,
  flag: <path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11" />,
  minusCircle: <><circle cx="12" cy="12" r="9" /><path d="M8 12h8" /></>,
  ellipsis: <path d="M6 12h.01M12 12h.01M18 12h.01" />,
  external: <path d="M14 4.5h5.5V10M19.5 4.5L11 13M17 14v4.5a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 014 18.5v-10A1.5 1.5 0 015.5 7H10" />,
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className, label }: { name: IconName; size?: number | undefined; className?: string | undefined; label?: string | undefined }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

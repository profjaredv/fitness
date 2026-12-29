import type { Status } from '@/lib/scoring'
import type { DayState } from '@/server/weeks'

function Svg({ children, className = 'size-5' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const nav = {
  Today: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>,
  Board: <path d="M5 20v-7M12 20V4M19 20v-10" />,
  Log: <path d="M12 5v14M5 12h14" />,
  Plan: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  Me: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20c1.3-3.6 4-5 7.5-5s6.200 1.400 7.500 5" /></>,
}

export function NavIcon({ name, className }: { name: keyof typeof nav; className?: string }) {
  return <Svg className={className}>{nav[name]}</Svg>
}

const status: Record<Status, React.ReactNode> = {
  Done: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  'On pace': <path d="M4 12h15M13 6l6 6-6 6" />,
  Behind: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  Paused: <path d="M9 6v12M15 6v12" />,
}

export function StatusLabel({ status: value }: { status: Status }) {
  return (
    <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap">
      <Svg className="size-4">{status[value]}</Svg>
      {value}
    </span>
  )
}

export function Verified({ className }: { className?: string }) {
  return <Svg className={className}><circle cx="12" cy="12" r="9.5" /><path d="m7.5 12.500 3 3 6-6.500" /></Svg>
}

export function DayMark({ state, className = 'size-5' }: { state: DayState; className?: string }) {
  if (state === 'done') return <Svg className={className}><path d="m5 12.500 4.500 4.500L19 7.500" strokeWidth={3.500} /></Svg>
  if (state === 'reported') return <Svg className={className}><path d="M8 8.500a4 4 0 1 1 5.500 3.700c-1 .5-1.500 1.100-1.500 2.300M12 18.500v.1" /></Svg>
  if (state === 'missed') return <Svg className={className}><path d="m7 7 10 10M17 7 7 17" /></Svg>
  if (state === 'planned') return <Svg className={className}><circle cx="12" cy="12" r="6" /></Svg>
  if (state === 'excused') return <Svg className={className}><path d="M9.500 8v8M14.500 8v8" /></Svg>
  return <Svg className={className}><circle cx="12" cy="12" r="1" /></Svg>
}

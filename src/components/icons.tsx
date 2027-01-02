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
  Me: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20c1.3-3.6 4-5 7.5-5s6.2 1.4 7.5 5" /></>,
}

export function NavIcon({ name, className }: { name: keyof typeof nav; className?: string }) {
  return <Svg className={className}>{nav[name]}</Svg>
}

const status: Record<Status, React.ReactNode> = {
  Done: <path d="m5 12.5 4.5 4.500L19 7.5" />,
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

const kindMarks = {
  tonal: <path d="M3 9.5v5M6.5 7v10M17.5 7v10M21 9.5v5M6.5 12h11" />,
  run: <><circle cx="14.5" cy="4.5" r="1.8" /><path d="m7 9.5 3.5-2 3.5 2-2.5 4.5 3.5 2.500V21M11.5 14 9.5 17H5.5M14 9.5l2 2.500h3" /></>,
  stretch: <><circle cx="13.2" cy="15.5" r="1.8" /><path d="M4 20 9.500 6.500 20 20M9.500 6.500 9 20" /></>,
  other: <path d="M3 12h4l2.5-6 4.5 12 2.5-6H21" />,
}
const kindNames = { tonal: 'Tonal', run: 'Run', stretch: 'Stretch', other: 'Other' }

export function KindIcon({ kind }: { kind: keyof typeof kindMarks }) {
  return <><Svg className="size-5">{kindMarks[kind]}</Svg><span className="sr-only">{kindNames[kind]}: </span></>
}

const awardMarks = {
  streak: <path d="M12 3c1 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.2 1-3.7 2.3-5 .3 1.5 1 2.3 1.9 2.800C10.3 8.5 10.8 5.5 12 3z" />,
  wins: <path d="M4 18.5 2.8 8l5 3.500L12 4.500l4.2 7 5-3.500L20 18.500z" />,
  perfect: <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.900L12 16.900l-5.2 2.8 1-5.900L3.5 9.700l5.9-.8z" />,
  pounds: kindMarks.tonal,
  miles: kindMarks.run,
  minutes: <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.500v4l2.500 1.500M9.500 2.500h5" /></>,
  easy: <path d="M4 15.500h16M6 15.500a6 6 0 0 1 12 0M12 5V3M19 8l1.500-1.500M5 8 3.500 6.500M7 19.500h10" />,
}

export function AwardIcon({ name, className = 'size-4' }: { name: keyof typeof awardMarks; className?: string }) {
  return <Svg className={className}>{awardMarks[name]}</Svg>
}

export function Verified({ className }: { className?: string }) {
  return <Svg className={className}><circle cx="12" cy="12" r="9.5" /><path d="m7.5 12.5 3 3 6-6.5" /></Svg>
}

export function DayMark({ state, className = 'size-5' }: { state: DayState; className?: string }) {
  if (state === 'done') return <Svg className={className}><path d="m5 12.5 4.5 4.500L19 7.5" strokeWidth={3.5} /></Svg>
  if (state === 'reported') return <Svg className={className}><path d="M8 8.500a4 4 0 1 1 5.5 3.700c-1 .5-1.5 1.1-1.5 2.300M12 18.500v.1" /></Svg>
  if (state === 'missed') return <Svg className={className}><path d="m7 7 10 10M17 7 7 17" /></Svg>
  if (state === 'planned') return <Svg className={className}><circle cx="12" cy="12" r="6" /></Svg>
  if (state === 'excused') return <Svg className={className}><path d="M9.5 8v8M14.5 8v8" /></Svg>
  return <Svg className={className}><circle cx="12" cy="12" r="1" /></Svg>
}

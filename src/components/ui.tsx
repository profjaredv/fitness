import { RouteLines } from './route-lines'

// Shared styles. Controls are at least 48 px tall, and form text is at least 16 px so that iPhones do not zoom.

const control = 'min-h-12 rounded-lg font-bold'
export const primary = `${control} press inline-flex min-h-14 w-full items-center justify-center bg-accent px-5 text-xl text-on-accent`
export const secondary = `${control} press inline-flex items-center justify-center border-2 border-line bg-surface px-4 text-ink`
export const input = 'block min-h-12 w-full min-w-0 rounded-lg border-2 border-muted bg-surface px-3 text-base font-semibold text-ink'
export const chip = `${control} press grid cursor-pointer place-items-center border-2 border-line bg-surface px-2 text-center has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink`

/** Every screen: a dark masthead with a route map, and the first card overlapping it. */
export function Page({
  title, intro, nav, wide = false, aside, children,
}: {
  title: string
  intro?: React.ReactNode
  /** Sits inside the masthead. */
  nav?: React.ReactNode
  /** Next to the title. */
  aside?: React.ReactNode
  wide?: boolean
  children: React.ReactNode
}) {
  const width = wide ? 'max-w-[80rem] desk:px-8' : 'max-w-2xl'
  return (
    <>
      <header className="masthead pt-[calc(env(safe-area-inset-top)+1rem)] pb-16 desk:pt-8">
        <RouteLines />
        <div className={`relative mx-auto px-4 md:px-6 ${width} ${wide ? 'md:flex md:items-end md:justify-between' : ''}`}>
          {/* The messages button sits in the top right corner. */}
          <div className="flex items-end justify-between gap-4 pr-14">
            <div className="min-w-0">
              <h1 className="font-display text-6xl leading-[0.9] break-words uppercase">{title}</h1>
              {intro && <p className="mt-2 font-semibold">{intro}</p>}
            </div>
            {aside}
          </div>
          {nav && <div className="mt-4 md:mt-0">{nav}</div>}
        </div>
      </header>
      <div className={`relative mx-auto -mt-11 space-y-3 px-4 md:px-6 ${width}`}>{children}</div>
    </>
  )
}

export const panel = 'rounded-[var(--round)] bg-surface'

export function Card({ title, aside, children }: { title?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`${panel} p-4`}>
      {title && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 font-display text-3xl leading-tight">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block font-bold">{label}</span>
      {children}
    </label>
  )
}

export const kindLabels = { tonal: 'Tonal', run: 'Run', stretch: 'Stretch', other: 'Other' } as const
export const kinds = Object.entries(kindLabels) as [keyof typeof kindLabels, string][]

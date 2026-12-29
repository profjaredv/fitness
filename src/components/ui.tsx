// Shared styles. Controls are at least 48 px tall, and form text is at least 16 px so that iPhones do not zoom.

const control = 'min-h-12 rounded-xl font-semibold'
export const primary = `${control} inline-flex w-full items-center justify-center bg-accent px-5 text-lg text-on-accent hover:brightness-95`
export const secondary = `${control} inline-flex items-center justify-center border-2 border-me px-4 text-me hover:bg-quiet`
export const input = 'block min-h-12 w-full min-w-0 rounded-xl border border-muted bg-surface px-3 text-base text-ink'
export const chip = `${control} grid cursor-pointer place-items-center border-2 border-line px-2 text-center has-checked:border-me-solid has-checked:bg-me-solid has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink`

/** Every screen: a band in the signed-in person's color, with the first card overlapping it. */
export function Page({
  title, intro, nav, wide = false, children,
}: {
  title: string
  intro?: React.ReactNode
  /** Sits inside the band. */
  nav?: React.ReactNode
  wide?: boolean
  children: React.ReactNode
}) {
  const width = wide ? 'max-w-[80rem] desk:px-8' : 'max-w-2xl'
  return (
    <>
      <header className="band pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-16 desk:pt-8">
        <div className={`mx-auto px-4 md:px-6 ${width} ${wide ? 'md:flex md:items-end md:justify-between' : ''}`}>
          <div>
            <h1 className="font-display text-5xl leading-none font-extrabold break-words">{title}</h1>
            {intro && <p className="mt-1.5">{intro}</p>}
          </div>
          {nav && <div className="mt-4 md:mt-3">{nav}</div>}
        </div>
      </header>
      <div className={`mx-auto -mt-11 space-y-4 px-4 md:px-6 ${width}`}>{children}</div>
    </>
  )
}

export function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[var(--round)] bg-surface p-4">
      {title && <h2 className="mb-3 font-display text-2xl leading-tight font-bold">{title}</h2>}
      {children}
    </section>
  )
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
    </label>
  )
}

export const kindLabels = { tonal: 'Tonal', run: 'Run', other: 'Other' } as const
export const kinds = Object.entries(kindLabels) as [keyof typeof kindLabels, string][]

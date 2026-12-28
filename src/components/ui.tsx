// Shared styles. Controls are at least 48 px tall, and form text is at least 16 px so that iPhones do not zoom.

const control = 'min-h-12 rounded-xl font-semibold'
export const primary = `${control} inline-flex w-full items-center justify-center bg-ink px-5 text-lg text-ground hover:opacity-90`
export const secondary = `${control} inline-flex items-center justify-center border-2 border-ink px-4 text-ink hover:bg-quiet`
export const input = 'block min-h-12 w-full min-w-0 rounded-xl border border-muted bg-surface px-3 text-base text-ink'
export const chip = `${control} grid cursor-pointer place-items-center border-2 border-line px-2 text-center has-checked:border-ink has-checked:bg-ink has-checked:text-ground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink`

export function Page({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-5 md:px-6 desk:pt-8">
      <h1 className="font-display text-5xl leading-none font-extrabold">{title}</h1>
      {intro && <p className="mt-1.5 text-muted">{intro}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </div>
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

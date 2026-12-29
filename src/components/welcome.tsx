import Link from 'next/link'

/** The full-color screen for people who are not signed in. */
export function Welcome({ children }: { children: React.ReactNode }) {
  return (
    <main className="band relative flex min-h-dvh flex-col justify-end overflow-hidden px-4 pt-[env(safe-area-inset-top)] pb-[calc(2rem+env(safe-area-inset-bottom))] md:justify-center">
      <div className="mx-auto w-full max-w-md">
        <div aria-hidden="true" className="mb-6 grid grid-cols-7 gap-1.5">
          {[1, 1, 0, 1, 0, 1, 1].map((on, i) => (
            <span key={i} className={`aspect-[4/5] rounded-lg ${on ? 'bg-accent' : 'border-2 border-white/50'}`} />
          ))}
        </div>
        <h1 className="mb-6 font-display text-5xl leading-none font-extrabold">Family Training Board</h1>
        <div className="text-ink">{children}</div>
        <p className="mt-5">
          A private board where our family shares workout plans and progress.{' '}
          <Link href="/privacy" className="inline-block py-3 font-semibold underline">Privacy</Link>
        </p>
      </div>
    </main>
  )
}

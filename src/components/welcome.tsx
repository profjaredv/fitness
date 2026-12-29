import Link from 'next/link'
import { RouteLines } from './route-lines'

/** The full screen for people who are not signed in. */
export function Welcome({ children }: { children: React.ReactNode }) {
  return (
    <main className="masthead flex min-h-dvh flex-col justify-end px-4 pt-[env(safe-area-inset-top)] md:justify-center">
      <RouteLines className="absolute inset-x-0 top-0 h-72 w-full md:h-full" />
      <div className="relative mx-auto w-full max-w-md pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <h1 className="mb-6 font-display text-8xl leading-[0.82] uppercase max-[22rem]:text-7xl">Family Training Board</h1>
        <div className="text-ink">{children}</div>
        <p className="mt-5">
          A private board where our family shares workout plans and progress.{' '}
          <Link href="/privacy" className="inline-block py-3 font-bold underline">Privacy</Link>
        </p>
      </div>
    </main>
  )
}

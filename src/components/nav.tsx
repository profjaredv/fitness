'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { NavIcon } from './icons'

const items = [
  { name: 'Today', href: '/today' },
  { name: 'Board', href: '/board' },
  { name: 'Log', href: '/log' },
  { name: 'Plan', href: '/plan' },
  { name: 'Me', href: '/me' },
] as const

/** A bottom bar on phones and tablets, and a left sidebar from 1,200 px. */
export function Nav() {
  const path = usePathname()
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] desk:sticky desk:inset-auto desk:top-0 desk:h-dvh desk:w-52 desk:shrink-0 desk:border-t-0 desk:border-r desk:px-3 desk:pt-8"
    >
      <p className="mb-6 hidden px-3 font-display text-2xl leading-none font-extrabold text-me desk:block">
        Family Training Board
      </p>
      <ul className="mx-auto grid h-18 max-w-xl grid-cols-5 desk:flex desk:h-auto desk:flex-col desk:gap-1">
        {items.map(({ name, href }) => {
          const current = path === href || path.startsWith(`${href}/`)
          const isLog = name === 'Log'
          return (
            <li key={name} className="relative">
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={`flex h-full min-h-12 flex-col items-center justify-end gap-0.5 rounded-[min(var(--round),0.75rem)] pb-2 text-sm desk:flex-row desk:justify-start desk:gap-3 desk:px-3 desk:py-0 desk:text-base ${
                  current ? 'font-bold text-me desk:bg-quiet' : 'font-medium text-muted hover:text-ink'
                }`}
              >
                {isLog ? (
                  <span className="absolute -top-5 grid size-15 place-items-center rounded-full bg-accent text-on-accent ring-4 ring-surface desk:static desk:size-6 desk:ring-0">
                    <NavIcon name={name} className="size-7 desk:size-4" />
                  </span>
                ) : (
                  <NavIcon name={name} className="size-6" />
                )}
                {name}
                {current && !isLog && (
                  <span className="absolute top-0 h-1 w-8 rounded-b-full bg-me desk:hidden" aria-hidden="true" />
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

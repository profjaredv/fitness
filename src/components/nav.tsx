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
      className="fixed inset-x-0 bottom-0 z-40 bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] border-t border-line desk:sticky desk:inset-auto desk:top-0 desk:h-dvh desk:w-56 desk:shrink-0 desk:border-t-0 desk:border-r desk:px-3 desk:pt-8"
    >
      <p className="mb-6 hidden px-3 font-display text-3xl leading-[0.9] uppercase desk:block">Family Training Board</p>
      <ul className="mx-auto grid h-18 max-w-xl grid-cols-5 desk:flex desk:h-auto desk:flex-col desk:gap-1">
        {items.map(({ name, href }) => {
          const current = path === href || path.startsWith(`${href}/`)
          const isLog = name === 'Log'
          return (
            <li key={name} className="relative">
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={`flex h-full min-h-12 flex-col items-center justify-end gap-0.5 rounded-lg pb-2 text-sm font-bold desk:flex-row desk:justify-start desk:gap-3 desk:px-2 desk:py-1.5 desk:text-lg ${
                  current ? 'text-ink desk:bg-quiet' : 'text-muted hover:text-ink'
                }`}
              >
                <span
                  className={
                    isLog
                      ? 'press absolute -top-5 grid size-16 place-items-center rounded-full bg-accent text-on-accent ring-6 ring-surface desk:static desk:size-9 desk:rounded-lg desk:ring-0'
                      : 'grid place-items-center desk:size-9'
                  }
                >
                  <NavIcon name={name} className={isLog ? 'size-8 desk:size-6' : 'size-7 desk:size-6'} />
                </span>
                {current && !isLog && <span aria-hidden="true" className="absolute top-0 left-1/2 h-1 w-10 -translate-x-1/2 bg-accent desk:hidden" />}
                {name}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

import { setLook } from '@/app/actions'
import type { Look } from '@/lib/look'

const looks = [
  { value: 'lanes', label: '1. Lanes' },
  { value: 'calendar', label: '2. Calendar' },
]

/** Temporary: remove after Jared chooses a design. */
export function LookSwitch({ look }: { look: Look }) {
  return (
    <form action={setLook} className="flex flex-wrap items-center gap-2" aria-label="Compare designs">
      {looks.map(({ value, label }) => (
        <button
          key={value}
          name="look"
          value={value}
          aria-pressed={look === value}
          className={`min-h-12 flex-1 rounded-[min(var(--round),0.75rem)] border-2 border-ink px-4 font-semibold whitespace-nowrap ${
            look === value ? 'bg-ink text-ground' : 'text-ink'
          }`}
        >
          {label}
        </button>
      ))}
    </form>
  )
}

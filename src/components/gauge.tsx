/** A score out of 100 as a ring. Give the same number in words nearby. */
export function Gauge({ value, color, children }: { value: number; color: string; children: React.ReactNode }) {
  return (
    <span className="relative grid size-32 shrink-0 place-items-center">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="9">
        <circle cx="50" cy="50" r="44" className="stroke-line" />
        <circle
          cx="50" cy="50" r="44" pathLength={1} className="gauge" strokeLinecap={value > 0 ? 'round' : 'butt'}
          style={{ stroke: `var(--${color})`, '--at': value / 100 } as React.CSSProperties}
        />
      </svg>
      <span className="relative text-center">{children}</span>
    </span>
  )
}

const sizes = { sm: 'size-8 text-lg', md: 'size-11 text-2xl', lg: 'size-16 text-4xl' }

/** Someone's initial on their own color. Their name always stands next to it. */
export function Avatar({ name, color, size = 'md', className = '' }: { name: string; color: string; size?: keyof typeof sizes; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-display leading-none text-on-solid uppercase ${sizes[size]} ${className}`}
      style={{ background: `var(--${color}-solid)` }}
    >
      {[...name.trim()][0]}
    </span>
  )
}

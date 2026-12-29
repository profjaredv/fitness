/** Contour lines and a route, as on a trail map, behind the top of every screen. */
export function RouteLines({ className = 'absolute inset-y-0 right-0 h-full w-[24.375rem] max-w-full md:right-[28%]' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 390 180" preserveAspectRatio="xMaxYMid slice" className={`pointer-events-none ${className}`} fill="none">
      <g stroke="#ffffff" strokeOpacity=".09" strokeWidth="1.25">
        <path d="M250-10c-40 40-30 80 10 100s60 60 40 110" />
        <path d="M275-10c-36 38-26 70 8 90s62 60 44 120" />
        <path d="M300-10c-30 34-22 60 6 78s62 58 50 132" />
        <path d="M325-10c-26 30-18 50 4 66s60 52 58 90" />
        <path d="M222-10c-44 44-38 92 8 114s58 56 36 96" />
        <path d="M190-10c-46 50-46 104 6 128s54 48 34 82" />
        <path d="M352-10c-18 24-12 38 4 50s30 26 40 40" />
      </g>
      <path d="M286 190c-4-26 30-34 32-60s-34-34-22-60 44-8 64-30 16-34 36-48" stroke="var(--accent)" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  )
}

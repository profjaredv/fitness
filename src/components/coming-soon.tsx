export function ComingSoon({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-6 desk:pt-10">
      <h1 className="font-display text-5xl leading-none font-extrabold">{title}</h1>
      <p className="mt-4 text-lg">{children}</p>
      <p className="mt-2 text-muted">This screen gets built in Phase 2.</p>
    </div>
  )
}

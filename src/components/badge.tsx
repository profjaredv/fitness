import { Verified } from './icons'

/** Says in words and with a mark whether a workout was measured or confirmed. */
export function Badge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-ink">
      <Verified className="size-4" />
      Verified
    </span>
  ) : (
    <span className="whitespace-nowrap text-muted">Self-reported</span>
  )
}

import { sendNudgeAction } from '@/app/(app)/actions'
import { FAMILY, familyNudges, personNudges } from '@/lib/nudges'
import { ActionForm } from './action-form'
import { secondary } from './ui'

/** One-tap messages for a person or the whole family. */
export function Nudges({ thread, className, done = 'Sent.' }: { thread: string; className: string; done?: string }) {
  return (
    <div role="group" aria-label="Nudges" className={className}>
      {Object.entries(thread === FAMILY ? familyNudges : personNudges).map(([nudge, text]) => (
        <ActionForm key={nudge} action={sendNudgeAction} done={done}>
          <input type="hidden" name="thread" value={thread} />
          <input type="hidden" name="nudge" value={nudge} />
          <button className={`${secondary} w-full px-3! text-base leading-tight`}>{text}</button>
        </ActionForm>
      ))}
    </div>
  )
}

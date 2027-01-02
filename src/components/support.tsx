import Link from 'next/link'
import { confirmWorkoutAction } from '@/app/(app)/actions'
import type { BoardMember } from '@/server/weeks'
import { ActionForm } from './action-form'
import { Nudges } from './nudges'
import { secondary } from './ui'

/** What the viewer can do for someone else: confirm their workouts and encourage them. */
export function Support({ member }: { member: BoardMember }) {
  return (
    <div className="mt-5 space-y-4">
      {member.toConfirm.length > 0 && (
        <section>
          <h3 className="font-display text-2xl">Did you see it happen?</h3>
          <p className="text-muted">Confirm only workouts that you know {member.name} did.</p>
          <ul className="mt-1 divide-y divide-line">
            {member.toConfirm.map(w => (
              <li key={w.id} className="py-2">
                <ActionForm action={confirmWorkoutAction} className="flex items-center justify-between gap-3">
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="on" value={w.mine ? 'no' : 'yes'} />
                  <span className="min-w-0 break-words">
                    {w.label}
                    {w.mine && <b className="block">You confirmed this.</b>}
                  </span>
                  <button className={`${secondary} shrink-0`} aria-label={`${w.mine ? 'Undo' : 'Confirm'} ${w.label}`}>
                    {w.mine ? 'Undo' : 'Confirm'}
                  </button>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="mb-2 font-display text-2xl">Nudge {member.name}</h3>
        <Nudges thread={member.id} className="grid grid-cols-2 gap-2" />
        <Link href={`/messages/${member.id}`} className={`${secondary} mt-2 w-full`}>Write a message</Link>
      </section>
    </div>
  )
}

import { confirmWorkoutAction, sendCheerAction } from '@/app/(app)/actions'
import type { BoardMember } from '@/server/weeks'
import { ActionForm } from './action-form'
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
        <h3 className="mb-2 font-display text-2xl">Send {member.name} a message</h3>
        <div className="grid grid-cols-3 gap-2">
          <Cheer to={member.id} kind="cheer" text="You’ve got this!" />
          <Cheer to={member.id} kind="race" text="Catch me if you can!" />
          <Cheer to={member.id} kind="help" text="Need a hand?" />
        </div>
      </section>
    </div>
  )
}

function Cheer({ to, kind, text }: { to: string; kind: string; text: string }) {
  return (
    <ActionForm action={sendCheerAction} done="Sent.">
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="kind" value={kind} />
      <button className={`${secondary} w-full px-1! py-2 text-sm leading-tight`}>{text}</button>
    </ActionForm>
  )
}

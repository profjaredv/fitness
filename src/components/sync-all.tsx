'use client'

import { unstable_rethrow } from 'next/navigation'
import { useActionState } from 'react'
import { syncAllAction, type SyncResult } from '@/app/(app)/actions'
import { primary } from './ui'

/** One button for every connected app. Each app reports its own result, because one can fail while another works. */
export function SyncAll() {
  const [results, sync, pending] = useActionState(async (): Promise<SyncResult[]> => {
    try {
      return await syncAllAction()
    } catch (error) {
      unstable_rethrow(error)
      return [{ app: 'Sync', message: 'No answer. Check your connection and try again.' }]
    }
  }, [])
  return (
    <form action={sync}>
      <button className={`${primary} disabled:opacity-60`} disabled={pending}>{pending ? 'Syncing…' : 'Sync all'}</button>
      <div role="status">
        {pending && <p className="mt-2 text-muted">This can take a minute.</p>}
        {!pending && results.map(r => <p key={r.app} className="mt-2"><b>{r.app}:</b> {r.message}</p>)}
      </div>
    </form>
  )
}

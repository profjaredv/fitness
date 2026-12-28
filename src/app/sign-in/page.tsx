import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { SignInForm } from '@/components/sign-in-form'
import { getViewer } from '@/server/viewer'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Sign in' }

export default async function SignInPage() {
  if (await getViewer()) redirect('/today')
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-end px-4 pt-[env(safe-area-inset-top)] pb-[calc(2rem+env(safe-area-inset-bottom))] md:justify-center">
      <h1 className="mb-6 font-display text-5xl leading-none font-extrabold">Family Training Board</h1>
      <SignInForm />
    </main>
  )
}

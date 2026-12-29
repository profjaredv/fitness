import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { SignInForm } from '@/components/sign-in-form'
import { Welcome } from '@/components/welcome'
import { getViewer } from '@/server/viewer'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Sign in' }

export default async function SignInPage() {
  if (await getViewer()) redirect('/today')
  return <Welcome><SignInForm /></Welcome>
}

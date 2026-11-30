import SignupForm, { type SignupMode } from './SignupForm'

export const metadata = { title: 'Sign up' }

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; code?: string }>
}) {
  const { mode, code } = await searchParams
  const initialMode: SignupMode = mode === 'start' ? 'start' : 'join'
  return <SignupForm initialMode={initialMode} initialCode={code ?? ''} />
}

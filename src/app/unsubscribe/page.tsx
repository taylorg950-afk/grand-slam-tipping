export const metadata = { title: 'Stop emails' }

export default async function UnsubscribePage({ searchParams }: {
  searchParams: Promise<{ u?: string; t?: string; done?: string }>
}) {
  const { u, t, done } = await searchParams
  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <div className="tp-card w-full max-w-[440px] p-7">
        <h1 className="m-0 font-serif text-[28px] font-bold uppercase leading-[1.05]">{done ? 'Done' : 'Stop the emails?'}</h1>
        {done ? (
          <p className="mb-0 mt-3 text-[15px] text-[var(--ink-2)]">You won&apos;t get tipping reminders any more. You can turn them back on from your profile.</p>
        ) : (
          <form method="post" action={`/api/unsubscribe?${new URLSearchParams({ u: u ?? '', t: t ?? '' })}`}>
            <p className="mt-3 text-[15px] text-[var(--ink-2)]">You&apos;ll stop hearing when a round opens for tips. Your picks and your place in the comp aren&apos;t affected.</p>
            <button type="submit" className="tp-cta mt-2 min-h-[46px]">Stop emails</button>
          </form>
        )}
      </div>
    </main>
  )
}

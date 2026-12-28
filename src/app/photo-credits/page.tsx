import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'

export const metadata = { title: 'Photo credits' }

/** Most Commons licences require the photographer and licence to be named somewhere people can find it. */
export default async function PhotoCreditsPage() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('players').select('key, name, photo_page, photo_author, photo_licence')
    .not('photo_url', 'is', null).order('name')
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10">
      <Link href="/" className="text-[13px] font-semibold text-[var(--blue)]">← The Tipping Post</Link>
      <h1 className="mt-4 font-serif text-[30px] font-bold uppercase">Photo credits</h1>
      <p className="mt-2 text-[14px] text-[var(--ink-2)]">Player photos come from Wikimedia Commons, cropped to a circle. Flags are from flag-icons.</p>
      <ul className="mt-5 list-none p-0">
        {(data ?? []).map(p => (
          <li key={p.key} className="border-b border-[var(--rule)] py-2 text-[14px]">
            <b className="font-semibold">{p.name}</b>: <a className="text-[var(--blue)] underline" href={p.photo_page ?? '#'} rel="noreferrer" target="_blank">{p.photo_author}</a>, {p.photo_licence}
          </li>
        ))}
      </ul>
    </main>
  )
}

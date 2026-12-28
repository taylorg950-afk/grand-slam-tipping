# Grand Slam Tipping — Handover

## What this is
A grand slam tipping platform for workplaces. Each **company** runs its own comp (own name, join link, entry fee, prize split, admins), and the **Company Cup** ranks companies against each other. Started as a private comp for ~10 colleagues replacing an Excel sheet. Users pick match winners before each match locks, score points per correct tip (doubles each round), and compete on a leaderboard. Admin (Taylor) manages tournaments, fixtures, and results manually.

## Live URL
https://grand-slam-tipping.vercel.app

## Stack
- **Next.js 16** App Router, TypeScript, Tailwind v4
- **Supabase** (Postgres + RLS + Auth + Storage)
- **Vercel** (auto-deploys on push to `main`)
- **Resend** (email provider — not fully set up yet, currently using Supabase's built-in 2/hour limit)


## Companies (multi-company, added Nov 2026 — migration 0006)

**Model.** Tournaments, rounds, matches and tips are shared by everyone: the platform admin (`users.is_admin`) loads each draw and enters results once, and every company tips the same matches. A company owns its room:

```
organisations   — id, name, comp_name, slug, join_code (6 chars), entry_fee ($, per slam), prize_split int[] (sums to 100), joining_open, created_by
users           — + org_id (one company per person), org_role ('member' | 'admin')
entry_payments  — org_id, user_id, tournament_id, marked_by, paid_at   (company admins tick off who's paid)
```

**Who sees what (all enforced by RLS):**
- `users`: yourself + people in your company. Leaderboards, the room-progress panel and the rules page scope themselves automatically.
- `tips`: your own always; other people's only once the match has locked **and** they're in your company.
- `organisations`: only your own (the join code is effectively a password).
- Members can only update `display_name`, `avatar_url`, `catchphrase` on their own row (column grants). This also closes an old hole where anyone could set `is_admin` on themselves.
- Company membership/role changes only happen through security-definer functions: `join_organisation`, `create_organisation`, `leave_organisation`, `set_member_role`, `remove_member`, `regenerate_join_code`. Each refuses to leave a company with members but no admin.

**Company Cup.** `company_cup(tournament_id)` and `company_cup_rounds(tournament_id)` return aggregates only (avg points per tipper, tippers, accuracy, top tipper's first name). Ranked on average points among members who've filed at least one tip; companies with fewer than `CUP_MIN_TIPPERS` (3, in `src/lib/org.ts`) show as "waiting on numbers". Practice tournaments (slug contains `practice`) are hidden from the Cup.

**Sign-up flows (no email needed while "Confirm email" is off):**
- `/` — public landing page (signed-in users go to `/dashboard`).
- `/signup` — tabs: *I have a code* / *Start a comp*. `?mode=start` and `?code=ABC123` preselect.
- `/join/ABC123` — a company's join link: sign-up form with the comp fixed, or one-tap join for signed-in people with no company.
- The sign-up form passes `join_code` or `create_company` + `comp_name` in user metadata; the `handle_new_user` trigger links the company, so it works with or without email confirmation.
- `/onboarding` — anyone signed in without a company lands here (dashboard redirects).

**Company pages:**
- `/company` — invite link + code (copy / copy message / email), member list with picks-filed counts. Admins also get: settings (names, entry fee, prize split 1–5 places), joining on/off, new code, make admin/member, remove, paid ticks for the active slam. Everyone can leave.
- `/cup` — the ladder, a race chart (running average by round), past champions, slam switcher (`?t=slug`).
- `/admin/companies` — platform admin: every company, members, admins, join link, delete.
- `/admin/users` now lists everyone across companies with their company.

**Money** lives on the company now (`organisations.entry_fee`, `prize_split`); `src/lib/prize.ts` just has defaults. Entry fee 0 hides the prize pool.

## Added December 2026 (migrations 0008–0014)

- **Late picks (0008):** a pick is refused once a result is in, even if the start time is still ahead.
- **Teams (0009):** optional groups inside a company, chosen at sign-up or on `/company`. Teams with nobody left are deleted. Team table on the standings page uses average points per person who has tipped.
- **One company per person (0009):** nobody can leave a company themselves. An admin can remove someone; if that person has filed any pick they can only rejoin the same company (`users.locked_org_id`).
- **Tiebreaker (0010):** opens when both men's finalists are known, locks at first serve. Level on points → closest to the total games in the final's **score** → otherwise the place is shared. It can't settle anything until the final's score is entered. Logic is in `src/lib/standings.ts`.
- **Player photos and countries (0011):** `/admin/tournaments/[slug]/rounds` → "Get photos and countries". Read from Wikipedia; photos are free-licence Wikimedia Commons ones and must be credited, which `/photo-credits` does.
- **Lock times:** set per round or per match on each round's Results page. The draw importer only guesses, from the tournament's start date.
- **"Tips are open" emails (0012):** a button appears beside a round once every player in it is known and nothing has started. Needs `RESEND_API_KEY` and `EMAIL_FROM`. Each person gets one email per round at most, and can turn them off.

- **Live results feed (0013, 0014):** API-Tennis, set up per tournament on `/admin/tournaments/[slug]/rounds` → "Live results". Needs `API_TENNIS_KEY`. The database's scheduler (pg_cron) calls `/api/cron/results` while a tournament is following the feed: every 2 minutes when a match is on or about to start, every 10 otherwise. Dashboard, picks and round pages refresh themselves each minute while something is on court. It fills scores, results, lock times, qualifiers' names and late replacements, and moves winners on. It never overwrites a recorded result, and flags endings it doesn't recognise instead of scoring them. Their docs don't show retirement/walkover labels, so check those against real matches.
- **Automatic emails:** a tick box in the same panel. Goes once per person when a round opens, and waits for 6am if that would be overnight (unless that leaves under two hours).

Apply 0005 and 0008–0013 **before** merging: the new pages read the new columns. Apply 0014 **after** the site is live, because it starts calling it.

## Email (auth emails)

Sign-up doesn't send email: "Confirm email" is **off** in Supabase (accounts confirm instantly), and join links replace invite emails. Email is only used for **password resets**.

Without custom SMTP, Supabase's built-in mailer only delivers to members of the Supabase org's team and is capped at a couple an hour. So for anyone else, password resets silently fail. Until SMTP is set up, the platform admin can set a password from `/admin/users`.

**To lift the cap (Resend, free: 3,000/month, 100/day — plenty for 50 people):**
1. Have a domain you control (e.g. `tippingpost.com.au`); Resend won't send from gmail etc.
2. Resend → Domains → Add domain → add the DNS records it shows (SPF/DKIM) at your registrar → wait for "Verified".
3. Resend → API Keys → create a key with "Sending access".
4. Supabase → Authentication → Emails → SMTP Settings → enable custom SMTP: host `smtp.resend.com`, port `465`, user `resend`, password = the API key, sender `noreply@<your domain>`, sender name `The Tipping Post`.
5. Supabase → Authentication → Rate Limits → raise "emails sent per hour" from 30 to ~100.
6. Supabase → Authentication → URL Configuration → Site URL = production URL; add `https://*-taylorg950-afks-projects.vercel.app/**` (or your preview pattern) to Redirect URLs if you want resets to work on previews.
7. Test: `/login` → "Forgot password" with a non-team email.

## Design system
Clay/newspaper aesthetic ("The Tipping Post"). Key colours:
- `#FAF6EC` — parchment background
- `#B85433` — clay/terracotta (primary accent)
- `#8E3A1F` — dark clay (hover/gradient end)
- `#1B1814` — near-black text
- `#3C342C` — secondary text
- `#F2EBDC` — card background
- `#3D4F2B` — forest green (correct picks)
- Dotted texture overlay: `radial-gradient(circle at 1px 1px, #1B1814 0.5px, transparent 0)` at 3px spacing, 6% opacity
- Font: DM Sans (body) + Instrument Serif (headings/italic via `font-serif`)

## Current tournament
Italian Open 2026 (`slug: italian-open-2026`). Rounds: R64, R32, R16 entered. QF/SF/F not yet entered.

**Important**: All match `scheduled_start` dates were placeholder (May 17). R64 and R32 have been backdated to May 9, R16 to May 12 so tips are visible to all users. Future rounds need real dates when entered.

## Routes
```
/                              → redirects to /dashboard or /login
/login                         → magic link form
/auth/callback                 → Supabase auth handler
/dashboard                     → main hub (standings, picks status, chart)
/profile                       → edit display name, catchphrase, avatar
/tournaments/[slug]/round/[name]     → pick match winners
/tournaments/[slug]/picks            → all my picks across rounds (tabbed by round)
/tournaments/[slug]/bracket          → visual bracket
/tournaments/[slug]/leaderboard      → full standings
/tournaments/[slug]/tiebreaker       → predict total games in finals

/admin                              → admin dashboard
/admin/tournaments/new              → create tournament
/admin/tournaments/[slug]/rounds/[name]/matches   → add/delete matches
/admin/tournaments/[slug]/rounds/[name]/results   → enter match results
/admin/tournaments/[slug]/import-draw             → import draw from PDF via Claude API
```

## Key files
```
src/app/dashboard/page.tsx                    — main dashboard (server component)
src/app/tournaments/[slug]/round/[name]/page.tsx   — round/tips page
src/app/tournaments/[slug]/round/[name]/MatchCard.tsx  — individual match tip card
src/app/tournaments/[slug]/bracket/BracketView.tsx     — bracket canvas (client component)
src/app/tournaments/[slug]/picks/PicksView.tsx         — picks page (client, round toggle)
src/app/tournaments/[slug]/tiebreaker/TiebreakerForm.tsx — tiebreaker form (client)
src/app/profile/ProfileForm.tsx               — profile/avatar form (client)
src/components/TabBar.tsx                     — bottom nav (Today/Picks/Bracket/Standings/Final)
src/components/charts/CumulativePointsChart.tsx — recharts line chart
src/lib/scoring.ts                            — computeScores() — pure function, no DB
src/lib/require-admin.ts                      — admin auth guard for server actions
```

## Database schema (key tables)
```
users           — id, display_name, is_admin, avatar_url, catchphrase, created_at
tournaments     — id, name, slug, start_date, end_date, is_active
rounds          — id, tournament_id, name (R64/R32/R16/QF/SF/F), points_per_correct_tip, sort_order
matches         — id, round_id, player1_name, player2_name, scheduled_start, winner, score, no_points, draw, bracket_position
tips            — id, user_id, match_id, predicted_winner, created_at, updated_at
tiebreakers     — id, user_id, tournament_id, mens_final_total_games, womens_final_total_games
```

## Scoring
Points double each round: R64=2, R32=4, R16=8, QF=16, SF=32, F=64 (editable per round in Admin → tournament → Rounds). Computed live from tips+results, never stored. Matches flagged `no_points` (walkovers etc., set on the admin results page) still advance the winner through the bracket but award no points to anyone.

## Bracket progression
When admin enters a result via the results page, `advanceBracket()` in `results/actions.ts` automatically populates the winner's name into the correct slot of the next round's match, using `bracket_position`. Formula: `next_position = floor(current_position / 2)`, slot = even → player1, odd → player2.

## Tips locking
Tips lock per-match at `scheduled_start`. RLS enforces this at DB level. Other users' tips only become visible after a match locks (prevents copying).

## Auth
Magic link only (no passwords). Supabase built-in email — rate limited to 2/hour on free tier. To invite users: send magic links one at a time from Supabase dashboard → Authentication → Users, or wait between sends.

**Supabase Site URL** must be set to `https://grand-slam-tipping.vercel.app` in Authentication → URL Configuration for magic links to work on production.

## Avatar storage
Supabase Storage bucket `avatars` (public). Images stored at `{user_id}/avatar`. RLS: users can only write to their own folder.

## Pending / known issues
1. **Email setup** — Resend SMTP configured but sender domain not verified. Currently falling back to Supabase built-in (2/hour). Need to buy a domain or verify one with Resend for bulk invites.
2. **Button affordance** — Tap targets on the round/picks page could be larger and clearer on mobile. Player selection buttons are subtle.
3. **History page** — `/history` route listed in PROJECT.md but not built yet.
5. **Scheduled_start dates** — need to be set to real match times when entering future rounds (QF/SF/F).
6. **Roland Garros** — next tournament to set up after Italian Open wraps.

## Environment variables (Vercel + local .env.local)
```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
ANTHROPIC_API_KEY
API_TENNIS_KEY   # live results
RESEND_API_KEY   # "tips are open" emails
EMAIL_FROM       # e.g. The Tipping Post <tips@yourdomain.com>, on a domain verified in Resend
```

## GitHub
https://github.com/taylorg950-afk/grand-slam-tipping (public repo)

## Key conventions
- Australian English in all UI copy
- Server components for data fetching, client components only when needed (forms, toggles, charts)
- All admin server actions protected by `requireAdmin()` from `src/lib/require-admin.ts`
- All authenticated pages redirect to `/login` if no session
- `bracket_position` is 0-indexed, set on all matches, drives bracket layout and advancement
- Player names stored with seed in brackets e.g. `Jannik Sinner [1]` — strip with `name.replace(/\s*\[.*?\]/, '').trim()` for display

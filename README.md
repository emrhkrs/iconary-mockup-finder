# ICONARY

Apparel mockup library, Etsy purchase access, customer libraries, membership and (upcoming) Studio for [iconarymockup.com](https://iconarymockup.com).

- Architecture, access model and security: [`docs/03-ARCHITECTURE.md`](docs/03-ARCHITECTURE.md)
- Repository audit: [`docs/01-AUDIT.md`](docs/01-AUDIT.md)
- Competitor research: [`docs/02-COMPETITOR-RESEARCH.md`](docs/02-COMPETITOR-RESEARCH.md)
- Phase status and deployment checklist: [`docs/04-PHASE-REPORT.md`](docs/04-PHASE-REPORT.md)

## Stack

Next.js 16 (App Router, `proxy.ts`) · React 19 · Tailwind CSS 4 · Supabase (Postgres + RLS, Auth, Storage) · Vercel (+ Cron) · Resend for transactional email.

## Local development

Requires Node 22 and Docker.

```bash
npm install
npx supabase start          # local Postgres/Auth/Storage; prints keys
cp .env.example .env.local  # fill with the keys printed above
npx supabase db reset       # applies supabase/migrations
node scripts/seed-dev.mjs   # demo catalog + accounts (local only)
npm run dev
```

Seeded accounts (password `iconary-dev-123`): `admin@iconary.test`, `buyer@iconary.test` (owns a bundle), `member@iconary.test` (active membership), `free@iconary.test`.
Emails are not delivered locally: they're printed to the dev-server console and stored in `notification_log`.

## Tests

```bash
npm test            # unit tests
npm run test:db     # database tests: entitlements, claims, membership, RLS (needs local Supabase)
npm run test:e2e    # browser end-to-end (needs `npm run dev` + seed)
npm run typecheck && npm run lint
```

## Key directories

| Path | What |
|---|---|
| `supabase/migrations` | Additive schema: entitlements, claims, membership, studio, RLS. `supabase/rollback` reverses it. |
| `lib/access/viewer.ts` | The only way the app decides access (wraps SQL `mockup_access_reason`). |
| `lib/claims/service.ts` | Etsy order claims for guests and accounts, auto-verification. |
| `lib/membership/service.ts` | Manual activation/renewal and reminder cron. |
| `app/(site)` | Public site, access flow, account and library. |
| `app/admin` | Admin control center (legacy catalog tools kept). |
| `app/api/download/[mockupId]` | Entitlement-checked file delivery. |

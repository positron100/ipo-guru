# IPO GMP Desk

An Indian IPO and GMP (grey market premium) tracker. Open and upcoming IPOs, unofficial GMP set against the price band, day-wise subscription, and a clean glass UI that works on phones as well as desktops.

> **GMP is unofficial, unregulated grey-market sentiment. It can change quickly or be wrong, and it is not investment advice or a guaranteed listing prediction.** Estimates on the site are simple arithmetic on provider data, not forecasts.

## Features

- **Pages:** overview (`/`), GMP today with a filterable/sortable market board (`/ipo-gmp-today`), upcoming IPOs (`/upcoming-ipos`), per-IPO detail with GMP, metrics, timeline and subscription (`/ipo/[slug]`), and a contact letter (`/contact`).
- **Data:** a pluggable provider layer (IPO Guru API or an opt-in IPO Watch scraper), validated and cached with Next.js ISR. Missing values are shown as "Not available", never as `0`.
- **Subscription:** headline multiples, a day-by-day momentum chart and an exact category matrix (stacked into readable blocks on phones).
- **UI:** glassmorphism design system, light/dark theme with a circular reveal, liquid filter pills, count-up headline numbers, a short opening animation, and one shared motion vocabulary.
- **Mobile:** touch-aware (hover effects only on real hover devices), 44px tap areas, safe-area handling, reduced blur on touch, no horizontal overflow from 320px up.
- **SEO:** per-page metadata, canonical URLs, Open Graph, JSON-LD, sitemap, robots, and `noindex` for thin pages.
- **Accessibility:** semantic links, visible focus, reduced-motion support, contrast checked against WCAG AA.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS v4 · framer-motion · cheerio (scraper parsing) · `server-only`. No database and no separate backend.

> This Next.js version differs from older releases. Read the relevant guide in `node_modules/next/dist/docs/` before touching Next APIs (see `AGENTS.md`).

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in the values you need
npm run dev                  # http://localhost:3000
```

### Choosing a data source

Choose a provider for runtime IPO data. IPO Guru is used by default.

**IPO Guru API (the code default).** Needs a key:

```bash
IPO_DATA_PROVIDER=ipoguru
IPOGURU_API_KEY=your-key
```

**IPO Watch scraper (opt-in, private use only).** No key, but IPO Watch's terms restrict reuse, so use it for development or private deployments only:

```bash
IPO_DATA_PROVIDER=ipowatch
IPO_SCRAPER_ENABLED=true
IPOWATCH_ALLOW_PRODUCTION=true   # only needed for `next build` / `next start`
```

Local IPO Guru requests require a key. Production IPO Guru pages read a Runtime Cache snapshot populated by the protected refresh jobs. See the Alphave section below for its separate opt-in.

### Environment variables

See [`.env.example`](.env.example) for the full list. The important ones:

| Variable | Purpose |
|---|---|
| `IPO_DATA_PROVIDER` | `ipoguru` (default), `ipowatch`, or `alphave` |
| `IPOGURU_API_KEY` | IPO Guru API key (server-only) |
| `IPO_SCRAPER_ENABLED`, `IPOWATCH_ALLOW_PRODUCTION` | opt-ins for the scraper |
| `ALPHAVE_ALLOW_PRODUCTION` | explicit opt-in for Alphave outside local development |
| `SITE_URL` | public site URL for canonical links and the sitemap (no trailing slash). Set it in production |
| `RESEND_API_KEY`, `CONTACT_EMAIL`, `EMAIL_FROM` | contact page email delivery via [Resend](https://resend.com). Optional: the page works, but sending fails until set |

Real `.env*` files are git-ignored. Only `.env.example` is committed.

## Scripts

```bash
npm run dev         # development server
npm run build       # production build (needs a data provider configured, see above)
npm run start       # serve the production build
npm test            # 51 node:test unit tests (pure modules, no network)
npm run typecheck   # tsc --noEmit (run a build or `npx next typegen` once on a fresh clone for Next's generated types)
npm run lint        # eslint
```

## Project layout

```
app/                 routes, layouts, loading/error states, sitemap, robots, /api/contact
components/          UI (cards, board, subscription, nav, glass surfaces, contact letter)
components/motion/   shared motion tokens and primitives (Magnetic, Liquid pills, InView)
lib/                 data layer: providers, validation, GMP maths, service, config, contact relay
lib/providers/       IpoGuruProvider and the IPO Watch scraper (ipowatch/)
HANDOVER.md          full engineering handover (architecture, decisions, limitations, next steps)
```

Pages never call providers directly. They go through `lib/ipo-data.ts` and `IpoService`, so a provider can be swapped by implementing one interface.

## Deploying (Vercel)

1. Import the repository.
2. Add environment variables: the provider variables above, plus `SITE_URL` (your deployed URL).
3. Deploy. The data-dependent pages render on demand. IPO Guru refreshes run on the existing protected Vercel schedule.

With the scraper provider, detail pages render on demand instead of at build time. The scraper can be blocked from cloud IPs; if a build fails with a data-source error, see `HANDOVER.md` section 12.

## Data and licensing notes

- **IPO Guru** free plan is non-commercial (10 requests/day, 1/minute). Keep the footer attribution.
- **IPO Watch** terms forbid copying/republishing and limit use to personal, non-commercial purposes. The scraper is behind two explicit opt-ins for that reason.
- Test fixtures are synthetic, not copied site content.

## More

Architecture, provider details, data rules, design and motion system, mobile approach, known limitations and suggested next steps are in [`HANDOVER.md`](HANDOVER.md).
## Alphave scraper

Set `IPO_DATA_PROVIDER=alphave` in `.env.local` and run `npm run dev -- --hostname 127.0.0.1`. No credentials are required. To switch back, set `IPO_DATA_PROVIDER=ipoguru` and restart the development server.

The scraper reads the public `/ipo` catalog and fetches `/ipo/[slug]` on demand. The GMP, subscription-status, allotment-status and DRHP subpages were sampled for equivalence. The base page includes the same data families, so a normal detail load uses one HTML request. The parser reads embedded Next.js props as JSON and Cheerio reads the rendered minimum-application table. Missing or changed payloads are parse failures.

Validated results are cached for five minutes for the catalog and open details, 30 minutes for upcoming details, 15 minutes for closed details and 24 hours for listed details. Production builds and Vercel use the same Next.js Data Cache as IPO Watch, at the parsed-record layer, with separate cache keys for Preview and Production. Failed refreshes preserve previous data and source timestamps. The shared HTTP client checks robots.txt hourly, allows one request at a time per instance, spaces requests by three seconds, and applies an eight-second request timeout. It stops that instance on access denial and honors rate-limit pauses. The app's speculative HTML warm-up uses the catalog without fetching Alphave details. Cold requests on separate Vercel instances can still overlap.

The public crawler rules permit the IPO page paths checked at the time of development. Production automation and public redistribution still require applicable rights. No production Alphave connectivity test has been performed.

### Approved Vercel preview

After confirming Alphave's applicable automated access and redistribution rights, enable Vercel Deployment Protection and set these variables for **Preview only**, scoped to the test branch where supported.

```env
IPO_DATA_PROVIDER=alphave
ALPHAVE_ALLOW_PRODUCTION=true
SITE_URL=https://<protected-preview-url>
```

`SITE_URL` is optional for connectivity and sets canonical URLs. Alphave needs neither an API key nor a cron secret. Deploy the approved preview, open `/ipo-gmp-today` and one populated IPO detail, then check Vercel function logs for robots, HTTP 403 or 429, timeout, or parsing errors. Confirm that Alphave attribution and real records appear and that a second visit within the cache window serves the same source timestamps. Stop the check if Alphave denies access.

IPO Guru stays the default. Its protected cron jobs and Runtime Cache remain available for rollback. To disable Alphave in an environment, restore `IPO_DATA_PROVIDER=ipoguru`, remove `ALPHAVE_ALLOW_PRODUCTION`, and redeploy with the existing IPO Guru configuration.

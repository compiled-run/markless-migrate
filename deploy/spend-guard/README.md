# Port spend guard

Ports deployed to the owner's Cloudflare account (Epic Stack and Atomic CRM, each on SQLite through D1 and on Postgres through Hyperdrive) must never run up a real bill. This folder estimates what they cost and stops them:

- **$20**: no more port deploys. `deploy/cloudflare.sh` runs `check` first and refuses.
- **$40**: every port Worker is taken down. `enforce` runs every hour from `.github/workflows/port-spend.yml`.

```sh
node deploy/spend-guard/guard.ts report               # usage and estimated cost per port resource, total, both lines
node deploy/spend-guard/guard.ts check                # exit 1 at $20 or more, exit 2 when spend cannot be read
node deploy/spend-guard/guard.ts enforce              # at $40 or more: take the port Workers down, exit 3
node deploy/spend-guard/guard.ts enforce --fake-total 45   # try a figure; makes no Cloudflare call
node deploy/spend-guard/guard.ts report --fixture deploy/spend-guard/fixtures/usage.json --ports deploy/spend-guard/fixtures/ports.example.json
node --test deploy/spend-guard/*.test.ts              # the tests (not part of `pnpm test`)
```

## What counts as a port

Only Workers listed in [`ports.json`](ports.json), and only names that start with its `prefix` (`markless-port-`). `deploy/cloudflare.sh port <app> <name>` guards a deploy when `<name>` starts with the prefix and adds the name, its D1 database ids and its Hyperdrive ids to `ports.json` before uploading. Commit that change: the hourly run reads `ports.json` from `main`. Nothing reads a list of Workers from the account, so `enforce` cannot touch any other Worker, such as a website. Port names deployed without the prefix (every port deployed before this guard) are not guarded and deploy exactly as before.

`ports.json` is public in this repository. The names alone do not give the URL (the account's `workers.dev` subdomain is not in the repository), and the password gate stands in front either way.

## How the figure is made

Cloudflare has two sources, and neither gives a true port bill:

| Source | What it gives | Used for |
| --- | --- | --- |
| [GraphQL Analytics API](https://developers.cloudflare.com/analytics/graphql-api/) (`workersInvocationsAdaptive`, `d1AnalyticsAdaptiveGroups`, `d1StorageAdaptiveGroups`, `hyperdriveQueriesAdaptiveGroups`) | Usage counts per Worker, D1 database and Hyperdrive config: requests, CPU time, rows read and written, bytes stored, queries | The guarded figure |
| [Billable usage API](https://developers.cloudflare.com/billing/manage/billable-usage/) (`GET /accounts/{id}/billable-usage`) | Rated cost per product per day for the current billing period, from "the same data source that generates your monthly invoice". Account-wide: it does not say which Worker or database the cost came from | Shown by `report` only |

So the guard prices the port usage itself with [`prices.json`](prices.json) (Workers Paid list prices, checked 2026-12-21, each with its source page), and rounds against us:

- **Free and included usage is not subtracted.** Allowances (10M requests, 25B D1 rows read a month, ...) are shared with every other Worker on the account, so the ports get none of them.
- **The window is the last 31 days**, which covers any billing month to date whatever day it starts on. A month-to-date figure would be the same or lower.
- Each D1 database is charged its largest size seen as a full month of storage, plus $0.10 (Cloudflare charges that only past 100,000 databases).
- Every line is rounded up to the next cent.

Hyperdrive has no usage charge on Workers Paid ([pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/)), so it shows its query count at $0. The Postgres it connects to is not on Cloudflare and is not counted here.

If Cloudflare cannot be read (no token, a wrong permission, an error, a schema change), `check` refuses the deploy and `enforce` takes nothing down and fails the run, so the owner gets GitHub's failure email.

## What it cannot guard

- **Delay.** Analytics arrive a few minutes late ([Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)), and `enforce` runs hourly (GitHub may start a scheduled run late). Spend can pass $40 by whatever the ports use in that gap. The rate limits below cap that gap.
- **D1 has no Cloudflare cap on the paid plan.** The [Workers spending limit](https://developers.cloudflare.com/workers/platform/spend-management/) covers Workers requests and CPU only, "not D1, KV, R2" ("Durable Objects, Workers KV, R2, and other products have separate charges"). Taking the port Workers down is what stops D1 use, since only the ports reach their databases. Stored data keeps costing (at most $0.75 per GB a month).
- **The spending limit "is not an exact maximum bill"**: "Usage reporting and blocking take time, so usage can continue after the threshold is reached" ([spend management](https://developers.cloudflare.com/billing/manage/spend-management/)). It applies to every Worker on the account, websites included.
- **Not the subscription.** The $5 Workers Paid fee is not port spend and is not counted.
- **Zone routes and custom domains.** A guarded port runs on `workers.dev` only: `prepare` refuses a config with `routes`. A route or custom domain added by hand in the dashboard is not turned off by `enforce`.
- **An uncommitted `ports.json`.** A port deployed but not yet in `ports.json` on `main` is not taken down by the hourly run.

## Limits on each port

`prepare` (called by `deploy/cloudflare.sh`) merges [`wrangler.limits.json`](wrangler.limits.json) into the port's `wrangler.json` and puts [`gate.ts`](gate.ts) in front of the app.

| Limit | Hard stop? |
| --- | --- |
| `limits.cpu_ms: 3000` ([limits](https://developers.cloudflare.com/workers/wrangler/configuration/#limits)) | Yes, per request: a request over 3 seconds of CPU is ended. A first visit to a new Worker can need well over 100 ms, so a tighter limit shows errors; at the rate limits below, a flood by someone with the password could cost about $6 an hour. Workers Paid only; the free plan's own cap is 10 ms |
| `limits.subrequests: 50` | Yes, per request |
| Rate limits ([binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)): 120 requests a minute per visitor IP, 1,200 a minute in all, answered 429 | No. Counts are per Cloudflare location and approximate, and the Worker still runs (a billed request) to answer 429. It stops the expensive part, the database work |
| Password gate | Yes for Worker requests: no app code or database query runs without the password |
| `observability.enabled: false` | Turns off Workers Logs, which bill per log event past the included amount. Turn it on by hand to debug |
| `enforce` at $40 | Yes once it runs, within the delay above |
| A Workers spending limit set by the owner | Partly: Workers only, not exact, whole account |

## The gate

A shared password (HTTP Basic, any user name), checked by `gate.ts` before the app runs, from the Worker secret `PORT_PASSWORD`. With no secret or no rate-limit binding the port answers 503 rather than open. Every Worker answer carries `X-Robots-Tag: noindex, nofollow, noarchive`, and so do static files (a `_headers` file in the assets folder). No port is linked from the README or the website.

Why not [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#manage-access-to-workersdev)? It is free (Zero Trust Free plan, 50 users) and stops visitors before any Worker or file is served, but it needs a one-time Zero Trust sign-up with payment details in the dashboard, it can only be switched on for a Worker that already exists, and the deploy script cannot tell whether it is on. The password gate is enforced by the deploy itself and covers preview URLs too. Access can be added on top later.

What the gate does not cover: static files served without running the Worker (prerendered pages, scripts, images). They cost nothing ([static assets are free](https://developers.cloudflare.com/workers/platform/pricing/)), carry `noindex`, and show only the ports' seed data. The deploy's preview check reads those files; a check that needs a Worker-run path gets 401 unless it sends the password.

## Taking down and putting back

`enforce` turns off each allow-listed Worker's `workers.dev` and preview URLs (`POST .../workers/scripts/{name}/subdomain` with `enabled: false, previews_enabled: false`) and clears its cron triggers (`PUT .../schedules` with `[]`). The script, its secrets, its D1 data and its Hyperdrive config are kept. It prints one line per Worker saying what it did. To put a port back once spend is under $20 again: in the dashboard, Worker > Settings > Domains & Routes, turn `workers.dev` back on, or redeploy with `deploy/cloudflare.sh`.

## One-time steps for the owner

1. Create an API token (dashboard > My Profile > API Tokens > Create Custom Token), scoped to the one account, with:
   - Account > **Account Analytics** > Read (usage figures; required)
   - Account > **Workers Scripts** > Edit (taking the port Workers down; required for `enforce`)
   - Account > **Billing** > Read (the whole-account figure in `report`; optional)
2. Add two repository secrets: `SPEND_GUARD_API_TOKEN` (the token) and `SPEND_GUARD_ACCOUNT_ID` (the account id). Without them the hourly run says so and does nothing.
3. For deploys from your machine, export the same two variables in the shell that runs `deploy/cloudflare.sh`. The guard reads nothing else: no wrangler login, no config file.
4. Recommended: in Billing > Spend Management, set a Workers spending limit of $40 and a budget alert at $20 ([how](https://developers.cloudflare.com/billing/manage/spend-management/#set-a-spending-limit-in-the-dashboard)). It also covers the websites' Workers, so pick a figure above what they normally spend.
5. After each port's first deploy, set its password: `npx wrangler secret put PORT_PASSWORD --name <port name>`.

The hourly run's log is public (this repository is public): it shows the port total and, after a take-down, the port names. GitHub turns scheduled runs off after 60 days with no repository activity.

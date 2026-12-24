# Migration log: Epic Stack to Markless

Status: **every in-scope page ported; closed on the owner's word on 2026-12-24, before its own definition of done was met** (see
"Where it ended" below). This port is not publicly listed: it stays out of the README's
"Ports so far" table and every showcase until the owner says otherwise. It will later be deployed unlisted to the owner's
Cloudflare account behind a spend guard; nothing is deployed from this log yet.

## Where it ended (2026-12-24)

The definition of done was: on the final commit, the whole check green on SQLite and on Postgres, the original's in-scope specs and
the eight cross-route scenarios on both. **It is not met.** What stands, and on which commit:

| Part | Result | Commit |
| --- | --- | --- |
| Whole check, SQLite | ran to its report: 235 of 262 route checks green (the owner's differences 6 and 11 accepted), 27 red. Red for the undecided passkey button (2) and photo link (14), for two pages' difference 6 steps not in the accepted list, for `/verify`'s typing race, and for the walk between pages, below | its results come from several commits up to e4c5419f, none from the final one |
| Whole check, Postgres | **never run whole**; 22 routes singly, only differences 2, 6 and 14 left | older |
| The original's specs, the eight scenarios | 18 of 18 specs, all eight scenarios, on both databases | 23 December, older |
| Type check, unit tests | clean; 4 of 4 | final code (2b36fe3d) |
| Navigation timing, slow network, page speed stages | not run in the whole check | - |

The walk between pages (120 moves, 116 in place) found faults on 20 pages. Each kind was judged by driving the same moves on both
apps on the final code (`.dbg/walked.mjs`, `loginswap.mjs`, by hand, not by the check):

- The address after a signed-out press on a guarded page (`redirectTo=/_markless/fragment/...`): the port's fault, fixed in 2b36fe3d
  while the run was still on the older code. All guarded pages tried now end on the original's address.
- The theme button "Light" on a first load, "System" after a move in place: the same on the original, which takes a visitor without any
  cookie for "light" and one with its hint cookies for "system". The original has no link to those pages from `/`, so the check had
  nothing to compare with.
- `markless-route-announcer` in the page: Markless's own element for screen readers. The walk does not leave out a framework's
  announcer, as the other parts of the check do: a gap in the checker, not fixed.
- "Following the link" timed out on `/onboarding`, `/reset-password` and `/signup` signed in, and `/settings/profile/password` signed out:
  the first three lead back to `/` on both apps, the last to the original's sign-in address now.
- `/login` signed in at 390 px, "a layout of its own": the home page's heading sliding in, alike on both apps.

**Markless 0.26.0** came out the same day; the port was not tried on it. The port runs on 0.25.0 with eight fixes on top
(`deploy/epic-stack/markless-fixes.sh`). By comparing their code with the release: `fix/inner-if-of-a-closing-if` is in it;
`fix/swap-keeps-typing` went in and was rewritten there; the code of the other seven branches is not in it
(`handle-scope-numbering`, `branch-condition-body-const`, `create-npm-typescript-rc-peer`, `ssr-branch-test-optional-chain`,
`branch-arm-turns-off`, `attach-call-callback`, `attach-reads-props`). Whether 0.26.0 cures those faults another way is not known.

Open for the owner: differences 2 and 14; the smaller ones 1, 3, 5, 7 to 10, 12, 15 and 16; whether 11 also covers a session that
ended elsewhere; merging the checker's and Markless's fix branches (all pushed, no pull requests).

## What is migrated

| Part | Upstream | Commit | Licence |
| --- | --- | --- | --- |
| Old app | [epicweb-dev/epic-stack](https://github.com/epicweb-dev/epic-stack) (React Router 7.16 framework mode on Express, Prisma 6.19 on SQLite, React 19, Tailwind 4, Conform + Zod forms, MSW mocks) | `1b0bf39785545136971523622891b27db2654850` (2026-12-18) | MIT |

`deploy/epic-stack/fetch-old.sh` clones that commit into `deploy/epic-stack/old` (gitignored), copies `.env.example` to
`.env`, and runs the original's own `setup` minus the browser install: `npm ci`, `prisma migrate deploy`,
`prisma generate --sql` (TypedSQL types its query against the migrated database, so the database must exist first) and
`npm run build`. Upstream source is never edited; anything the port needs from it (a Postgres copy of the Prisma schema,
for example) lives in `deploy/epic-stack/` or the new app.

The new app goes in `examples/epic-stack-markless`.

## Scope

In: notes (list, view, create, edit, delete), user search, user profile page, profile settings (name and username,
password change and create, email change with its confirmation code, sign out of other sessions, delete account,
download my data), sign-up with the emailed code, onboarding, login, logout, forgot and reset password, the theme
switch, the 404 and error pages, robots.txt and sitemap.xml.

Out (owner, 2026-12-20): two-factor sign-in, passkeys, image upload (note images and the profile photo form), Sentry,
Fly and LiteFS. Images already in the seed are still shown where the original shows them (profile, notes, search
results), because that is reading, not uploading.

GitHub sign-in (decided 2026-12-21 by the planner: port it last, mocked): **GitHub sign-in** (`/auth/github`, `/auth/github/callback`, `/onboarding/github`,
`/settings/profile/connections`). It is fully mocked (MSW serves GitHub; no credentials), and three tests in
`tests/e2e/onboarding.test.ts` cover it. Recommendation: port it last, because its tests are in a spec that is otherwise in
scope; if there is no ruling by then, leave it out and list those three tests as excluded.

The note editor shows an image fieldset (add, alt text, remove). With image upload out, those controls either stay
visible and inert or go. Either way check reports them; only the owner can accept that difference.

## Running the original locally with seeded data

```bash
deploy/epic-stack/fetch-old.sh                     # clone, install, migrate an empty prisma/data.db, generate, build
cd deploy/epic-stack/old
npx prisma db seed                                 # 5 random users (faker) + kody; run ONCE, then keep the file
mkdir -p ~/.mm-pg/epic-stack && cp prisma/data.db ~/.mm-pg/epic-stack/seed.db
PORT=47340 npm run start:mocks                     # NODE_ENV=production MOCKS=true node index.ts
```

- Seed user: `kody@kcd.dev`, username `kody`, password `kodylovesyou`, roles admin and user. Kody's seven notes have fixed
  ids (`d27a197e`, `414f0c09`, `260366b1`, `bb79cf45`, `9f4308be`, `306021fb`, `16d4912a`), good values for
  `.migrate/samples.json` (`:username` = `kody`, `:noteId` = `d27a197e`). The other five users are random, so the seeded
  file is kept and copied before every check, as in remix-notes.
- `MOCKS=true` loads `tests/mocks/index.ts` into the server: Resend email (written to `tests/fixtures/email/<to>.json`),
  GitHub, Tigris image storage (served from `tests/fixtures/images`) and the Pwned Passwords range API. Without it the
  server calls those services for real. Always run with mocks.
- `.env` from `.env.example` holds only made-up values (`SESSION_SECRET="super-duper-s3cret"` and so on). Nothing real
  is needed.
- `package.json` asks for Node `^22.18.0`; the migrator needs Node 24.11 or newer. Try the original on Node 24 first and
  record the result here.
- The Express server (`server/index.ts`) has `express-rate-limit` on form posts; a long check may hit it. Record it if so.
- Each app gets its own copy of the seeded database, so writes the check's journeys make on one side never reach the other.

## Routes in scope

`r` = what the loader reads, `w` = what the action writes. All through Prisma unless noted. Files are under `app/routes/`.

| Path | File | Reads | Writes |
| --- | --- | --- | --- |
| (every page) | `../root.tsx` | session cookie `en_session` -> Session -> User with image, roles and permissions; theme cookie; toast cookie; honeypot | |
| `/` | `_marketing/index.tsx` | nothing (static) | |
| `/about`, `/privacy`, `/support`, `/tos` | `_marketing/*.tsx` | nothing | |
| `/users?search=` | `users/index.tsx` | TypedSQL `prisma/sql/searchUsers.sql`: users whose username or name is LIKE `%term%`, ordered by their latest note's `updatedAt`, 50 at most; an empty term redirects to `/users` | |
| `/users/:username` | `users/$username/index.tsx` | user with image and `createdAt` | |
| `/users/:username/notes` | `users/$username/notes/_layout.tsx` + `index.tsx` | owner with image and every note's id and title (no `orderBy`) | |
| `/users/:username/notes/:noteId` | `users/$username/notes/$noteId.tsx` | note with images, `updatedAt` shown as "x ago" (server clock) | delete (owner, or the `delete:note:any` permission) |
| `/users/:username/notes/new` | `users/$username/notes/new.tsx` + `+shared/note-editor.server.tsx` | signed in | note upsert (images out) |
| `/users/:username/notes/:noteId/edit` | `users/$username/notes/$noteId_.edit.tsx` + `+shared/note-editor.server.tsx` | note owned by the user | note upsert |
| `/me` | `me.tsx` | user; redirects to `/users/:username` | |
| `/login` | `_auth/login.tsx`, `login.server.ts` | anonymous only | Session create; checks for a two-factor Verification (two-factor itself is out, the branch is not) |
| `/logout` | `_auth/logout.tsx` | | Session delete, cookie cleared |
| `/signup` | `_auth/signup.tsx`, `verify.server.ts` | anonymous only | Verification upsert, email sent |
| `/verify` | `_auth/verify.tsx`, `verify.server.ts` | Verification by target and type | Verification delete; onboarding, reset-password or change-email session |
| `/onboarding` | `_auth/onboarding/index.tsx` | verify session | User + Password + Session create |
| `/forgot-password` | `_auth/forgot-password.tsx` | user by email or username | Verification upsert, email sent |
| `/reset-password` | `_auth/reset-password.tsx` | verify session | Password update |
| `/settings/profile` | `settings/profile/_layout.tsx`, `index.tsx` | user, session count, whether a password and a two-factor Verification exist | update name/username; delete every other Session; delete User |
| `/settings/profile/password` | `settings/profile/password.tsx` | Password exists | Password update |
| `/settings/profile/password/create` | `settings/profile/password_.create.tsx` | no Password yet | Password create |
| `/settings/profile/change-email` | `settings/profile/change-email.tsx`, `change-email.server.tsx` | user | Verification upsert, email sent; then User email update after `/verify` |
| `/resources/theme-switch` | `resources/theme-switch.tsx` | | theme cookie |
| `/resources/download-user-data` | `resources/download-user-data.tsx` | user with notes, sessions, roles, connections as JSON | |
| `/resources/healthcheck` | `resources/healthcheck.tsx` | `SELECT 1` and a HEAD to itself | |
| `/resources/images?objectKey=` | `resources/images.tsx` | image from storage (Tigris, mocked), resized by `openimg` (sharp) | |
| `/robots.txt`, `/sitemap.xml` | `_seo/*.ts` | route list | |
| `/*` (404) | `$.tsx` | | |

Out-of-scope routes still in the tree: `/settings/profile/two-factor/*`, `/settings/profile/passkeys`,
`/settings/profile/photo`, `/webauthn/*`, `/admin/cache/*`, and (pending the GitHub ruling) `/auth/:provider/*`,
`/onboarding/:provider`, `/settings/profile/connections`.

## Data model

`prisma/schema.prisma`, one migration `prisma/migrations/20250221233640_init/migration.sql` (which also inserts the 16
permissions, the `admin` and `user` roles and their links).

| Model | Fields that matter | Relations |
| --- | --- | --- |
| User | id (cuid), email unique, username unique, name?, createdAt, updatedAt | image, password, notes, roles (m:n), sessions, connections, passkeys |
| Note | id, title, content, createdAt, updatedAt; index (ownerId, updatedAt) | owner (cascade), images |
| NoteImage, UserImage | altText?, objectKey | note / user (cascade) |
| Password | hash (bcrypt) | user, 1:1 |
| Session | id, expirationDate | user (cascade) |
| Permission | action, entity, access, unique (action, entity, access) | roles (m:n via `_PermissionToRole`) |
| Role | name unique | users (m:n via `_RoleToUser`), permissions |
| Verification | type, target, secret, algorithm, digits, period, charSet, expiresAt?; unique (target, type) | |
| Connection | providerName, providerId, unique pair | user |
| Passkey (out of scope, table kept) | publicKey `Bytes`, counter `BigInt`, transports as comma-separated text | user |

## Both databases

The port keeps Prisma, as the original. Every SQLite-specific thing that blocks Postgres, found by reading the source:

| # | Where (in the original) | What blocks Postgres | What the port does |
| --- | --- | --- | --- |
| 1 | `prisma/schema.prisma:9` `provider = "sqlite"` | One Prisma schema has one provider; it cannot be chosen at run time | Two schema files with identical models (SQLite and Postgres), each generating its own client; one data module picks the client from the configured database |
| 2 | `prisma/migrations/migration_lock.toml` (provider sqlite) and `migration.sql` DDL (`DATETIME`, `BLOB`, SQLite index syntax) | The migration history is SQLite SQL | A second migrations folder for Postgres, generated from the same models (`prisma migrate diff --from-empty --to-schema-datamodel ...`) |
| 3 | `migration.sql:240-275` | Seeds Permission, Role and the join tables with unquoted mixed-case names (`INSERT INTO Permission`) and integer millisecond timestamps; Postgres folds the names to lower case and refuses integers for `timestamp` | Postgres migration inserts the same rows with quoted names and real timestamps (or the seed creates them); same ids, so tests and fixtures match |
| 4 | `prisma/sql/searchUsers.sql` (TypedSQL, used by `app/routes/users/index.tsx:18`) | Unquoted camelCase columns (`userId`, `objectKey`, `updatedAt`, `ownerId`) fold to lower case on Postgres; `LIKE` ignores ASCII case on SQLite and not on Postgres; TypedSQL is generated against one provider | Either one SQL file per database (quoted columns; `ILIKE` or `lower()` on Postgres so matches are the same) or the same query through Prisma's query API. The search test and the case behaviour must match the original on both |
| 5 | `app/routes/users/$username/notes/_layout.tsx:18` | Notes are read with no `orderBy`. Measured, not insert order: SQLite reads them through the `(ownerId, updatedAt)` index (`EXPLAIN QUERY PLAN`: `SEARCH Note USING INDEX Note_ownerId_updatedAt_idx`), so the list runs from least to most recently updated and an edited note moves to the end, ties (seeded notes created in the same millisecond) in rowid order. Postgres promises no order | SQLite: the original's query, unchanged. Postgres: `ORDER BY "updatedAt", "seq"`, `seq` being an insertion number the Postgres migration adds (models unchanged), so both databases list the same notes in the same order before and after an edit |
| 6 | `app/utils/cache.server.ts:3` `node:sqlite` at `CACHE_DATABASE_PATH` | A second SQLite file for `cachified`, whatever the main database is; no file system on Workers | Used only by the GitHub provider and `/admin/cache` (both out or pending). Not ported; if GitHub sign-in comes in, an in-memory cache |
| 7 | `app/utils/litefs.server.ts`, `entry.server.tsx:16`, `_auth/auth.$provider/callback.ts:9` | LiteFS primary checks (Fly) | Dropped: every instance is primary |
| 8 | `.env.example` `DATABASE_URL="file:./data.db?connection_limit=1"` | SQLite runs one connection, so writes never overlap | Postgres runs a pool; the rapid-switching scenarios below cover overlapping writes |
| 9 | Passkey `Bytes` / `BigInt` | none (map to `bytea` / `bigint`) | Table kept on both for schema parity |

Later, for Cloudflare (not now): Prisma on Workers needs a driver adapter per database (D1 for SQLite, Hyperdrive or a
`pg` adapter for Postgres). Unverified which Prisma 6.19 adapters run the port's queries unchanged; find out before the
deploy task, not during the port.

## The original's own end-to-end tests

`playwright.config.ts`: Chromium only, `baseURL` `http://localhost:$PORT/`, `webServer` runs `npm run start:mocks` (CI) or
`npm run dev` with `reuseExistingServer: true`, so a port already listening on `$PORT` is used as it is.

| Spec | Tests | In scope |
| --- | --- | --- |
| `tests/e2e/notes.test.ts` | create, edit, delete a note | yes |
| `tests/e2e/search.test.ts` | search from the home page, a hit and "no users found" | yes |
| `tests/e2e/settings-profile.test.ts` | update name/username; change password; change email by code | yes, except "update their profile photo" |
| `tests/e2e/onboarding.test.ts` | sign up by link and by short code; log in; reset password by link and by code | yes; the three GitHub tests wait on the owner |
| `tests/e2e/error-boundary.test.ts` | the root error boundary | yes |
| `tests/e2e/static-files.test.ts` | files in `public/img` and `public/favicons` served, missing ones 404 | yes |
| `tests/e2e/2fa.test.ts`, `passkey.test.ts`, `note-images.test.ts` | two-factor, passkeys, note images | no |

What the suite needs from the port, which shapes the port's server:

- The fixtures in `tests/playwright-utils.ts` write straight into the database with the original's Prisma client
  (`insertNewUser`, and `login`, which creates a Session row and signs an `en_session` cookie with
  `createCookieSessionStorage` and `SESSION_SECRET`). So the port must use the same tables and the same cookie format and
  secret, and for the Postgres run the test process's Prisma client must be generated from the Postgres schema copy
  and pointed at the port's database (`DATABASE_URL`).
- Sign-up, reset and change-email tests read the emailed code from `tests/fixtures/email/<address>.json`, which the MSW
  Resend mock writes inside the server. The port's server, in its test mode, writes the same JSON to the original's
  `tests/fixtures/email/` (a path passed by environment) instead of sending mail.
- Run from `deploy/epic-stack/old`: `PORT=<port's port> npx playwright test <specs> --retries=0`. Do not set `CI=true`:
  it turns on two retries, which would hide a flaky port.

## Server read and write shapes this port exercises

Names from the Markless goal note `notes/T002-server-split.md`, used only here:

- **S1** a server read driven by browser state: `/users?search=` if the search box re-reads results as you type
  (the original's `autoSubmit`).
- **S2** a server read used only before the page is shown: profile, notes list, note view, settings.
- **S3** a plain export of a `.tsrx` file that reaches server code: the original shares the editor's schema between the
  component (`+shared/note-editor.tsx`) and its server action.
- **S4** every server read written twice (page render and browser fetch): note list plus note view on in-app navigation.
- **S5** a secret not read from `process.env` reaching the browser: the original copies chosen env values to the browser
  through `getEnv()` (`app/utils/env.server.ts`); the port must not widen that.
- **S6** dev server and build disagree about server-only code: Prisma's client imported by a page module.
- **S7** a browser-capable SDK given a secret: not exercised here (email is a plain `fetch` with a key from `process.env`).

## Cross-route scenarios, by hand and by test

1. Edit a note's title; the notes list beside it, `/users/kody` and `/users?search=k` (ordered by latest note) all show the
   change without a reload.
2. Change the name in `/settings/profile`; the header's user menu, `/users/kody` and search results show the new name.
3. Change the username; the old `/users/<old>` is a 404 and every link in the header points at the new one.
4. Delete a note from its page; the list drops it and the page lands on the notes index.
5. Start saving a note edit, then click three other notes in the list within a second: the save lands once, no list or
   page shows the old title, nothing shows an error.
6. Save a note on Postgres and on SQLite, then reload the list: same order on both (item 5 of the table above).
7. Search, open a user, press back: the search box and results are as they were. Open a note, press back: the list
   scroll position and selection return.
8. In `/settings/profile` "sign out of other sessions" with a second browser signed in: the second one is signed out on its
   next navigation.

### Scenario results (2026-12-21)

Run in Chromium by a script (`.dbg/scenarios.mjs`, not committed: it signs in as kody and edits), against a third
instance of the port on :47360 with its own copy of the seed (`manual.db` for SQLite, database `epic_manual` for
Postgres), so the check's two servers are not touched. Same result on both databases:

1. Pass. After the edit the list beside the note shows the new title, no document reload happened (a marker set on
   `window` survived), and `/users?search=k` lists kody first.
2. Pass. The header's user menu, `/users/kody` and the search card all read "Kody Koala" after Save.
3. Pass. The header links `/users/kodyk`; `/users/kody` answers 404.
4. Pass. The list drops from 13 to 12 links, the toast "Your note has been deleted." shows, the page is the notes index.
5. Pass. Save, then three note clicks 250 ms apart: the title is saved once, no list shows the old title, no page
   error; the last click's note is shown.
6. Pass, and the same order on both databases after two edits: Basic Koala Facts, Onewheel Tricks, Coding Dilemma,
   Coding Mentorship, Koala Fun Facts, Skiing Adventure, Code Jam Success, Koala Conservation Efforts, Game day, then
   the two edited notes last (see "Both databases", row 5: this is the original's own order on SQLite).
7. Pass. Back from a user to `/users?search=a` shows "a" in the box and the same 6 results. The note list's own scroll
   (scrolled to 120 px, then "Game day" clicked) is not reset by opening a note and is kept on Back, as in the original
   (the original: 120, 480 after the click scrolls the link into view, 480 after Back; the port: 120, 346, 346; the
   difference is how far the click scrolls the link into view).
8. Pass. "Sign out of 1 other sessions", then "Are you sure?": the second browser's next navigation lands on `/` signed
   out (the original's `getUserId` sends a visitor whose session is gone to `/`).

## Plan command

Not run in this preparation. `plan` needs the original running (`plan needs --old <origin>`, `src/plan/command.ts:17`) and
opens pages in a browser. Run it later from the new app's folder:

```bash
node ../../src/cli.ts plan --old http://localhost:47340 --source ../../deploy/epic-stack/old
```

Known gap before it runs: the original's `app/routes.ts` builds its routes with `autoRoutes()` from
`react-router-auto-routes` (nested folders, `_layout.tsx`, `+shared/`). The migrator's route reader
(`src/source/routes/config.ts:30-77`) knows `@react-router/dev/routes` helpers and `flatRoutes`, not `autoRoutes`, so the
source route list will most likely be empty and only crawled links will be planned. That is a migrator fix of its own,
with a small neutral fixture, before the port relies on `--source` routes.

## Risks found in the source

1. Two Prisma providers from one set of models: schema, migrations (with seeded rows in SQLite syntax) and TypedSQL are all
   SQLite-only (`prisma/schema.prisma`, `prisma/migrations/20250221233640_init/migration.sql`, `prisma/sql/searchUsers.sql`).
2. The test suite reaches inside the server: database rows written by the test process, a signed session cookie, and
   emails read from files the server's mocks write (`tests/playwright-utils.ts`, `tests/mocks/utils.ts`,
   `tests/mocks/resend.ts`).
3. Route discovery: `autoRoutes` is not read by the migrator (above), and several pages are nested layouts with outlets
   (`users/$username/notes/_layout.tsx` around the note pages, `settings/profile/_layout.tsx` around settings).

## Set-up

All commands from the repository root unless a `cd` says otherwise.

1. `deploy/epic-stack/fetch-old.sh` on Node 24.22 (the original asks for `^22.18.0`; it installs, builds and runs on 24
   without a change). `npx prisma db seed` once in `deploy/epic-stack/old`, the file kept as `~/.mm-pg/epic-stack/seed.db`
   (kody plus five faker users, 21 notes, 28 note images).
2. Postgres 17 (Homebrew) in its own cluster: `initdb -D ~/.mm-pg/epic-stack/pg -U postgres --auth=trust`, port 55442,
   database `epic_new`. Migrated with `prisma migrate deploy --schema prisma/postgres/schema.prisma` (from
   `examples/epic-stack-markless`), then filled from the same seed file with `scripts/seed-postgres.mjs` (rows copied
   in rowid order, so ids and order match) and dumped to `~/.mm-pg/epic-stack/seed.dump`.
3. `deploy/epic-stack/local.sh db|reset|old|new [sqlite|postgres]|stop`: old on :47340, new on :47350, both
   `NODE_ENV=production MOCKS=true` with the original's own made-up `.env` values and the request recorder
   (`src/check/record-server.cjs`). `reset` copies the seed to `old/prisma/data.db` and `~/.mm-pg/epic-stack/new.db` and
   restores `seed.dump` into `epic_new`.
4. `PLAYWRIGHT_TEST_BASE_URL=1` on both servers. Without it the original in production allows 10 posts a minute to
   `/login`, `/signup`, `/verify`, `/onboarding`, `/forgot-password`, `/reset-password` and `/settings/profile`, and its
   own spec run fails 6 tests with 429s (measured: 13 passed, 6 failed). With it (as its own `webServer` setting
   `NODE_ENV=test` does) the limits are 10,000 times higher. The port has the same limiter and reads the same variable.
5. The original's own specs against the original, in scope (`PORT=47340 npx playwright test <6 specs> --retries=0
   --workers=8`): 18 of 19 pass; the one failure is a GitHub test (`logs user in after GitHub OAuth...`), flaky on
   the original itself.
6. The new app: `npm create markless@latest` (create-markless 0.25.0, full-stack starter, node format). Its `npm install`
   failed with ERESOLVE (see problems below); the app's `package.json` carries `"typescript": "$typescript"` in
   `overrides` until the Markless fix lands.
7. `plan --old http://localhost:47340 --source ../../deploy/epic-stack/old` (after the autoRoutes reader fix,
   33dbe6dd): 64 routes (crawl and sitemap), source routes from `app/routes`, guards on `/settings/*`, `/me`, the note
   editor and the auth pages. Its starter `auth.json` was wrong (see problems); `migrate-auth.json` is written by hand:
   kody signs in on `/login` (`SIGNED_IN_USERNAME=kody SIGNED_IN_PASSWORD=kodylovesyou`, the seed's public values).
8. Route iterations: `deploy/epic-stack/check-routes.sh sqlite|postgres <group>:<route>...` checks one route at a
   time: it stops both servers, resets both databases from the seed, starts old and new (`local.sh new` builds first
   when a source is newer than the build), and runs `check --route <route>` with `--no-nav-timing --no-slow-network
   --no-psi` under `timeout 2400` (40 min; `ROUTE_LIMIT` to change it). One line per route is appended to
   `~/.mm-pg/epic-stack/routes-<db>.log` as it ends; the check output and the route's findings
   (`deploy/epic-stack/progress.mjs --route=<route> -v`) go to `~/.mm-pg/epic-stack/route-logs/<db>/`. The final
   `check --all` runs, once per database, keep navigation timing and the slow-network table.
9. The mocked GitHub's users live in `deploy/epic-stack/old/tests/fixtures/github/users.0.local.json`, which the
   original's specs delete and write anew. The seed connects kody to one of them, so `reset` puts that user back
   (`~/.mm-pg/epic-stack/seed.github.json`: the file as last written, with the seeded connection's id). Until 17:35 on
   2026-12-21 it was missing: the original answered `/settings/profile/connections` with a 500, and every "Login with
   GitHub" press in iterations 1-12 met a user unknown to both apps, so it went to onboarding instead of signing kody in.

### How the port is built

- Data: Prisma 6.19 as the original, two schemas with the same models (`prisma/sqlite`, `prisma/postgres`), each
  generating its own client into `node_modules/@epic-port/prisma-*` (so Nitro traces it as a package instead of
  bundling it); `server/db.ts` picks the client by `DATABASE_URL` (`file:` or `postgres://`).
- Postgres differences, each written once: quoted names and real timestamps in the seeded rows of the migration; the
  user search as raw SQL per database (`ILIKE`, `NULLS LAST`); a `seq` insertion number on `User` and `Note` in the
  Postgres migration only (models unchanged) so the note list and search ties keep SQLite's insertion order.
- Sessions: `server/cookies.ts` signs and reads cookies exactly as React Router's `createCookieSessionStorage`, so the
  original's test fixture `login()` (which signs an `en_session` cookie with the original's code) signs the port in.
- Pages: each page loads its data with `computed(async () => load(name, url, params))`; `lib/load.ts` runs the loader
  directly on the server and fetches `/api/load/<name>` in the browser when the page loads again after a save. Every
  answer carries the root data (user, toast, honeypot) and the page's own, so the header follows a name change.
- Form posts and resource routes keep the original's addresses: the middleware hands POSTs to `/login`,
  `/users/:u/notes/:id`, `/settings/profile` and the rest, and GETs to `/resources/*`, `/robots.txt`, `/sitemap.xml`,
  `/me`, to `server/routes.ts`. A form's browser half asks for JSON and gets a redirect back as `{ redirect }`.
- MOCKS: `server/mocks.ts` (msw) answers Resend (writing `EMAIL_FIXTURES_DIR/<to>.json`, which local.sh points at the
  original's `tests/fixtures/email`), the storage GETs (from the original's `tests/fixtures/images`) and Pwned Passwords.
- Postgres spec runs: the specs' fixtures use the original's Prisma client, so `deploy/epic-stack/test-client.sh
  postgres` generates it from the Postgres schema copy before the run and `test-client.sh sqlite` restores it after.

## Iterations

| # | Time | Green (SQLite) | Green (Postgres) | What the check caught, and what changed |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-21 09:50-10:57 | 0 of 41 results, stopped | - | First `--all`, stopped by the planner: most pages were not written yet. Showed the Markless "Updated" announcer, focus and error status after an invalid submit, the checkbox, the theme switch (all fixed). |
| 2 | 11:08-13:20 | 0 of 6 | - | Sign-in group on the build before fd07397e. Forms posted multipart (now urlencoded), code field width/clip/ring, GitHub button left the page, `/forgot-password` sent a signed-in user home (2230b755). Stopped in the navigation-timing stage. |
| 3 | 13:19-13:40 | `/login` cut at 20 min | - | Signed out, `/login`: "Remember me" (a check defect, fix branch below), router timing and data addresses (proposed below), passkey (proposed below). |
| 4 | 13:41-14:19 | `/login` red, 38 min | - | Signed in, `/login` is the home page: logo tooltips were never rendered, the user menu had no closing animation and did not hold the page behind it, sign-out loaded a new document (all fixed in 4585df09). The menu link "is not on the page" for part of the run: cause not found yet. By hand: a press outside the menu threw and left it open (fixed), and a toast never leaves the page (Markless limitation 6, open). From here sign-in pages are checked signed out and `/` once signed in. |
| 5 | 14:29-14:59 | `/login` (18 min), `/signup` (12 min), signed out: red | - | Nothing new to fix in the port. What is left is the checker's (problems 4-6), GitHub's 500 (Markless limitation 5), and proposed differences 2, 4, 5 and 6. From here the measuring stages (Lighthouse, first interaction, navigation, slow network) wait for the final `--all`. |
| 6 | 15:00-15:19 | `/verify` (19 min, both roles): red | - | Space did not choose a user menu item; the hidden `type` and `target` fields were not marked invalid (the build had warned: `MARKLESS_TEMPLATE_EXPRESSION_STATIC`; no such warning is left); the code field kept refused characters. All fixed in feb1e821. Ran before the checker's React Router fix, so its request addresses still show. |
| 7 | 15:19-15:42 | `/forgot-password` (10 min), `/reset-password` (7), `/onboarding` (6), signed out: red | - | The checker's React Router fix removed every `.data` address difference. Found while reading them: the port never showed the original's progress bar on slow navigations and submits; it does now (`lib/progress.ts`), by hand the same steps at the same times as the original for links, search, sign-in, and none for `/forgot-password` (a fetcher there). Its 0.3 s fade-out is missing when the whole page changes. Left: checker problem 4 (script rewrites), controls the checker loses on the original, proposed differences 2, 4, 5, 6. |
| 8 | 15:42-16:05 | `/` (23 min, both roles): red | - | The "User menu is not on the page" findings of iteration 4 are gone, now that sign-out happens in place. New: a link to the page already shown did not go back to the top (fixed), and by hand: opening a note sent the window to the top where the original keeps it (fixed, `<Link scroll={false}>`). Left: the `/api/load` reads (the checker's fix 38874f3a came after this run started), a lost control on the original, one logo measured mid-animation (81 px against 80; both 80 once settled), proposed differences 4 and 7. |
| 9 | 16:05-16:34 | `/users` (29 min, both roles): red | - | Pressing Search moved the focus to the box (Markless's router focuses the page's autofocus field; the port gives the focus back), the theme button kept its own idea of the theme after a save, and its form kept a `redirectTo` field the original drops once scripts run. All fixed in fde63572. Left: "first change 1 ms" on typing (checker problem 4, React writing the same values again), a lost control (checker problem 7), proposed difference 6. |
| 10 | 16:34-16:53 | `/users?search=kody` (19 min, both roles): red | - | Signed in, the port was signed out for the whole click-through stage; the original was not. Cause not found; session rows are recorded from iteration 11 on. Else only checker problem 4. |
| 11 | 16:53-17:13 | `/users/kody` (20 min, both roles): red | - | Nothing to fix in the port. Left: proposed difference 6, checker problems 4 and 7, and a new one (8): the check signed its own session out, on both sides, after the "moved clock" stage. |
| 12 | 17:13-17:33 | `/about` (21 min, both roles): one red each | - | Both are checker problem 4 in the control parity stage ("changes form, the page"). Nothing to fix in the port. |
| 13 | 17:33-17:56 | **`/does-not-exist` signed in: green** (the first), signed out one red | - | The red is checker problem 4 in the control parity stage, fixed after this run started (f0d32590). |
| 14 | 17:56-18:12 | `/users/kody/notes` cut 14 min in, no result | - | Stopped with the rest of the round: the machine's queue is shared, one job at a time for now. |
| 15 | 18:30-18:46 | `/does-not-exist` (16 min): red again, both roles | - | One more of checker problem 4: React puts a hidden copy of the pressed button into the form for an instant, read as "changes form". It hits every page with the theme button, so the round was stopped and the checker fixed first. Why the signed-in half was green in iteration 13 with the same fault present is not known, so that green does not count. |
| 16 | 18:48-19:01 | **`/does-not-exist`: green, signed in and signed out** (13 min) | - | With the checker fixes of problems 4-8 (local checkout) and without the measuring stages. check exits 4: all it checked is green, but one route is never an overall green. |
| 17 | 19:01-19:16 | **`/about`: green, signed in and signed out** (15 min) | - | Same checker and stages as 16. |
| 18 | 19:16-19:34 | `/users/kody` (18 min, both roles): red | - | The role stays signed in now, and Logout is said to be left alone. Nothing to fix in the port. Left: proposed difference 6 (one step per role), and tapping "Edit profile" on a phone, which lands on the same page but for the number of other sessions (checker problem 9). |
| 19 | 19:34-20:03 | `/users?search=kody` (29 min, both roles): red | - | Signed in: checker problem 10, the click-through stage ran against the original. Signed out: "changes form" on five key presses in the search form, which the checker's own detection does not show by hand; to be seen again. |
| 20 | 21:20-21:37 | `/users?search=kody` (18 min): **signed in green**, signed out red | - | The "changes form" of iteration 19 was the port's fault: pressing Search again without changing the words asks the server again in the original and did nothing in the port. By hand (theme cookie changed behind the page, then Search pressed or Enter in the box): the original shows the new theme, the port did not. Fixed in `pages/users/index.tsrx` (see 21). Left: `GET /api/load/users` after the theme switch in "type coffee, then press System": checker problem 6, third commit. |
| 21 | 21:49-22:10 | `/users?search=kody` (21 min, both roles): red | - | Iteration 20's fix (65cd3db8) broke the search itself: typing new words and pressing Enter or Search at once went nowhere. It used a submit handler in the markup, and Markless follows a GET form in place only when no submit handler is on or around it (by design). The by-hand test had not covered new words sent at once. Now a plain listener (`lib/repeated-search.ts`); 12 ways of searching (new words with Enter, the button, a blur, the typing pause; the same words once and twice; from `/users` and from `/users?search=kody`) end alike on both, with as many loads. Everything iterations 19 and 20 reported is gone; nothing else was red. |
| 22 | 22:13-22:34 | `/users?search=kody` (20 min, both roles): red, one finding | - | The search works again. Left in both roles: `GET /api/load/users` after "type coffee and press Search". Both sides load the results twice there (the press, then the timer the typing set); the checker leaves out both of the original's as its router's own requests and counted the port's second. Checker problem 6, fourth commit; nothing to change in the port. |
| 23 | 22:38-22:59 | **`/users?search=kody`: green, signed in and signed out** (20 min) | - | Port a0c8fd80, local checker acf8da06, without the measuring stages (exit 4: green, one route only). |
| 24 | 22:59-23:17 | `/users` (18 min, both roles): red, the same two findings in each | - | Proposed difference 6, both times: press "Kody profile", then another profile (or go back) before the first page has arrived. The port had fetched the profile ahead and shows it at once. Nothing else is red; nothing to fix in the port. |
| 25 | 23:17-23:28 | `/forgot-password`, signed out (11 min): red, three findings | - | All proposed difference 6. By hand, with every answer held 800 ms: a link, then another link, Back or nothing, on `/forgot-password`, `/login` and `/users`. With `router({ prefetch: false })` in `vite.config.ts` all 9 end on the original's page, with the same pages asked for; the original's router does not fetch ahead either. Taken into the port; proposed differences 6 and 11 are gone. The eight cross-route scenarios and the search scripts pass again on both apps (SQLite). |
| 26 | 23:34-23:52 | **`/users`: green, signed in and signed out** (18 min) | - | Port 043b9503 (no prefetching): the four findings of iteration 24 are gone. |
| 27 | 23:52-00:11 | `/users/kody` (19 min): signed out **green**, signed in red, two findings | - | Difference 6 is gone. Both findings are the checker's (problems 11 and 12): it pressed the user menu's trigger as a link to the profile, and it read the Mac's scrollbar fading out as the theme button's answer. By hand a theme press changes the same pixels on both apps, three times of three. To be checked again at the end of the loop. |
| 28 | 00:11-00:22 | **`/forgot-password`, signed out: green** | - | Port 043b9503. |
| 29 | 00:24-00:30 | **`/signup`, signed out: green** (6 min) | - | Port 043b9503. |
| 30 | 00:30-00:39 | `/login`, signed out (9 min): red, seven findings | - | Two are proposed difference 2 (the passkey button's error text). Three pictures: reached from `/` the focus stayed on "Log In", where the original's goes to the Username field; the port's rule "leave the focus after a search" was too wide and now only holds for a field that was on the page before the press. Two taps: "Log In" on `/login` itself loads the page again in the original (proposed difference 4); the port now does so on every page with a link to itself (`lib/again.ts`), the repeated search of iteration 21 included. By hand, both apps alike: 8 links to the page shown (theme changed behind the page), the focus after 6 links, a link pressed after signing out elsewhere (this showed a fault: the address to come back to was the data endpoint's; fixed in `api/load`), typed text kept on 3 forms, the search scripts and the eight scenarios. |
| 31 | 00:39-00:57 | `/verify` (18 min, both roles): red, one cause | - | The caret in the code field blinks for ever; after an empty submit the check saw it at another point of its blink on each side (checker problem 5, second commit). By hand the focus, the slot's ring and the caret behave alike. |
| 32 | 00:57-01:06 | `/reset-password`: signed out red, signed in says nothing | - | Signed out it goes to `/login`: proposed difference 2, and one fault of the port from iteration 30: the passkey button's form counted as "the same search once more" and loaded the page again; the rule now asks for a search field. Signed in it goes to `/`. While one route is checked, every page but that route and the switched ones (`markless-migrate switch`, green pages only) is answered by the original, there with the port's sign-in, which it does not know: the two user-menu findings are of the original's signed-out home page (seen by hand: with a session of the port the original's `/` offers "Log In"; by hand the menu opens on both). `--all` alone does not change that; `/` has to be green and switched first. (An earlier version of this line took the script sizes as proof and said `--all` would settle it; both were wrong.) Checked signed out only until then |
| 33 | 01:24-01:29 | **`/onboarding`, signed out: green** (5 min) | - | Port 5a21ae84. |
| 34 | 01:29-01:51 | `/` (22 min, both roles): red | - | Script run at load, signed out: 292.5 kB of 290.0 allowed. The logo list cost 187 kB of it, because all rows shared one tooltip state; each logo now holds its own, as in the original (`components/logo.tsrx`): 103 kB, the original 284. A "Remix" tooltip on the port only (signed in): it opened when a logo scrolled under a resting pointer; a real move is needed now, as in the original. Comparing 14 tooltip cases by hand found more, all fixed: Escape and scrolling close one, a press does not open it again, it goes below a logo with no room above, it has its closing animation. Logo boxes a row or column off, signed out only: one is 99 px for 96, so the port was read while the logos still rolled in, and those not yet shown shifted the numbering; to be seen again. |
| 35 | 01:51-02:10 | `/users/kody/notes` (18 min, both roles): red | - | Script run at load, signed out: 267.7 kB of 264.7 allowed. A list row that works something out from the page's data (an address, an image set) makes Markless run the page's whole rendering code at load; the rows of the note list, a note's images and the user search are components of their own now. By hand: notes 268 -> 135 kB, a note 327 -> 153, `/users` 250 -> 123 (the original about 260). Signed in: "Notes" in the user menu, pressed on the notes page itself, dropped the menu at once and lost the focus; it closes with its animation now and gives the focus back, and after going to another page the focus is on the menu's button as in the original (18 cases by hand). All by-hand scripts and the eight scenarios again: alike. |
| 36 | 02:10-02:27 | `/users/kody/notes/d27a197e` (17 min, both roles): red | - | Script run at load, on the build before iteration 35's fix (312 kB; 153 by hand since). Signed in, on both apps alike: "signed out by the end", which it was not: the note itself was gone, so "Delete", "Edit" and its age were. Some stage after the probes (they still saw Delete) deleted it in the role's shared session, and the stages after that compared two "No note" pages. Which one is not known yet; the next run is watched (`note-watch.sh`). Nothing else was red. |
| 37 | 02:27-02:52 | `/users/kody/notes/new` (24 min, both roles): red | - | Signed out (it goes to `/login`): proposed difference 2 only. Signed in: Reset put the fields back but broke the page (Markless limitation 9: an element handle of the same name in the search bar); the editor's handle has its own name now, 14 ways of pressing Reset by hand are fine. "Required" missing under the fields: Markless limitation 5, not released. "Remove image 2" painting less on the port: the same pixels and scroll positions by hand, twice on each; to be seen again. |
| - | 02:52-02:59 | `/users/kody/notes/d27a197e/edit`, `/settings/profile`: not checked | - | WebKit (the iPhone taps) stopped starting: the Mac's window server restarted at 02:49 and left it at the login screen. The loop goes on without the iPhone (`NO_IPHONE=1`); every such line says so, and those routes still owe the iPhone taps. |
| 38 | 03:01-03:24 | `/settings/profile`, no iPhone taps (23 min, both roles): red | - | Signed out: proposed difference 2 only. Signed in: two causes in the set-up, none found in the port. "Sign out of 8 other sessions" against 3, in nearly every reading of the page: the signed-out half presses "Login with GitHub", which signs Kody in, oftener on the original. And "Change profile photo" (out of scope, answered by the original) ended signed out: the original drops a session cookie it does not know, and on one host that is the port's too. From iteration 40 on both databases hold Kody at 40 sessions (`sessions.*.sql`, applied by `local.sh reset`), and the original is asked for at 127.0.0.1, the port at localhost. To be checked again. |
| 39 | 03:24-03:46 | `/settings/profile/password`, no iPhone taps (22 min, both roles): red | - | Signed out: proposed difference 2 only. Signed in: two Android taps ("Cancel", "Edit Profile") that land on `/settings/profile`, whose session count differed as in iteration 38; the readings differ only past the part the report prints, so that cause is likely, not seen. To be checked again on the new set-up. |
| 40 | 03:46-04:08 | `/settings/profile`, no iPhone taps, new set-up (22 min, both roles): red | - | The rendering, picture, layout and accessibility findings of iteration 38 are gone; 20 of 20 interactions. Signed out: proposed difference 2 only. Signed in: "Change profile photo" (3 findings; the page is out of scope, new proposed difference 14), and Android taps on five other links that end on the same page with a line of the settings page differing past what the report prints. By hand on a phone both apps show the same lines before and after those taps, so something in the data differs by then; the check now names the line (`fix/touch-names-the-missing-line`, 5920610f), to be read at the next run. |
| 41 | 04:08-04:26 | `/settings/profile/password/create`, no iPhone taps (18 min): **signed in green**, signed out red | - | Signed out: proposed difference 2 only. |
| 42 | 04:29-04:51 | `/settings/profile`, no iPhone taps (22 min, both roles): red | - | The line the taps lacked is "Sign out of 39 other sessions": the set-up's again. The number was made up for on a sign-in and not on a logout, so it stood at 38 until the next sign-in, at another moment on each side (by hand: 39, then 38 after someone else signs in and out, on both apps). `sessions.*.sql` make up for a logout too now; signing out of the others still ends at "This is your only session". That one press of that button, or of "Delete all your data", sends nothing was looked at first: 12 of 12 ways on each app. Left then: proposed differences 2 and 14. |
| 43 | 04:51-05:12 | `/settings/profile/password`, no iPhone taps (21 min): **signed in green**, signed out red | - | Signed out: proposed difference 2 only. The two taps of iteration 39 are gone. |
| 44 | 05:12-05:32 | `/settings/profile/change-email`, no iPhone taps (20 min): **signed in green**, signed out red | - | Signed out: proposed difference 2 only. |
| 45 | 05:32-05:44 | `/users/kody/notes/d27a197e`, no iPhone taps: **signed out green**, signed in ended by hand | - | The watch (iteration 36) saw it: the note goes at the end of the journeys stage, first on the original and 6 s later on the port, when the check replays the steps that end the session or delete, for real and in a session of their own. Every stage after that compared two "No note" pages (checker problem 13). To be run again with the data put back. |
| 46 | 05:44-06:07 | `/users/kody/notes/d27a197e/edit`, no iPhone taps (22 min, both roles): red | - | Signed out: proposed difference 2 only. Signed in, nearly all one thing: "changes form in main", where React writes the same text and the same rows again and the port leaves them (watched by hand: Reset on an untouched form makes 27 writes on the original that end where they began, none on the port); checker problem 4, one more commit. "Add image" also painted more on the original; the checker's own replay by hand paints the same area on both, cause not known, to be seen again. |
| 47 | 06:19-06:37 | **`/users/kody/notes/d27a197e`: green, signed in and signed out**, no iPhone taps (18 min) | - | With the note put back after the deleting steps (gone 1 s on the original, 3 s on the port, by the watch), so the stages after the journeys compared the note's page. |
| 48 | 06:37-07:02 | `/users/kody/notes/d27a197e/edit`, no iPhone taps (24 min, both roles): red | - | Signed out: proposed difference 2 only. Signed in: Reset on an untouched form, five ways, alone is left ("Add image" is gone, the larger painted area with it): the original builds equal rows anew, which differ in a style's spacing, a comment and a random mark of its form library; checker problem 4, one more commit. Typing first, by hand, showed two faults of the port that no check had reported, both fixed: Reset left a typed-over image description as it was (the rows are new ones now, as the original's), and a chosen file showed no preview (Markless limitation 10). Four cases by hand alike on both; the editor's other scripts and the eight scenarios again. |
| 49 | 07:24-08:02 | `/users/kody/notes/d27a197e/edit`, no iPhone taps (39 min, 10 of them in the queue; both roles): red | - | Signed out: proposed difference 2 only. Signed in: Reset is gone; one finding, the set-up's: `restore.sh` put a deleted note back at the end of the table, and the note list shows rows as stored, so "Basic Koala Facts" stood last on the original and first on the port. Rows go back with their row ids now. To be checked again. |
| 50 | 08:02-08:35 | `/users/kody/notes/new`, no iPhone taps (32 min, both roles): red | - | Signed out: proposed difference 2 only. Signed in: Reset and "Remove image 2" of iteration 37 are gone. Left: "Required" missing under the two fields after an empty Submit (two findings; Markless limitation 5, fixed on its branch, not released), and a 16 px strip at the form's right edge after a press: the form's own scrollbar fading on a Mac, checker problem 12 for a part that scrolls by itself. Nothing left to fix in the port. |
| 51 | 08:35-08:52 | **`/users/kody/notes`: green, signed in and signed out**, no iPhone taps (17 min) | - | Script run at load 132 kB signed out (268 at iteration 35; the original 253). |
| 52 | 08:55-09:16 | `/settings/profile`, no iPhone taps (21 min, both roles): red, proposed differences only | - | Signed out: proposed difference 2. Signed in: the three findings of proposed difference 14; the five taps of iterations 40 and 42 are gone. Nothing left to fix in the port. |
| 53 | 09:16-09:38 | `/`, no iPhone taps (22 min): **signed in green**, signed out red | - | The script weight (101 kB at load, the original 278) and the tooltip of iteration 34 are gone. Signed out: logo boxes only, at 1280 and 390 px, and here the original's logos measure 97 and 81 px too: both apps were measured while the logos rolled in (checker problem 14). Nothing left to fix in the port. |
| 54 | 09:38-09:53 | **`/users/kody`: green, signed in and signed out**, no iPhone taps (15 min) | - | The scrollbar and menu-link findings of iteration 27 are gone. |
| 55 | 10:12-10:33 | **`/`: green, signed in and signed out**, no iPhone taps (21 min) | - | With the controls measured after the logos have rolled in. |
| 56 | 10:33-10:40 | `/login`, signed out, no iPhone taps (7 min): red, a proposed difference only | - | Proposed difference 2 (two findings). The focus after a link and the link to the page shown, iteration 30, are right now. Nothing left to fix in the port. |
| - | 10:43 | - | - | Someone logged in at the Mac's screen and WebKit starts again. The routes checked without the iPhone that need nothing else get its taps alone (`IPHONE_TAPS=1`: the presses on the original, which name what is tapped, and the taps; every other stage left out); `/reset-password`, the edit and the new-note page run whole, with the iPhone. |
| 57 | 10:40-10:58 | `/verify`, no iPhone taps (18 min): **signed in green**, signed out red | - | The caret findings of iteration 31 are gone; what is left signed out was not read yet. |
| - | 11:00 | - | - | The owner chose loading linked pages ahead (differences 6 and 11): the port has Markless's default again. With it every first link press asked `/api/load` once more: the port's own listener took a page shown at once for "a link to the page already shown"; it compares with the address from before the press now, and no link press makes a second request (8 links, right after the load and later). Ten quick series of presses (another link, two more, Back, Edit then Back, answers held 0 and 600 ms) end on the right page. Check rounds stop here for a round on how the port feels, on the owner's word. |
| 58 | 11:10-12:33 | how the port feels, by hand on SQLite, 100 ms added to every request | - | On the owner's word, both apps side by side, 39 presses a round, each timed to its first change and its result, with what is rebuilt, reloaded, animated; page changes filmed and compared picture by picture (a seeded 50 ms avatar flash is caught). Found and fixed: toasts never closed and went with the page (one toaster in the document now, by sonner's rules); the loading bar ran after pages already shown; the user menu lost its closing animation when an item led elsewhere and on Logout, and the focus after a press outside; a search on a slow connection showed no spinner and did not dim the results; the code field of `/verify` did not work box by box (typing replaces, arrows, Backspace). Not found: any press that rebuilds or flashes header, avatar, sidebar or footer where the original keeps them. Settled pages: no press answers clearly later than the original, most sooner (Back 10-45 ms against 135-185, note switch 95 against 198). The list is in `~/fleet/reports/feel-epic-stack-port.md`. |
| 59 | 12:33-12:51 | `/users/kody/notes`, with iPhone taps (18 min, both roles): red | - | Difference 6 (intended), two findings a role. And one of iteration 58's own: the toaster's place had moved behind the user menu, so with the menu open its region was read after the menu and not before; it is back in the layout (toasts still go from page to page), the page's tree with the menu open is the original's again by hand. |
| 60 | 12:55-13:14 | `/users/kody/notes`, with iPhone taps (18 min, both roles): red, difference 6 (intended) only | - | Two findings a role; nothing else, the toaster's place included. |
| 61 | 13:14-13:34 | `/users/kody/notes/d27a197e`, with iPhone taps (21 min): red, difference 6 (intended) only | - | Three findings a role. |
| 62 | 13:34-13:52 | `/users`, with iPhone taps (18 min): red, difference 6 (intended) only | - | Two findings a role. |
| 63 | 13:52-14:09 | `/users/kody`, with iPhone taps (17 min): red | - | One finding a role, in the shape of difference 6 but for one thing, so not taken into the accepted list: after a link and Back before its page had come, the loading bar was still there. By hand on a slow connection it stayed for good. The bar ended only when a new page was shown; it ends with the navigation now unless another press is loading. 16 of 16 called-off presses, and it still comes after 0.6 s on a slow link. To be checked again. |
| 64 | 14:26-14:44 | `/users/kody`, with iPhone taps (18 min): red, difference 6 (intended) only | - | The loading bar is gone from it. One finding a role, Back after a link, with what comes of being on that page still: the pressed link's hover colour fades, and signed out the theme button says "Light" where a reload says "System": the original's `getTheme` answers `light` to a request without any cookie (`app/utils/theme.server.ts:8`), the port has it so, and only a first page shows it. Both taken into the accepted list by exact text; with the bar, another page, an error or any other line they stay red (tried). |
| 65 | 14:44-15:07 | `/`, with iPhone taps (23 min, both roles): **green** | - | |
| 66 | 15:07-15:15 | `/login`, signed out, with iPhone taps (8 min): red, six findings | - | Three are difference 6 (recorded), two the missing passkey button (difference 2, the owner's to decide). The sixth, "Login with GitHub" after arriving from `/`, says the header's "Log In" changes colour while the page changes. The colour is the same on both apps; looking into it by hand showed a **real fault the check does not name**: with the mocked GitHub the port ended on `/` still signed out on screen, three times of three. The router had fetched `/` ahead once more after the form's POST, and the sign-in's second step was a GET, which drops no fetched page. The second step is sent as a POST now (it starts a session): signed in after 230 to 400 ms, three of three; the original 250 to 430. A visitor sent back by the real GitHub loads a whole page and was never affected. Also: `lib/progress.ts` added its two navigation listeners again on every navigation; it adds them once now. To be checked again. |
| 67 | 15:15-15:26 | `/forgot-password`, signed out, with iPhone taps (10 min): red, difference 6 (intended) only | - | Three findings: Back after a link, and twice "Back to Login" then the header's "epic notes", which is on both pages, so the sign-in page is seen on the way for about 0.15 s. That is difference 6 in a form not met before. It is recorded with the page seen named; another page on the way, two pages, or the original showing it too stay red (tried). |
| 68 | 15:26-15:32 | `/signup`, signed out, with iPhone taps (7 min): **green** | - | |
| - | 15:33 | loop stopped during `/verify` | - | Two builds, the port's and the by-hand copy's, shared one `node_modules/.nitro` folder and ran at the same time, so the port's build could hold files of both. The copy has its own `node_modules` now. Taken along: Search pressed again with the same words asked the server twice where the original asks once (the port asked at the submit, and again at the link press the router makes of a search); it asks once now, by hand on both apps. `/users` is to be checked again. |
| 69 | 15:39-15:52 | `/login`, signed out, with iPhone taps (14 min): red | - | The "Log In" colour is gone, so it came from the sign-in fault of iteration 66. But the check named the callback sent as a POST: the original sends one POST and a GET. Changed: the server answers the button's POST with the redirect itself where it leads to the sign-in's own next step, so the browser follows it within the same request, and the router drops the pages fetched before once that request has ended. One POST and one GET as in the original, signed in three times of three (210 to 480 ms). Left: difference 6 (recorded) and the passkey button (difference 2). |
| - | 16:05 | - | - | From the speed comparison (`bench/epic-navigation`, port at 3f8bba61): after a switch to a note loaded ahead, the port asked `/api/load/note` for the **new note's address with the old note's id**. The port's fault, not Markless's. Markless writes the next page's address at the press, while the old page is still shown for a moment. The port's own listener for "a link to the page already shown" compared with that new address and asked the old page to load again (gone since 1f3eeadf, 11:06), and `lib/load.ts` took the address from the address bar and the id from the page. The second half was still there: it takes both from the page now, so they cannot differ. Nothing could be saved to the wrong note: `/api/load` only reads, and every form names its own address and note. The answer went to the page that was leaving. Reproduced by putting the old comparison back, with the old page still the only one listening. Tests: `test/load.test.ts`, and `deploy/epic-stack/note-loads.mjs` in a browser (13 orders of presses, Back, Forward and theme, three speeds of pressing, answers held 0 and 600 ms: no load that mixes two notes, the right note shown each time). |
| 70 | 15:52-16:22 | `/verify`, with iPhone taps (30 min, the machine busy): red, two findings | - | Neither happens by hand: at 767 px both apps give `main` the same 63.5 px margins, and Escape in the code box changes nothing on either. To be checked again. |
| 71 | 16:22-17:07 | `/reset-password`, with iPhone taps (45 min, much of it waiting for the machine): signed in **green**; signed out, where both apps show `/login`, red | - | The page itself has nothing left. On `/login`: the passkey button (difference 2), difference 6 (two findings, recorded; Back to "the page the route redirected to" is that same sign-in page), and the callback sent as a POST, which this build still had and b2adfc2b does not. |
| - | 17:25 | the loop is paused on the owner's word: the machine is needed elsewhere | - | `/settings/profile` was only queued. To do when it goes on: `/login@anon`, `/verify`, `/forgot-password@anon` again; `/settings/profile` and its three pages, edit, new, `/users?search=kody`, `/users`, `/onboarding@anon`, `/about`, `/does-not-exist`; then Postgres. |
| - | 17:30-18:00 | fast hands, by hand on SQLite: presses 80 ms apart, answers 100 ms late | - | From what the feel worker's check looks at (`check/feel`); its findings are not on this machine. **One real fault: letters typed in the search box while results are on their way are lost** (type "ko", then "dy" as the results load: the original has "kody", the port "ko"). It is Markless's: limitation 13. The same on both: theme twice, two notes, clearing the search, opening the menu and pressing Escape or an item. Two differences to propose: 15 and 16. |
| - | 18:50 | go on, on a Markless build that has the fixes | - | Markless v0.25.0 plus the fixes of limitations 5, 6, 7, 8, 9, 10 and 13 (branches named there; none released), put over the port's installed packages by `deploy/epic-stack/markless-fixes.sh <checkout>`. The port's `package.json` stays on 0.25.0, and `npm ci` goes back to it. **From here on every result is for this build, not for published 0.25.0.** Of the open Markless drafts #1815 to #1825 none has limitation 9, 10 or 13; #1819 is limitation 5's. |
| - | 19:20-20:45 | the first version of two Markless fixes was wrong | - | Markless's commit hook does not run its browser suite; run whole on the combined build, it found that the handle fix broke callbacks spread onto an element and rows in a component's children (two more places number elements), and that the condition fix refused a `@switch` calling a function of the body, which v0.25.0 accepts. Both corrected (second commit on each branch) and each branch run through the whole browser suite again. Still red there, and as often on plain v0.25.0: `entry-mark-busy`, `pending-immediate`, `save-busy`, `quiet-refresh`, `chained-async-sync-hop-csr`. **Not so for the routes: see 01:42.** |
| 72 | 20:46-20:54 | `/login`, signed out, with iPhone taps (8 min): red | - | Only the missing passkey button is left (difference 2, the owner's to decide), on its two ways in; the callback sent as a POST is gone, and the three findings of difference 6 are taken as recorded. |
| 73 | 20:54-21:13 | `/verify`, with iPhone taps (19 min): **green**, both roles | - | The two findings of iteration 70, which never happened by hand, are gone. |
| 74 | 21:13-21:23 | `/forgot-password`, signed out, with iPhone taps (10 min): **green** with difference 6 as recorded (3 findings) | - | (In `routes-sqlite.log` exit=4 is a pass on a partial run; the words "RED" beside it list the accepted findings too.) |
| 75 | 21:23-21:52 | `/settings/profile`, with iPhone taps (28 min, both roles): red | - | Signed out it is the sign-in page: the passkey (difference 2) and difference 6. Signed in: difference 6 (four new findings recorded over both roles), and the photo page the port does not have (difference 14): tapped on both phones, and one of its own, "Change profile photo", then Back at once ends on the photo page. Looked into, as it could have been a wrong page after Back: a link to a missing page is a full page load, the check queues Back inside the page, and the load can replace the page first. With the browser's own Back it is right in 42 of 42 presses on a neutral site (100 to 1000 ms a request, 0 to 1200 ms after the press) and on the port from 30 ms after the press on. Left red, not accepted: it goes with difference 14. Nothing to fix in the port. |
| 76 | 21:52-22:25 | `/settings/profile/password`, with iPhone taps (34 min, the machine busy; both roles): red | - | Signed in: difference 6 only (recorded). Signed out it is the sign-in page: the passkey (difference 2) and difference 6. Nothing to fix in the port. |
| 77 | 22:25-22:47 | `/settings/profile/password/create`, with iPhone taps (21 min, both roles): signed in **green**; signed out red | - | Signed out it is the sign-in page: the passkey (difference 2) and difference 6. Nothing to fix in the port. |
| 78 | 22:47-23:16 | `/settings/profile/change-email`, with iPhone taps (30 min, both roles): red | - | Signed in: difference 6 only (recorded). Signed out: the sign-in page, differences 2 and 6. Nothing to fix in the port; the settings pages are through on SQLite. |
| 79 | 23:16-23:48 | `/users/kody/notes/d27a197e/edit`, with iPhone taps (32 min, both roles): red | - | "Required", Reset and "Remove image" of the earlier iterations are gone. Signed out: the sign-in page, differences 2 and 6. Signed in: difference 6 (recorded) and one new finding: Logout from this page writes `MARKLESS_PRERENDER_BRANCH_MISSING` to the console twice; the visitor is signed out as should be. The same on published 0.25.0, so not from the fixes: Markless limitation 14. |
| - | 23:48-00:20 | `/users/kody/notes/new`: **no result** | - | The check stood still from 00:06 on, at the start of its journeys: no processor time, no request to either server, both servers and both browsers alive. Cause not known. Stopped by hand; checked again on the build with limitation 14's fix. |
| - | 01:08 | the build now has limitation 14's fix as well | - | v0.25.0 plus the fixes of limitations 5, 6, 7, 8, 9, 10, 13 and 14. The SQLite routes checked before this were on the same build without 14's fix; it only acts where Markless used to throw, so they are not run again before the final `--all`. |
| 80 | 01:08-01:42 | `/users/kody/notes/d27a197e/edit`, with iPhone taps (34 min, both roles): red | - | Difference 6 accepted as recorded, the passkey, and the Logout error of iteration 79 **still there**. That led to the next row. |
| - | 01:42 | **the build of iterations 72 to 80 was a mix of old and new Markless files** | - | My script's fault: `markless-fixes.sh` copied by date and size, and every packed file has the same date, so entry files that kept their length were left as they were. The port ran the compiler from the first packing, with the faulty first versions of the handle and condition fixes, and the renderer without limitation 14's fix. The results of iterations 72 to 80 therefore hold for no build anyone would ship; each of those routes is checked again on the right one, on Postgres and in the final `--all`. The script now unpacks into a new folder, copies by content and stops unless the port equals the pack. By hand on the right build: Logout says nothing on five pages, GitHub sign-in 3 of 3, letters typed while results load stay. |
| 81 | 01:46-02:29 | `/users/kody/notes/d27a197e/edit`, with iPhone taps (44 min, the machine full; both roles), first route on the right build: signed in **green** with difference 6 as recorded; signed out red | - | The Logout error is gone (limitation 14's fix), as are "Required", Reset and "Remove image". Signed out it is the sign-in page: only the passkey (difference 2) is not accepted. |
| 82 | 02:29-03:07 | `/users/kody/notes/new`, with iPhone taps (38 min, both roles): red | - | Ran through this time. Signed in: difference 6 only (three findings, recorded); the missing "Required" of iteration 50 is gone. Signed out: the sign-in page, differences 2 and 6. Nothing to fix in the port. |
| 83 | 03:07-03:37 | `/users?search=kody`, with iPhone taps (30 min, a good part of it waiting for the machine): **green**, both roles | - | - |
| 84 | 03:37-03:55 | `/users`, with iPhone taps (18 min): **green** with difference 6 as recorded, both roles | - | - |
| 85 | 03:55-04:45 | `/onboarding` signed out (6 min), `/about` (17 min), `/does-not-exist`, with iPhone taps: **green**, every role | - | The SQLite round is through: nothing left to fix in the port. Still owed on the right build for SQLite: the routes of iterations 72 to 78, in the final `--all`. |
| - | 04:45 | the Postgres round starts: 22 routes, one at a time | - | With `/settings/profile/connections` and `/onboarding/github`, which published Markless cannot pass (limitation 5). |
| 86 | 04:45-04:56 | Postgres: `/login`, signed out, with iPhone taps (12 min): red | - | Only the passkey (difference 2), on its two ways in; difference 6 accepted as recorded; one request for the GitHub sign-in, as the original. |
| 87 | 04:56-05:16 | Postgres: `/verify`, with iPhone taps (20 min): **green**, both roles | - | - |
| 88 | 05:16-05:27 | Postgres: `/forgot-password`, signed out, with iPhone taps (11 min): **green** with difference 6 as recorded | - | - |
| 89 | 05:27-05:51 | Postgres: `/settings/profile`, with iPhone taps (24 min, both roles): red | - | As on SQLite: the photo page the port does not have (difference 14: tapped on both phones, and "Change profile photo" then Back, which this time ended in an error of the browser tool, "Not attached to an active page": the race of iteration 75), and signed out the passkey. |
| 90 | 05:51-06:21 | Postgres: `/settings/profile/password`, with iPhone taps (30 min, both roles): signed in **green** with difference 6 as recorded; signed out red | - | Signed out: only the passkey. |
| 91 | 06:21-06:39 | Postgres: `/settings/profile/password/create`, with iPhone taps (18 min, both roles): signed in **green**; signed out red | - | Signed out: only the passkey. |
| 92 | 06:39-07:04 | Postgres: `/settings/profile/change-email`, with iPhone taps (25 min, both roles): signed in **green** with difference 6 as recorded; signed out red | - | Signed out: only the passkey. |
| 93 | 07:04-07:42 | Postgres: `/settings/profile/connections`, with iPhone taps (38 min, both roles): red, checked for the first time on a build that can show it (limitation 5) | the page's list, `components/connection.tsrx`, `lib/tooltip.ts`, the Postgres seed | Signed in, 45 findings from three causes. (1) The button that disconnects had a plain `title`, where the original has a tooltip and no name: built as on the logos now, one component a connection. (2) 289 kB of script ran at load, 279 allowed: the list's rows held an `@if`, which woke the renderer; with the condition outside the list it is 126 kB. (3) The date was 6 hours off: `scripts/seed-postgres.mjs` wrote local times where Prisma reads UTC, so every seeded time on Postgres was; the seed is made anew (same rows and order). Found by hand on the way: a tooltip did not open again after its button had gone away under the pointer. By hand on SQLite, disconnect and connect twice over: as the original, tooltip place and size to the pixel. To be checked again at the end of the round. Signed out: only the passkey. |
| 94 | 07:42-07:48 | Postgres: `/onboarding/github`, signed out, with iPhone taps (5 min): **green** | - | The page published Markless answers with 500 (limitation 5). |
| 95 | 07:48-08:14 | Postgres: `/users/kody/notes/d27a197e/edit`, with iPhone taps (27 min, both roles): signed in **green** with difference 6 as recorded; signed out red | - | Signed out: only the passkey. |
| 96 | 08:14-08:40 | Postgres: `/users/kody/notes/new`, with iPhone taps (25 min, both roles), the port built anew with iteration 93's fixes: signed in **green** with difference 6 as recorded; signed out red | - | Signed out: only the passkey. |
| 97 | 08:40-09:04 | Postgres: `/users/kody/notes`, with iPhone taps (24 min): **green** with difference 6 as recorded, both roles | - | - |
| 98 | 09:04-09:27 | Postgres: `/users/kody/notes/d27a197e`, with iPhone taps (23 min): **green** with difference 6 as recorded, both roles | - | - |
| 99 | 09:27-09:51 | Postgres: `/users?search=kody`, with iPhone taps (24 min): **green**, both roles | - | - |
| 100 | 09:51-10:09 | Postgres: `/users`, with iPhone taps (19 min): signed out **green**; signed in red, one finding | - | "coffee" typed key by key: "layout shift 0.064" on the port, "nothing moves" on the original. By hand both do the same on every try (6 of the original, 24 of the port on both databases): one shift of 0.107, the same boxes, when the list gives way to "No users found". Chrome leaves out shifts within 500 ms of a key, and the results come right about there (400 ms of waiting plus the answer): over the line in 1 of 6 on the original, 4 of 8 on the port. A fault of the check: it compares only what falls outside. Fix on its own branch, `fix/shift-beside-the-input-window` in markless-migrate (tests to run after this round). Nothing to fix in the port. |
| 101 | 10:09-10:30 | Postgres: `/users/kody`, with iPhone taps (21 min): **green** with difference 6 as recorded, both roles | - | - |
| 102 | 10:30-10:54 | Postgres: `/`, with iPhone taps (24 min): **green**, both roles | - | With iteration 93's tooltip code. |
| 103 | 10:54-11:00 | Postgres: `/signup`, signed out, with iPhone taps (6 min): **green** | - | - |
| 104 | 11:00-11:16 | Postgres: `/reset-password`, with iPhone taps (15 min, both roles): signed in **green**; signed out red | - | Signed out it is the sign-in page: only the passkey. |
| 105 | 11:16-11:49 | Postgres: `/onboarding` signed out (4 min), `/about` (14 min), `/does-not-exist` (15 min), with iPhone taps: **green**, every role | - | The Postgres round is through, 22 routes; `/users` and `/settings/profile/connections` to be checked again. |
| - | 11:55-12:30 | between the rounds | `package.json` (`@types/node`), `tsconfig.json`, `components/forms.tsrx`, `components/note-link.tsrx`, `server/http.ts` | `npm run typecheck` had never passed in the port (51 errors: Node's types missing, three real); it does now. The note links name their route and its values, as `Link` is typed; the addresses in the page are the same, and `note-loads.mjs` passes. The checker has the fix of iteration 100: `fix/shift-beside-the-input-window` (3f4cf8d3 in markless-migrate, no PR; journeys and replays bumped, so the next runs record the original anew). |
| 106 | 12:26-12:58 | Postgres: `/users` again, with iPhone taps (32 min, the original recorded anew): **green** with difference 6 as recorded, both roles | - | Iteration 100's finding is gone. |
| 107 | 12:58-13:23 | Postgres: `/settings/profile/connections` again (25 min, both roles): red | `lib/forms.ts` | The three causes of iteration 93 are gone. Left, about 25 findings from one cause in the check: the button that disconnects is an icon without a name, so the check did not see that it deletes and pressed it while exploring, replaying, probing and comparing controls; the two apps' data drifted apart. Fix on its own branch: `fix/nameless-delete-button` in markless-migrate (04423870, on top of `check-shared-session`, no PR): a control without a name is judged by the value it submits. Real, found on the way: a save the server fails on put "Request failed with 500" under the page; it shows the original's error page now. |
| - | 13:23-13:27 | the original's own specs, on SQLite and on Postgres (`--retries=0`): **18 of 18 on each**, the 15 in scope and the three GitHub ones (all but the photo test) | `server/loaders.ts` | On the first run the two GitHub sign-ups failed: the welcome toast was lost. After signing up the visitor goes to `/signup`, which sends them on to `/`; the port's answer on the way cleared the toast's cookie. A redirect carries its own cookies alone now, as the original's. |
| 108 | 13:49-14:13 | Postgres: `/settings/profile/connections` a third time (24 min, both roles): red, 6 findings | `lib/toast.ts` | The apps' data stays together now. Five are the toast that comes with the next page, and real: with reduced motion the port slid it in and the original does not; its close button faded over from no colour, as the toaster got its theme after the toast. Both fixed; frame by frame by hand the toast is the original's in both modes. The sixth: the random sign-in code in the cookie `github` (to see again). |
| - | 14:13-14:17 | the eight cross-route scenarios, by hand (`.dbg/scenarios.mjs`), on the original and on the port on SQLite and on Postgres: **all eight pass on each**, with the same values: names, the notes' order (6), 12 notes after a delete, results 6 -> 6, the list's scroll position 401 after opening a note and after Back (7), "Sign out of 1 other sessions" (8) | - | To be done again on the final commit if code changes. |
| 109 | 14:17-14:37 | Postgres: `/settings/profile/connections` a fourth time (21 min, both roles): red, 2 findings | - | Iteration 108's six are gone. New: the toast "not shown" at 200 ms of its way in (Enter) and at 400 ms (the form). By hand the toast is in the page without a gap in 8 of 8 presses, comes sooner than the original's (110 ms after the press against 176, medians of 8), and the check's own recorder reads the same opacity at every moment on both. Looks like the check looking before the toast has come; being looked into. |
| - | 14:41-15:08 | the connections page's last findings | - | Journeys and motion alone, on SQLite: motion "alike on both", so iteration 109's two were chance. The cookie of iteration 108 came back, twice: a journey that arrives from another page has two runs of the original, not three, and with two the check took a random OAuth state for one in 55% of tries (measured, 2,000 draws; 100% with three). Fix on its own branch: `fix/random-id-in-two-runs` in markless-migrate (89b0fad6, no PR), 100% with two as well. |
| 110 | from 15:10 | SQLite: `check --all` (`deploy/epic-stack/check-all.sh sqlite`), every route and role | - | First pass without the timing stages (navigation timing, slow network, page load, first interaction): the machine is shared, and they take up to 3 h a route. They follow on their own. |
| - | 19:49 | the whole check lost its sign-in after 4 h 39 min | `deploy/epic-stack/sessions.*.sql` | 16 routes stopped with "more than 10 redirects". The set-up's fault: kody is held at 40 sessions by deleting the oldest at each sign-in, and after some hundreds of them the oldest was the check's own. The seeded ones go first now, and the ten earliest real ones stay. 107 results from before are kept (nothing new in scope: 20 green, 75 with known differences only, 12 out of scope); the 16 and the one under way are done again. |
| - | 20:44-21:05 | the whole check stood still again, cause found | - | Looked at with Node's debugger while it hung: two calls had never come back, both for the body of the original's page (`/support` since 20:02, `/users/kody/notes/new` since 20:44, the page of the hang of 00:06 on the 23rd). Chromium shows a document now and then without ever reporting its end, and the check waited for the body without a limit. Fix on its own branch: `fix/served-html-that-never-ends` in markless-migrate (6740193d, no PR): after 15 s it is asked for again. Resumed with it; 111 results kept. |
| 111 | until 00:00 on the 24th | SQLite: the whole check has run to its end (without the timing stages): 288 route checks. 183 **green**; 70 red with known differences only (2, 6, 14); 30 out of scope (admin cache, passkeys, photo, two-factor, webauthn); 4 new; 1 not finished | `server/misc-routes.ts`, `accepted.json`, `check-all.sh` | New and real: `/resources/healthcheck` answered without a content type (both roles); fixed. The other two: the loading bar moved once on a note page (following "epic notes") and once after Enter on "Delete". Both apps show it after 600 ms, and the machine was full; run again. `/support` signed in was among the pages that hung; run again. Difference 6 is recorded for every note and user page, 216 entries, each exact to its finding. `/onboarding/github` and `/auth/github` were "not checked for want of a sample" and have one now. |
| - | 00:57-01:15 on the 24th | the loading bar a third time (`/onboarding`, load 48) | - | One of the check's faults, not the port's: it repeats a step that was only slower, or showed a view in between, before it stands, but not one where only a loading bar moved. Fix on its own branch: `fix/loading-bar-timed-again` in markless-migrate (a7845de8, no PR); a bar that shows every time, or never goes away, still stands. The second run had begun from the first page, as the two new GitHub addresses changed its list; it goes on with this fix, so SQLite gets one complete run on the present version. |
| 112 | from 02:23 on the 24th | SQLite: the whole check once more from its first page, over the pages in scope | `check-all.sh` | The pages out of scope (admin cache, two-factor, passkeys, photo, webauthn) are off its list now. The port answers them with its 404 page, which has the same header, and `/settings/profile/passkeys` had become the page that tries out the header's controls for the others: six findings on `/onboarding` that say nothing about it. All else `check --all` takes stays in: the list is its own (`--write-targets`), less those. |
| 113 | 03:16-03:50 on the 24th | SQLite, the same run: `/users` signed out, 3 new findings: **a real fault** | `components/search-bar.tsrx`, `lib/searching.ts`, `deploy/epic-stack/slow-search.mjs` | "Resume locator c0:c4:h0 expected <form> at DOM order index 30 but found <div>", at every search step. The port put the search buttons' spinner into the header by hand, 400 ms after a search and for at least 300 ms, so also while the results' page arrives; Markless counts the elements of that page as it wakes, and everything after the spinner was dead (the footer's theme button). It takes an answer of 400 to 700 ms: by hand 13 of 15 rounds went wrong at 420 ms, none at 30 or 200, and none in the earlier slow rounds, whose answers took longer. The spinner is in the page from the start now, hidden, and only shown: 0 of 15. The other two things the port puts in by hand are safe, tried the same way: the error box of a failed save (6 cases) and a toast with the user menu opened at once (18 of 18). The run was ended at 17 results; the header is on every page. |
| 114 | 03:55-08:13 on the 24th | SQLite: the whole check over the pages in scope, from the first page, on that fix: 83 of 114 done, then stopped (sign-in lost) | - | 21 green, 58 with known differences only, 4 with new findings: `/users` and `/verify` anonymous (the checker; a race the original has too), `/settings/profile` (the set-up) and `/settings/profile/connections` (real, fixed), rows below. |
| - | 04:52-06:10 on the 24th | in that run so far: two pages to run again, neither the port's | - | `/users` signed out: "layout shift 0.064" against "nothing moves" once more. By hand both make the same shift at the same moments with answers 0 to 1000 ms late; the check drops a shift that lies wholly inside Chrome's 500 ms window right after measuring it, so the fix of iteration 100 was half a fix. The other half is written on the same branch (to be tested when the run is through). `/verify` signed out: "May 28, 2025" typed into the code field ends as May282 on the original and May285 on the port, and Escape (both as in iteration 70). Measured, 80 tries a side at five speeds and two processor speeds: the original itself ends as May282, May285 or May280, by whether its caret has jumped back to the last box before the next key, and the port does so in the same proportions (150 ms a key: May285 in 16 of 16 on both; 0 ms: May282 in 15 of 16 on both). |
| - | 07:07 on the 24th | `/settings/profile` signed in, one finding: the set-up's fault | `sessions.*.sql` | "Sign out of 38 other sessions" could not be found again: with all seeded sessions used up, a sign-out lowered the number for a moment. Of the real sessions the older ones go first now (never the ten earliest), and twelve seeded ones are always left to make up for a sign-out: 900 random sign-ins and sign-outs keep the total at 40 on both databases. Put into the running check's databases as well; that page to be run again. |
| - | 07:15-07:51 on the 24th | `/settings/profile/connections` signed in, one new finding: real | `server/toast.ts`, `middleware/request.ts`, `test/toast.test.ts` | "Connect with GitHub", arrived at by link: the toast "Already Connected" did not come. The toast waits in a cookie for the next page; a linked page loaded ahead between the press's answer and the page's own reload used it up, unseen. By hand 28 of 144 presses lost it with the processor slowed 6 and 10 times (none of 18 at full speed). A page loaded ahead (`purpose: prefetch`) now leaves the cookie and answers `no-store`, so the visit asks again: 0 of 144. The unit test passes (08:15), as does the type check. The port's code changed, so iteration 114's pass cannot be the final one on SQLite; it runs on to find what is left. |
| - | 08:06-08:13 on the 24th | the whole check lost its sign-in again; stopped with 83 of 114 results | `deploy/epic-stack/sessions.*.sql`, `restore.sh` | 31 signed-in routes stopped with "more than 10 redirects": the set-up's fault, not the port's. The check signs its role in when the signed-in half begins (06:35), so its session is not among the ten earliest that the rule spared, and the rule took it away. No real session is ever taken away now: Kody has 1000 seeded ones, a sign-in takes the place of one, a logout gives it back, and `restore.sh` fills them up after a step that signs out the others or deletes the user. Tried on both databases with 600 random sign-ins and sign-outs, signing out the others in both orders, and deleting the user. The 31 are to be done again. |
| 115 | from 08:17 on the 24th | SQLite: the 31 routes that lost their sign-in and the four with findings again, on the fixed port | checker: `fix/shift-beside-the-input-window` c4763582 | The checker's second half of the shift fix is in: a step whose only shift falls inside Chrome's input window keeps it, so the search on `/users` is judged fairly. Its test fails without the change; 23 of 23 with it. |
| - | 08:21-09:43 on the 24th | in iteration 115 so far: `/settings/profile`, `/settings/profile/connections` and `/users` have only known differences left; three pages to run again, none the port's | checker: two branches, tests to run when the slot is free | `/verify` signed out: the code field's end value again (the original's own race): the checker asks the original up to six more times before such a text counts (`fix/what-the-original-also-does`). A note's Delete by key: one answer over 600 ms on the busy machine showed the bar and a view in between together; by hand 8 deletions a side are alike (note gone after 142-361 ms on the port, 192-316 ms on the original, no bar): `fix/loading-bar-timed-again` times the two together again. `/users/kody/notes/3199199e`: a note came back into the list under the theme press, as the page checked beside it deletes and restores that note; pages hit by this run again alone. |
| - | 09:50-10:35 on the 24th | iteration 115 stopped with 15 of 35 pages, to go on one page at a time | `deploy/epic-stack/check-all.sh`; checker: dfdd2b7e and the branch `fix/what-the-original-also-does` | `/users/kody/notes/562c541b` was hit as 3199199e was: each of Kody's note pages deletes its note and has it put back, and every other one shows the list it is in. The whole check runs one page at a time now (`CONCURRENCY` sets another number). Both checker fixes are tested and in the combined checker: 71 of 71 and 28 of 28. `/verify` is left to the whole pass on Postgres and the last one on SQLite. |
| - | 11:04-11:08 on the 24th | signed out, a link to a page that needs a sign-in: real, no finding of the check | `server/loaders.ts`, `api/load/[name].get.ts`, `test/sign-in-first.test.ts` | Seen in an address while looking into a silent run. The guard read the raw request's address, which for a pressed link is the router's own: `/login?redirectTo=/_markless/fragment/settings/profile/connections`, and signing in ended on that piece of a page, its scripts failing. Every page's data is loaded under the page's own address now, on the server's first render too. By hand with the session gone, four links twice: the port leads to the original's addresses and back to the page after signing in (but for pages fetched ahead, difference 11). The unit test is written, not run yet. The check's walk between pages (one page of every shape, up to 40 a role, each from two others) may well have found it, but what it finds stands in the final report only: iteration 114 was stopped before it wrote one, and iteration 110's last part walked to four pages. No whole pass counts from now on unless it ran to its report and that part was read. |
| 115 | ended 15:15 on the 24th | the last three pages (`/onboarding/github`, `/signup`, the 404 page, signed in): green. The run ended on its own and wrote its report | - | Of the 35 pages, only `/verify` signed out had a new finding, the typing race the original has too; not checked again since the checker's fix. The walk between pages was read from the report: see "Where it ended". Afterwards the type check and all four unit test files ran clean, `test/sign-in-first.test.ts` for the first time. |

**By hand, 17:35-18:25, SQLite, original against port** (no check): the accessibility tree and attributes of the 13 pages
not yet checked (equal, but for `/settings/profile/connections`, Markless limitation 5), and 23 form uses on the notes
and settings pages. Found and fixed in the port:

- The port emptied password fields after a refused submit; the original keeps them on every form.
- An invalid note did not move the focus to the first bad field, and leaving any field checked all of them.
- Submit buttons were disabled on the settings forms too, which lost the focus on a profile save; the original disables
  them only on the sign-in pages, the note editor and Delete.
- The spinner showed at once; the original's shows once a save has taken 400 ms. Delete note, Delete your data and
  Sign out of other sessions had none.

Left: the note editor's error text does not show on published Markless (limitation 5: an `@if` on `errors.title?.length`);
on the scratch build with the fix it does. All 8 scenarios pass on SQLite after these changes.

**By hand, 19:17, the 8 cross-route scenarios on Postgres** with the port as of 4f8f2754: all pass, the note list in the
same order as on SQLite.

**By hand, 19:03, screenshots, SQLite**: 18 page views (10 signed out, 8 signed in) at 1280 px and on an iPhone 13
profile, light and dark, animations stopped: 71 of 72 the same (at most 20 px apart). The other, `/signup` in dark at
1280 px, has two letters of "Signup with GitHub" a fraction of a pixel apart (23 px). Not included: `/settings/profile`
(the number of sessions differs) and `/settings/profile/connections` (Markless limitation 5).

**By hand, 18:30, the port on Postgres against the original**: the same 23 form uses (only the note editor's error text
differs), and 20 steps of sign-up, verification, onboarding, forgotten and reset password with the emailed codes: 19 the
same (proposed difference 10).

## Accepted differences

(Only the owner accepts.) None accepted yet. Proposed, with the reason, for the owner to accept or refuse:

1. **Out-of-scope routes answer 404 on the port**: `/settings/profile/two-factor`, `/two-factor/disable`,
   `/two-factor/verify`, `/settings/profile/passkeys`, `/settings/profile/photo`, `/admin/cache`, `/webauthn/*`. The
   owner put two-factor, passkeys, image upload and the admin cache out of scope (GitHub sign-in is ported, on the
   planner's ruling "the mocked provider sign-in last"). check reports each as `http`/`auth` red (the original
   redirects an anonymous visitor to `/login`).
2. **The "Login with a passkey" button stays on `/login` but does not work**: it reports a failure in the original's
   own words but with a different reason (the port has no `/webauthn/authentication`). Kept so the page looks the
   same; the alternative is to remove it, which check would report as a missing control. (The GitHub buttons work:
   GitHub sign-in is ported against the original's mocked GitHub.)
3. **The note editor's image controls work except the upload**: adding, removing and alt text work, a chosen file
   shows its preview, but Submit does not store a new file (image upload is out of scope).
4. *Gone since iteration 30*: a click on a link to the page already shown fetched nothing on the port; the pages that link to
   themselves now load again, as the original's do.
5. **Data requests have the framework's own addresses**: the original's router asks for `/<route>.data` (single fetch:
   `GET /login.data` after the theme switch, `POST /auth/github.data`, `GET /auth/github/callback.data?code&state`);
   the port posts to the original's own addresses (`POST /resources/theme-switch`, `POST /auth/github`, the same
   fields and values) and reads a page's data from `GET /api/load/<page>?url&params`. check reports these as
   `requests:` differences on every control that saves or reloads. Same requests, same bodies, same answers; only the
   router's address scheme differs.
6. **Intended, chosen by the owner on 2026-12-22: the port loads linked pages ahead and shows the next one as soon as a link is
   pressed**; the original asks for a page at the press and keeps the old one until it has arrived. The owner tried both: 11 to
   13 ms per note switch with loading ahead, 63 to 166 ms without, over Wi-Fi. check's "press a link, then another (or go
   back) before the first one's page has arrived" steps therefore end elsewhere where the second link is gone with its page, or
   Back returns to the page the first press left (iterations 18, 24, 25). A second press on a link that is still there, and
   Back, end on the right page (ten series by hand).
   Recorded in the checker's accepted list on the owner's word, one entry a finding with its exact route, role, step and result
   (`deploy/epic-stack/accepted.json`, written by `accept-intended.mjs`, which takes only those shapes; since iteration 67 also the first link's page seen on
   the way to the second's, where the second link is on both): the same step with any other result, or on another route, stays red (tried on a stored report).
7. **Two presses of the theme button within about 40 ms**: the original usually drops the second (a race with its first
   save: three runs of four ended one theme on), the port counts both. From 150 ms apart both sides agree on every run.
8. **Forward after Back to a note** puts the window at the top on the port, where the original returns to the position it
   had; opening the note and going Back keep the position on both. Not looked into further.
9. **The progress bar's 0.3 s fade-out** is missing when the whole page changes (it is there when the page stays, as in a
   typed search).
10. **`/onboarding` after a refused submit**: the original's address becomes `/onboarding?index` (its router posts to the
   index route by that name), the port's stays `/onboarding`. The page and its messages are the same.
11. **Intended, chosen by the owner on 2026-12-22, with 6**: a link can show a page fetched up to 30 seconds before the press
   (`FRAGMENT_PREFETCH_TTL_MS`). It shows only when something changed elsewhere in between (another tab, another person); a
   save on the page itself throws the fetched pages away. A session that ended elsewhere counts too: a link to `/settings/profile`
   fetched before that opens the page once more, where the original asks to sign in (by hand, 24 December).
   check has no finding for it (nothing changes elsewhere during a step), so there is nothing to record in the accepted list.
12. **Pressing Search again without changing the words** adds a history entry in the original (Back then seems to do
   nothing); the port loads the results again and adds none.
13. *Gone since iteration 58*: the user menu's exit animation when its item leads to another page; a copy of the menu plays it
   over the next page.
14. **"Change profile photo" on `/settings/profile`** leads to a page that is not ported (image upload is out of scope): the
   port answers it with its 404, by a full page load where the original's router stays in place. Three findings: the tap on
   a phone, and "press it, then another link / go back, before its page has arrived".
15. **The user menu pressed again while it is closing** (within about 0.2 s: three quick presses, or press, Escape, press): the
   original drops that press and the menu stays closed; the port opens it again (12 series of 4, the same nearly every time). And Back
   within 0.1 s of opening it: the original keeps the menu open over the page before, the port closes it.
16. **Search, then another link at once** (Enter, and "epic notes" 0.1 s later): the original ends on the search results, as the timer
   the typing set still sends its form after the page has changed; the port ends on the page that was pressed.

## Markless limitations hit

1. **`npm create markless` (0.25.0) cannot install** with npm 11: `typescript@7.1.1-rc` (the template's pin) does not
   satisfy vite-plus-core's optional peer `^7.0.0` under npm's semver, so `npm install` fails with ERESOLVE. Fix on its
   own branch in compiled-run/markless: `fix/create-npm-typescript-rc-peer` (49561b0ca; the node template overrides
   typescript like vite, and the toolchain test now checks peers the way npm does). The port carries the override.
2. An `@if` inside a component whose test reads a prop that changes cannot hold a child component
   (`MARKLESS_BRANCH_ARM_UPDATE_UNSUPPORTED`), and an attribute built from such a prop (a template literal) does not
   update (`MARKLESS_TEMPLATE_EXPRESSION_STATIC`). The header's user menu is therefore written out in
   `components/layout.tsrx`, and each image row of the note editor takes its position as plain strings.
3. A keyed `@for` row that holds an `@if` and handlers cannot be added after the page loads
   (`MARKLESS_KEYED_REPEAT_ROW_MINT_UNSUPPORTED`): the note editor's image rows are a component of their own so
   "Add image" works.
5. **An `@if` whose test is a bare optional chain on an async value crashes the server render**:
   `@if (page.data?.imageUrl)` compiles to `page.data?.imageUrl` inside the server's `selectBranchArm`, where `page`
   is not in scope (`ReferenceError: page is not defined`, the router's 500 page). Neutral repro: an async
   `computed` `item` and `@if (item.data?.picture)`; `@if (item.picture)` and comparisons (`item.data?.type === 'x'`)
   compile correctly. Hits `/onboarding/github` and `/settings/profile/connections`. Not worked around in the port;
   fix on its own branch in compiled-run/markless: `fix/ssr-branch-test-optional-chain` (a7c36d64a: the test's path
   is taken from the syntax tree, so `?.` chains read through the render state; two failing-then-passing tests in
   `packages/compiler/test/async-graph-reads.test.ts`). The same cause leaves an `@if` on a state cell's `?.` chain
   (the note editor's `errors.title?.length`) without a browser state read, so it may not flip after a write.
4. A `<style>` element is a scoped style block in `.tsrx`, so remix-utils' honeypot rule (`.__honeypot_inputs {
   display: none }`, a `<style>` inside the honeypot wrapper in the original) lives in `styles/tailwind.css`.
6. **An `@if` that turns off in the browser can throw and leave its content on the page**
   (`MARKLESS_BRANCH_ARM_EMPTY: Branch ... resolved arm -1 to an empty fragment`): the toaster's `@if` (its content holds
   further `@if`s). A toast shown after an in-place save never goes away, by itself or by its Close button; it only
   turns transparent after four seconds (the original's is removed). Not worked around in the port. Cause: an
   `@if … @else if` chain nested in the outer `@if`; its test becomes `undefined` as the outer one turns off, and "no
   arm" was treated as an arm that failed to resolve. Fix on its own branch in compiled-run/markless, not released:
   `fix/branch-arm-turns-off` (60cccf9cb; browser and unit tests that fail before it), no PR, so not through CI. (Commit 4585df09's message says "toasts close after four seconds": wrong, that
   change only repaired the callback in 7.)
7. **A callback passed to a function called in `attach` is not a function in the browser**:
   `attach={place(trigger, () => (open = false))}` builds without a message and throws `t is not a function` when the
   callback runs. The port writes the call inside an inline `attach` function, which works. The callback cannot cross to the
   browser and arrived as `undefined`; `fix/attach-call-callback` (b77569c49, no PR, not through CI) makes it a build
   error that names the inline form. Still silent, not fixed: an element handle or an imported function passed the same
   way also arrives as `undefined`; whether that should be an error too is a question for Markless.
8. **A prop read inside an inline `attach` function is undefined in the browser**: the toaster's
   `attach={(li) => showToast(li, () => (closed = toast.id))}` reads `toast.id` as undefined although the same prop fills
   the toast's text and works in its Close button, so a toast never closes by itself. Seen when the toast arrives after
   an in-place save and a navigation. Not worked around in the port. Cause: when an
   `@if`'s content is set up from its compiled description, the instance's props are never tied to the parent's value, and
   `attach` reads a saved copy. Fix: `fix/attach-reads-props` (19373b93a, no PR, not through CI, not released). Not
   fixed there: an `attach` outside any `@if` keeps reading a prop's first value after it changes.
9. **Two components' element handles of the same name are taken for one another** when a file holds more than one component:
   `const form = element()` in the search bar (twice in the header) and in the note editor, and the editor's
   Reset throws `MARKLESS_ELEMENT_HANDLE_INSTANCE_AMBIGUOUS` ("registered by 3 rendered widgets"). Neutral repro: a file with
   a `Pair` that holds two `Box`es and a page that holds the `Pair` and a `Panel`, where `Box` and `Panel` each have a handle
   `field`: the button in `Panel` that reads it does nothing and the error is thrown. Passing the `Panel` as the `Pair`'s children, as
   first written here, is not needed for it. Cause: a component's handlers are numbered over the whole file and its
   elements over the component they stand in, and a name shared by several is settled by comparing the two numbers.
   Fix: `fix/handle-scope-numbering` (c29b5550f and 1b010a7ba, take both; no PR, not released): one numbering for both; five tests fail before it and pass after,
   and by hand the repro works in all five forms.
   The port's handle was renamed (`editor`), which avoids it.
10. **A condition that does not switch, without a message**: in the note editor's image row,
   `@if (preview) {...} @else if (picture) {...} @else {...}`, with `preview` a state and `picture` a constant of the component's body,
   keeps showing its first answer when `preview` is set. Not about lists, as first written here: it takes one such constant in any
   condition of the chain. Neutral repro: a component with `let preview = state('')`, `const picture = id ? 'x' + id : ''` and that
   chain; with `id` itself in its place it switches. A two-way `@if (preview && picture)` stays as well, while the text
   `{preview + picture}` follows. Cause: text works a body constant out again from its definition, a condition did not, and was then
   left with nothing to follow. Fix: `fix/branch-condition-body-const` (5acf0dae4 and f5a151603, take both; no PR, not released): conditions do as text does, and a value that cannot be worked out
   again (a `let` that is changed, say) is a build error that names it. The port nests its conditions, which works.
11. **What arrives with a page cannot slide in by a CSS transition**: in the first three frames after a swap the router cancels every
   CSS transition that starts (`withoutTransitions`, so kept parts do not morph), those of parts that are new as well: a toast
   that comes with the page jumped into place. The port plays that slide as an animation. Not a defect as such; a transition on an
   element put in after the swap could be let through.
12. **After a save the page gone to waits behind the pages loaded ahead**: a write drops every page fetched ahead, the visible links
   are fetched again at once, and the page the save leads to is asked for after them; over HTTP/1.1 (six connections) it is
   seventh in line (35 ms at 100 ms a request, `delete` on a note). Nothing changed in the port.

**Tried against the port (2026-12-21 15:52)**: a scratch copy of the port built on v0.25.0 plus the fixes for 5, 6, 7 and 8
(none released; the port's own `package.json` stays on 0.25.0). GitHub sign-in reaches `/onboarding/github` ("Welcome
aboard"), where the published version answers 500; toasts close by themselves after the same time as the original's, and
by their Close button.
13. **What is typed in a field while the next page is on its way is lost** when both pages have the field: the router keeps the field and
   puts the server's value in it (`resetControl`), and the server had not seen those letters. With a search that runs as it is typed
   anyone who types on meets it. Not worked around in the port. Fix: `fix/swap-keeps-typing` (8e0a9ad85, no PR, not released): a field edited after the
   navigation was asked for keeps what it holds, and its caret; one edited before still shows the server's value, as Markless means
   it. A browser test fails before it and passes after.
14. **An `@if` inside one that closes in the same write throws**: `MARKLESS_PRERENDER_BRANCH_MISSING`, with nothing wrong on the screen. Logout makes the
   edit page ask for its data again; the answer has none, so `@if (page.data)` and the `@if (page.data.note)` inside it change together, and the inner one,
   whose content the browser has to run, looks for its place in a page that no longer has it. Neutral repro: those two conditions over one
   async `computed`, a component with state in the inner one. Fix: `fix/inner-if-of-a-closing-if` (6618c632b,
   no PR, not released): nothing is drawn for the inner one when the outer one shows another arm; a branch missing for any other reason still throws.

## markless-migrate problems found

1. **`plan --source` found no routes** in an `autoRoutes()` routes module (react-router-auto-routes). Fixed on the
   base branch before this port used it (33dbe6dd).
2. **plan's starter `auth.json` named `/signup` and the header's search form**: it took the first guard's redirect as
   the login route (the onboarding guard's `/signup`, where most guards send visitors to `/login`), and on a page with
   no password field it read the page's first form, a GET search form. Fix on its own branch: `fix/plan-login-form`
   (ee15078d; the login route is a login-looking target, else the one most guards send to; a GET or search form is
   never read as the login form), with two tests in `test/login-form.test.ts`.

3. **Not a defect, recorded**: a check run looks hung for an hour or more after its routes' results are written: the
   navigation-timing stage (link presses old against new, per browser and network profile) runs up to
   `NAV_DEADLINE_MS` = 3 h a route by design (`src/check/nav-timing.ts`) and writes nothing to the log or to
   `.migrate/` until it ends; its servers' request logs are the only sign of life. Seen on the sign-in group
   (2026-12-21 11:28-13:20: route results by 12:15, slow-network table by 12:51, then navigation timing on
   `/signup` -> `/login`). A Lighthouse `LanternError: missing metric scores` stack in the same log is Lighthouse's own
   logged error, not fatal. Route iterations therefore run with `--no-nav-timing --no-slow-network --no-psi`, one route
   at a time under a time limit (`~/.mm-pg/epic-stack/route-runner.sh`, see Set-up); the final `--all` runs keep both.
4. **React's `javascript:` form-action placeholder read as a change of the form**: React writes
   `action="javascript:throw new Error('React form unexpectedly submitted.')"` into a form and rewrites the text when
   the form renders again. On `/login` the only lasting change "Remember me" makes in the original, outside the
   checkbox itself, is that rewrite, so check reported the port's checkbox (which changes only itself, as the
   original's does) as a dead control: "changes form #3 on the original; nothing changed on the port". Fix on its own
   branch: `fix/react-form-action-placeholder` (899d5339; the reaction watcher skips an `action`/`formaction` change
   from one `javascript:` URL to another), with a failing-then-passing test in
   `test/reaction-form-action-placeholder.test.ts`. The port is not changed for it. The same branch (c3eba74c) also stops
   counting a script's rewritten text or a removed script as "changes the page" (React does both when it renders the
   document again after a save), test `test/reaction-script-rewrites.test.ts`.
   A later commit (90250d58, `journeys` and `replays` bumped): children taken out and equal ones put in their places are no change,
   what is typed in them compared too; `test/reaction-equal-replacement.test.ts` fails before it.
   And one more (d017c3ea): the new children are compared as a visitor reads them (styles by what they declare, no comments, no data
   attribute that names no state and that no stylesheet reads).
5. **An endless animation read as scroll-linked motion**: the page's progress bar pulses for ever (`animate-pulse`); the
   check finishes animations that end before each reading but left endless ones running, and tells them apart only by
   two loads of the original disagreeing, which a slow pulse often does not. Red on most routes with different numbers
   each time. Fix on its own branch: `fix/scroll-motion-endless-animation` (5dcead18), test
   `test/scroll-motion-endless-animation.test.ts` fails before it.
   Second commit (22d80e92, `journeys` and `replays` bumped): the same animations are held at their start in the pictures
   before and after a step, and at each moment motion is compared at; `test/step-endless-animation.test.ts` fails before it.
6. **React Router 7's data requests compared as the app's own**: the check sets aside Next's RSC and Remix v2's
   `?_data=` fetches, but not `GET /<page>.data`, and read a form posted to `/signup.data` as another address than
   `/signup`. Fix on its own branch: `fix/react-router-data-requests`, test `test/react-router-data.test.ts` fails
   before it. Its cost: an app's own GET address ending in `.data` would no longer be compared.
   A second commit (38874f3a) reads "the original fetched its page again after a save, the port read the page's data" as
   the same reload; other writes, and reads with no reload on the original, are still compared.
   A third commit (966f9407, with journeys and replays bumped in datasets.lock): a page fetched in an earlier step of a journey counted as fetched again in every later step
   that stayed on it, so the rule above did not apply after a typed search; test `test/step-fetched-page.test.ts` fails
   before it.
   A fourth commit (0f7af9dc): how often a step fetched the page again is recorded, and that many plain reads on the other
   side are the same reloads; one read more is still a difference (`test/react-router-data.test.ts`).
7. **Controls "not found again on the old page"**: to learn what a button does, the scan of the original presses it, then
   listed the controls to probe from the same browser session. A press that saves something (the theme cookie; the
   GitHub button's sign-up session on `/onboarding`) left controls there that a fresh visitor never sees. Fix on its own
   branch: `fix-check-lost-control-cookie` (117db146), test in `test/probes.test.ts` fails before it. It changes how
   the original's recorded probes are made, so their version is bumped in `datasets.lock`.
8. **The check signs its own session out**: on a page with a Logout button some stage presses it in the session every
   later stage of that role uses; the app deletes the session, and the rest compares signed-out pages without saying so.
   Seen in both apps' session tables on `/users/kody`. Signed-in results of the stages after it, on pages with a
   visible Logout button, do not count (iterations 4-12 and `/`). Fix on its own branch: `check-shared-session`
   (79f357df): the probes and control parity pressed it; they now leave it to the journeys, which use a session each, and
   say so, and a role signed out during a route's check is a failure. `test/shared-session.test.ts` fails before it. It
   does not explain iteration 10, where only the port was signed out, before those stages.
9. **The check leaves a sign-in behind on the original only**: a journey that ends the session gets a session of its own;
   for the port's replay the check also signs in to the original, which answers for pages the port does not serve
   (`destructiveEnv`, `src/check/journeys.ts`), and never uses or ends it. `/settings/profile` then says "Sign out of 1
   other sessions" on the original and "This is your only session" on the port. Read from the code and from both apps'
   session tables (`/about`, iteration 12: two sign-ins on the original, one on the port, one left over); by hand every
   way of signing out ends the session on both sides. With both apps on one host that sign-in is never used at all (the
   port's cookies win). Fix on its own branch: `fix/front-door-query-and-session`, which leaves it out there; between
   two hosts one session still stays behind.
10. **A route checked with a query was measured on the original**: the check asks whether the port serves a path by
   comparing it with the route's text; a path has no query, so on `/users?search=kody` every click-through step sent
   "the port's" visitor to the original, where the port's session means nothing. This is the cause of iteration 10's
   signed-out stage, and that stage's results for this route in iterations 10 and 19 say nothing about the port. Fix on
   the same branch; `test/front-door-query-session.test.ts` fails before both.
11. **A menu's trigger followed as a link**: to reach a page in place, the check presses the first link on another page with
   that address; a user menu's trigger is often a link to the profile that opens a menu instead (`aria-haspopup`), here as
   in the original. Fix on its own branch: `fix/nav-link-that-opens-a-menu` (bec96690), `test/nav-menu-link.test.ts` fails
   before it.
12. **A Mac's scrollbar read as the step's answer**: it lies over the page, shows while the check scrolls to a control and
   fades out after, so now and then it is in one picture and not the next (16 px at the right edge). Only on a Mac; the
   Linux runners' scrollbars take room and were left out already. Fix on its own branch: `fix/overlay-scrollbar-fade`
   (eb7b41a9); `test/reaction-overlay-scrollbar.test.ts` fails before it in about one run of three.
   A second commit (babdb328) does the same for a part of the page that scrolls by itself.
13. **What a step deletes stays deleted for the stages after it**: a "Delete" button is pressed for real where writes are sent,
   and nothing puts the note back, so the probes, motion, touch, menu and later stages compare two "not found" pages and find
   them alike. Fix on its own branch: `fix/restore-after-deleting-steps` (edc0ff74): `--restore-old` and `--restore-new <command>`
   put a side's data back after each such step; `test/restore-after-delete.test.ts`. Here `deploy/epic-stack/restore.sh`.
14. **Controls measured while they come in**: the stage that measures the controls at each width reads them a moment after the
   load, without letting the page's entrance animations end as the main capture does; the logos of `/`, which roll in one after
   another for about two seconds, were caught at different sizes, and those not yet shown shifted the numbering. Fix on its
   own branch: `fix/controls-measured-after-entrance` (19782c6d), `test/control-parity-entrance.test.ts` fails before it.
   `test/e2e/control-parity.test.ts`: 26 of 27, its one WebKit test could not run (WebKit does not start at the Mac's login screen).

Route iterations from number 6 on run a local checkout of the checker (`CHECK_TOOL`): this branch plus problems 4 and
5, 6 from the route after `/verify` on, 7 from the route after `/users?search=kody` on, 8 from iteration 15 on, 11 and 12 from iteration 29 on, and the second part of 5 from iteration 33 on. None of these fixes is merged, so a `check` from this branch still shows them.

### Route reader: routes built by `autoRoutes()` (fixed 2026-12-21)

The gap noted under "Plan command" is closed. `app/routes.ts` reads a default export that calls an imported route
generator: the reader looks the call up by the module it is imported from and the name it exports, in a small table
(`src/source/routes/config.ts`, `GENERATORS`): `flatRoutes` from `@react-router/fs-routes` and `@remix-run/fs-routes`
(the existing flat-file reader), and `autoRoutes` (named or default) from `react-router-auto-routes` (the new folder reader,
`src/source/routes/folders.ts`). A call to any other imported function now leaves a plan-time limit naming the function and
its module, instead of an empty route list. The generator's options are read as plain data from the parsed call:
`routesDir` (a folder relative to `app/`, or a table of mount path to folder relative to the project), `paramChar`,
`colocationChar` and `ignoredRouteFiles` (globs over paths relative to the routes folder). `routeRegex` and `visitFiles`
are not read and say so.

Conventions, as `react-router-auto-routes` 0.8.4 implements them (Epic Stack asks for `^0.8.4`; read from the tagged
source, [`src/core/routing/files.ts`](https://github.com/kenn/react-router-auto-routes/blob/v0.8.4/src/core/routing/files.ts),
[`segments.ts`](https://github.com/kenn/react-router-auto-routes/blob/v0.8.4/src/core/routing/segments.ts),
[`structure.ts`](https://github.com/kenn/react-router-auto-routes/blob/v0.8.4/src/core/routing/structure.ts),
[`constants.ts`](https://github.com/kenn/react-router-auto-routes/blob/v0.8.4/src/core/routing/constants.ts) and the
[README](https://github.com/kenn/react-router-auto-routes/blob/v0.8.4/README.md)):

- Route files end in `.ts`, `.tsx`, `.js`, `.jsx`, `.md` or `.mdx`; `*.server.<ext>` is never a route; a file or folder
  whose name starts with `+` (the colocation character) is not a route; `ignoredRouteFiles` globs drop files.
- `/` and `.` both separate segments; `[.]` keeps a literal dot (`robots[.]txt.ts` is `/robots.txt`); `$name` is a
  parameter, a lone `$` the splat, `(x)` optional (`($lang)` is `:lang?`).
- A segment starting with `_` adds nothing to the URL (`_auth/`, `_marketing/`); a trailing `_` is dropped from the URL
  (`$noteId_.edit` is `/:noteId/edit`, `password_.create` is `/password/create`).
- `index` / `_index` (as a file or a last dotted part) is an index route; a trailing `route` / `_route` part in a folder
  path is dropped.
- Only `_layout` files nest: a route renders inside the nearest `_layout` whose folder path is a prefix of its own, an
  index inside the `_layout` of its own folder. Without a `_layout`, a folder is only organisation (siblings, not
  children). A trailing `_` does not escape a layout here: `password_.create.tsx` still renders inside
  `settings/profile/_layout.tsx`.

Checked against the generator itself: version 0.8.4 run (outside the clone, in a throwaway folder) over Epic Stack's file
list, with Epic Stack's `ignoredRouteFiles`, builds 48 route entries, and the migrator's reader builds the same 48 with the
same paths, files and layout parents (`test/source-stacks.test.ts`, list at `test/source-fixtures/epic-stack-routes.txt`,
88 files at commit `1b0bf39`). Three of the 48 are layouts with an index route at their own path
(`users/$username/notes/_layout.tsx`, `settings/profile/_layout.tsx`, `settings/profile/two-factor/_layout.tsx`), so the
source scan lists **45 routes**. Each now carries `layouts`, the layout files it renders inside.

| Path | File (under `app/routes/`) | Inside |
| --- | --- | --- |
| `/` | `_marketing/index.tsx` | |
| `/*splat` | `$.tsx` | |
| `/about`, `/privacy`, `/support`, `/tos` | `_marketing/*.tsx` | |
| `/admin/cache` | `admin/cache/index.tsx` | |
| `/admin/cache/lru/:cacheKey` | `admin/cache/lru.$cacheKey.ts` | |
| `/admin/cache/sqlite` | `admin/cache/sqlite.tsx` | |
| `/admin/cache/sqlite/:cacheKey` | `admin/cache/sqlite.$cacheKey.ts` | |
| `/auth/:provider` | `_auth/auth.$provider/index.ts` | |
| `/auth/:provider/callback` | `_auth/auth.$provider/callback.ts` | |
| `/forgot-password`, `/login`, `/logout`, `/reset-password`, `/signup`, `/verify` | `_auth/*.tsx` | |
| `/me` | `me.tsx` | |
| `/onboarding` | `_auth/onboarding/index.tsx` | |
| `/onboarding/:provider` | `_auth/onboarding/$provider.tsx` | |
| `/resources/download-user-data`, `/resources/healthcheck`, `/resources/images`, `/resources/theme-switch` | `resources/*.tsx` | |
| `/robots.txt`, `/sitemap.xml` | `_seo/robots[.]txt.ts`, `_seo/sitemap[.]xml.ts` | |
| `/settings/profile` | `settings/profile/index.tsx` | `settings/profile/_layout.tsx` |
| `/settings/profile/change-email`, `/connections`, `/passkeys`, `/password`, `/photo` | `settings/profile/*.tsx` | `settings/profile/_layout.tsx` |
| `/settings/profile/password/create` | `settings/profile/password_.create.tsx` | `settings/profile/_layout.tsx` |
| `/settings/profile/two-factor` | `settings/profile/two-factor/index.tsx` | `settings/profile/_layout.tsx` > `two-factor/_layout.tsx` |
| `/settings/profile/two-factor/disable`, `/verify` | `settings/profile/two-factor/*.tsx` | `settings/profile/_layout.tsx` > `two-factor/_layout.tsx` |
| `/users` | `users/index.tsx` | |
| `/users/:username` | `users/$username/index.tsx` | |
| `/users/:username/notes` | `users/$username/notes/index.tsx` | `users/$username/notes/_layout.tsx` |
| `/users/:username/notes/:noteId` | `users/$username/notes/$noteId.tsx` | `users/$username/notes/_layout.tsx` |
| `/users/:username/notes/:noteId/edit` | `users/$username/notes/$noteId_.edit.tsx` | `users/$username/notes/_layout.tsx` |
| `/users/:username/notes/new` | `users/$username/notes/new.tsx` | `users/$username/notes/_layout.tsx` |
| `/webauthn/authentication`, `/webauthn/registration` | `_auth/webauthn/*.ts` | |

Not routes: the `*.server.*` and `*.test.*` files, `users/$username/notes/+shared/*` and `_marketing/+logos/*`.
Two small differences from the generator, neither affecting Epic Stack: an optional static segment `(en)` is listed
without its `?` (as the migrator's flat-file reader already does), and a root-level `+` file is skipped where the
generator throws.

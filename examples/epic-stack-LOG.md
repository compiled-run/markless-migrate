# Migration log: Epic Stack to Markless

Status: **plan only, nothing ported yet** (2026-12-20). This port is not publicly listed: it stays out of the README's
"Ports so far" table and every showcase until the owner says otherwise. It will later be deployed unlisted to the owner's
Cloudflare account behind a spend guard; nothing is deployed from this log yet.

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

Undecided, needs the owner: **GitHub sign-in** (`/auth/github`, `/auth/github/callback`, `/onboarding/github`,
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
| 5 | `app/routes/users/$username/notes/_layout.tsx:18` | Notes are read with no `orderBy`. SQLite returns them in insert order; Postgres may move an updated row to the end | Keep the original's order on SQLite; on Postgres add the order SQLite gives (`createdAt`, then `id`) so editing a note does not move it in the list. Record it as a deliberate difference from "no order" |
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

(Filled in by the port.)

## Iterations

| # | Time | Green (SQLite) | Green (Postgres) | What the check caught, and what changed |
| --- | --- | --- | --- | --- |

## Accepted differences

(Only the owner accepts.)

## Markless limitations hit

## markless-migrate problems found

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

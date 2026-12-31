# Migration log: Atomic CRM to Markless

Status: **set-up done, front-end approach awaiting a decision** (2026-12-21; plan 2026-12-20). This port is not publicly listed: it stays out of the README's
"Ports so far" table and every showcase until the owner says otherwise. It will later be deployed unlisted to the owner's
Cloudflare account behind a spend guard; nothing is deployed from this log yet.

## What is migrated

| Part | Upstream | Commit | Licence |
| --- | --- | --- | --- |
| Old app | [marmelab/atomic-crm](https://github.com/marmelab/atomic-crm) (React single-page app on ra-core 5 and shadcn/Base UI, a hash router, `ra-supabase-core` data and auth providers; server: Supabase, run locally in Docker) | `06572fa83cfc4b341a8d8830c7a4fcb6bf0a1f52` (2026-12-18) | MIT |

`deploy/atomic-crm/fetch-old.sh` clones that commit into `deploy/atomic-crm/old` (gitignored), runs `npm ci` and
`npm run build`, and writes `dist/config.js` from `.env.development` (the local Supabase URL and its public local key,
both committed upstream). Supabase is started from that folder with `npx supabase start` (Docker). Upstream source is
never edited.

The front end is converted by the migrator into `examples/atomic-crm-markless`. The original has no server code to
convert: its server is Supabase (Postgres, a generated REST API, GoTrue sign-in, Storage and Deno edge functions), so the
Markless server half is written new, in app code, and runs on both Postgres and SQLite.

## Scope

In: email and password sign-in, first-user sign-up, admin-created users (sales) and their set-password link, forgot and
set password, contacts, companies, deals (the board, archive and unarchive), tasks, contact and deal notes, tags, sales
users, the dashboard (counts, hot contacts, deals chart, activity log, my tasks), settings and profile, global search in
the header, contact merge. Avatars and logos: uploads go to the Storage bucket `attachments` upstream; the port needs a
small file store for them even though note attachments are out.

Out (owner, 2026-12-20): CSV and JSON import (`/import`), the MCP function and `/oauth/consent`, inbound email (Postmark),
note attachments, single sign-on, translations. Also dropped: the production telemetry pixel
(`src/components/atomic-crm/root/CRM.tsx:135-147`).

## Running the original locally with seeded data

Paths below are in the original; `acrm/` = `src/components/atomic-crm/`.

```bash
deploy/atomic-crm/fetch-old.sh                     # clone, install, build, dist/config.js for local Supabase
cd deploy/atomic-crm/old
npx supabase start                                 # Docker: API 54321, Postgres 54322, Studio 54323, mail (Inbucket) 54324
npx supabase db reset                              # migrations + supabase/seed.sql
npx serve -l 47350 -s dist                         # the built front end (or `npm run dev` on 5173)
```

- **There is no sample data for Supabase mode.** `supabase/seed.sql` only fills `favicons_excluded_domains`. The rich data
  (5+ sales, 55 companies, 500 contacts, 1200 contact notes, 50 deals, 300 deal notes, 400 tasks) exists only in the
  in-browser demo generator `acrm/providers/fakerest/dataGenerator/`, which draws from the `faker` 5 package with no fixed
  seed. The port's first job is a seed script: run that generator once with a fixed seed, insert the rows into the
  original's Postgres (through the Supabase admin API for the users, SQL for the rest), and dump it with `pg_dump`. The
  same rows load into the port's Postgres and SQLite, so both sides show the same data. Keep the dump, not the generator
  output, as the frozen data (`~/.mm-pg/atomic-crm/seed.dump`), and restore it before every check.
- The first visit to an empty database goes to `/#/sign-up` (`init_state` view). With the seed, the first sale is the
  admin; give it a known password for `--auth`.
- Demo mode without Docker (`npm run dev:demo`, port 5174, login `janedoe@atomic.dev` / `demo`) runs on FakeRest in the
  browser. It is not the original's server behaviour; use it only to look around.
- Env var names the original reads: `VITE_SUPABASE_URL`, `VITE_SB_PUBLISHABLE_KEY`, `VITE_IS_DEMO`, `VITE_INBOUND_EMAIL`,
  `VITE_ATTACHMENTS_BUCKET`; e2e also `SERVICE_ROLE_KEY` and `PLAYWRIGHT_BASE_URL`. The values are the local Supabase
  defaults committed in `.env.development` and `.env.e2e`; nothing real is needed.

## Routes in scope

A hash router: every old URL is `/#/<path>` (ra-core's default, `acrm/root/CRM.tsx` passes no router). The new app serves
`/<path>`, and an old `/#/<path>` link must land on it (check does this with `plan --source` or `--old-hash-routes`).
Resources read lists through `getList(resource, {filter, sort, pagination})`; `contacts` and `companies` read the
`contacts_summary` and `companies_summary` views and write the base tables (`acrm/providers/supabase/dataProvider.ts:69-105`).

| Path | File | Reads | Writes |
| --- | --- | --- | --- |
| `/` dashboard | `acrm/dashboard/Dashboard.tsx` | totals of contacts, contact notes, deals; hot contacts (`status=hot`, mine, `last_seen DESC`, 10); deals created in the last three months; `activity_log` (date DESC, 10 a page, infinite); my tasks (`due_date ASC`) | task done and postpone (`acrm/tasks/Task.tsx`) |
| `/login` | `acrm/login/StartPage.tsx` | `init_state`; sends to `/sign-up` when empty | session |
| `/sign-up`, `/sign-up/confirm` | `acrm/login/SignupPage.tsx` | `init_state` | first user and its sale (admin); later sign-ups refused unless invited |
| `/forgot-password`, `/set-password`, `/auth-callback` | `src/components/supabase/*`, `public/auth-callback.html` | token from the emailed link | reset email; new password |
| `/contacts` | `acrm/contacts/ContactList.tsx`, `ContactListFilter.tsx` | `contacts_summary`, 25 a page, `last_seen DESC`; filters `q`, `last_seen@gte/@lte`, `status`, `tags@cs`, `nb_tasks@gt`, `sales_id`; tags | bulk tag (`BulkTagButton.tsx`) |
| `/contacts/create`, `/contacts/:id` | `ContactCreate.tsx`, `ContactEdit.tsx`, `ContactInputs.tsx` | companies, active sales (`disabled@neq`) | contact create/update; company created inline |
| `/contacts/:id/show` | `ContactShow.tsx`, `ContactAside.tsx` | contact, its notes (`date DESC`, 25 a page), tasks, company, tags | notes CRUD (a new note also sets the contact's `last_seen` and `status`, `acrm/notes/NoteCreate.tsx:91`); tasks; tags; delete; **merge** (`ContactMergeButton.tsx`: candidates, counts of tasks, notes and deals, then `mergeContacts`) |
| `/companies` | `acrm/companies/CompanyList.tsx` | `companies_summary`, 25 a page, `name ASC`; filters `q`, `size`, `sector`, `sales_id` | |
| `/companies/create`, `/companies/:id`, `/companies/:id/show` | `CompanyCreate`, `CompanyEdit`, `CompanyShow.tsx` | company; its contacts (`last_name`), deals (`name`), activity | company create/update, logo |
| `/deals` (board; `create`, `:id`, `:id/show` open over it) | `acrm/deals/DealList.tsx`, `DealListContent.tsx`, `DealShow.tsx`, `DealCreate.tsx`, `DealEdit.tsx`, `DealArchivedList.tsx` | deals not archived, `index DESC`, 100; filters `q`, `company_id`, `categories@ov`, `sales_id`; deal notes; contacts of `contact_ids`; archived list | drag: both columns re-read, then one `update` per moved deal (`DealListContent.tsx:135-235`); create shifts every index by one (`DealCreate.tsx:42`); archive, `unarchiveDeal`; deal notes CRUD |
| `/sales`, `/sales/create`, `/sales/:id` | `acrm/sales/*` | sales (`first_name ASC`, `q`) | admin: create user (invite), update, disable |
| `/settings` | `acrm/settings/SettingsPage.tsx`, `SettingsTags.tsx` | `configuration` (id 1), tags | admin: configuration; tags CRUD |
| `/profile` | `acrm/settings/ProfilePage.tsx` | my sale | my name, email, avatar, secondary emails; password change (sends a reset email) |
| header search | `globalSearch` -> RPC `global_search` | six resources, ranked, at most 200 each | |

Out-of-scope routes still in the tree: `/import`, `/oauth/consent`; `/changelog` is static and cheap to keep.

## Data model

Final schema in `supabase/schemas/01_tables.sql` (the declarative copy of what `supabase/migrations/` (36 files) adds
up to). Ids are `bigint` identity unless noted.

| Table | Columns that matter | Relations | Array or JSON column, and its portable form |
| --- | --- | --- | --- |
| sales | first_name, last_name, email (citext), administrator, disabled, user_id (uuid, auth.users) | | `avatar jsonb` -> JSON text; `secondary_emails jsonb` -> table `sale_emails` (makes the cross-sale uniqueness check one unique index) |
| companies | name, sector, size, website (citext), phone_number, address, zipcode, city, state_abbr, country, description, revenue, tax_identifier, created_at, sales_id | sales | `context_links json` -> JSON text; `logo jsonb` -> JSON text |
| contacts | first_name, last_name, gender, title, background, status, has_newsletter, first_seen, last_seen, linkedin_url, company_id (cascade), sales_id | companies, sales | `tags bigint[]` -> join table `contact_tags` (cascade on tag delete); `email_jsonb`, `phone_jsonb` -> JSON text plus a derived lower-case text column for search; `avatar jsonb` -> JSON text |
| contact_notes | contact_id (cascade), text, date, status, sales_id | contacts, sales | `attachments jsonb[]` -> out of scope; JSON text, always empty |
| deals | name, stage, description, amount, index, created_at, updated_at, archived_at, expected_closing_date (date, CHECK 1900-2900), company_id (cascade), sales_id | companies, sales | `contact_ids bigint[]` -> join table `deal_contacts`; `categories text[]` -> join table `deal_categories` (or JSON text filtered in app code) |
| deal_notes | deal_id (cascade), type, text, date, sales_id | deals | `attachments jsonb[]` -> as contact_notes |
| tasks | contact_id (cascade), type, text, due_date, done_date, created_at, sales_id | contacts | |
| tags | name, color | | |
| configuration | id = 1 (singleton CHECK) | | `config jsonb` -> JSON text |
| favicons_excluded_domains | domain | | |
| user_invitations | user_id (uuid) | | |

Also: a generated `fts tsvector` column with a GIN index on contacts, companies, deals, tasks and both note tables
(`supabase/schemas/08_search.sql:46-84`) -> dropped, replaced by a stored lower-case, accent-free `search_text` kept by app
code. `citext` -> lower-cased text compared with `lower()`. Timestamps stored as ISO 8601 UTC text on SQLite so string
order is time order; `NULLS LAST` written out in every sort (`dataProvider.ts:33` sorts `asc,desc.nullslast`, and the two
databases put nulls at opposite ends by default).

## Both databases: what replaces each piece of database logic

Counts in the final schema: 4 views, 20 SQL functions, 17 triggers, 33 table policies + 3 Storage policies, RLS on all 11
tables, 1 Storage bucket.

| Piece (file in `supabase/schemas/`) | What it does | What replaces it in the port |
| --- | --- | --- |
| view `activity_log` (`03_views.sql`) | union of created companies, contacts, contact notes, deals, deal notes, with the row as JSON | one portable `UNION ALL` query (or five queries merged in app code, as `acrm/providers/commons/activity.ts` does), sorted by date with limit and offset |
| view `companies_summary` | companies + `nb_deals`, `nb_contacts` | portable `GROUP BY` or correlated counts |
| view `contacts_summary` | contacts + `company_name`, open `nb_tasks`, `email_fts`/`phone_fts` via `jsonb_path_query_array` | portable join and count; email and phone text from the stored derived column |
| view `init_state` (security definer) | whether any sale exists | `SELECT EXISTS (SELECT 1 FROM sales)` behind an anonymous endpoint |
| `set_sales_id_default` + 6 triggers (`02_functions.sql`, `04_triggers.sql`) | fills `sales_id` from `auth.uid()` on insert into companies, contacts, contact notes, deals, deal notes, tasks | create handlers set it from the session |
| `handle_company_saved` + trigger; helper `get_domain_favicon` (HTTP from inside Postgres) | logo from the website's favicon when empty | server code, best effort; no network call in checks (block the hosts, same on both sides) |
| `lowercase_email_jsonb` + trigger | lower-cases contact emails | contact create/update handler |
| `handle_contact_saved` + trigger; helper `get_avatar_for_email` (Gravatar over HTTP) | avatar from Gravatar or favicon | server code, as above |
| `handle_contact_note_created_or_updated` + trigger | sets `contacts.last_seen` to the note's date if newer | same transaction as the note insert |
| `handle_tag_deleted` + trigger | removes the tag id from every `contacts.tags` | `ON DELETE CASCADE` on `contact_tags` |
| `handle_new_user` + trigger on `auth.users` | refuses sign-up once a sale exists unless invited; creates the sale; first user is admin | sign-up and invite endpoints |
| `handle_update_user` + trigger on `auth.users` | copies name and email from auth to sales | gone: the app owns the users table |
| `is_admin` | used by configuration policies | session check `administrator` |
| `get_user_id_by_email` | used by the `users` edge function | plain select |
| `merge_contacts` (SQL) | unused by the front end; differs from the edge function on `first_seen` | not ported; the edge function's behaviour is the reference |
| `global_search`, `search_unaccent`, `search_document`, `search_query`, `search_attachment_titles` (`08_search.sql`) | tsvector prefix search with `unaccent`, `ts_rank`, at most 200 per resource | `LIKE` on `search_text` per word, name matches ranked first in app code, same cap; `e2e/globalSearch.spec.ts` must pass |
| `cleanup_note_attachments`, `get_note_attachments_function_url` + 4 triggers (`pg_net`) | delete attachment files | out of scope |
| policies: authenticated may select, insert, update, delete (`05_policies.sql`) on companies, contacts, contact_notes, deals, deal_notes, tags, tasks (28) | any signed-in user does anything | every endpoint requires a signed-in, not disabled user |
| policy: authenticated may select sales (1); writes only through the edge function | | read for any user; writes only through admin or self endpoints |
| policies on configuration (3): select for all, insert/update for admins | | admin check |
| policy: all on favicons_excluded_domains (1); user_invitations with RLS and no policy | | server-internal |
| Storage policies on bucket `attachments` (3, `07_storage.sql`) | | upload endpoint + file store (avatars, logos) |

Edge functions in scope (`supabase/functions/`): `users` (admin creates a user: email unique across primary and secondary
emails, invite record, auth user, invite email, disabled and admin flags; PATCH for self or admin), `update_password`
(sends a reset email), `merge_contacts` (one transaction: move tasks and notes, swap the id in deals' contact lists,
merge fields, delete the loser). Out: `postmark`, `mcp`, `delete_note_attachments`. GoTrue features to replace: password
hashing, sessions, ban of disabled users at sign-in and on every request, invite and recovery tokens and their emails.

## The original's own end-to-end tests

`playwright.config.ts`: `testDir: e2e`, `.env.e2e`, `baseURL` from `PLAYWRIGHT_BASE_URL` (default
`http://localhost:5175`), one worker, two retries on CI, projects **Desktop Chrome** and **Mobile Chrome (Pixel 5)**. The
upstream run is `make test-e2e` (a second Supabase on 54341 from `supabase/config.e2e.toml`, `vite --mode e2e` on 5175).

| Spec | Covers |
| --- | --- |
| `e2e/onboarding.spec.ts` | first-user sign-up on an empty database, dashboard steps, add a contact with an inline company and email, add a note |
| `e2e/signup.spec.ts` | a second sign-up refused; an admin creates a user from `/#/sales` (desktop only) |
| `e2e/adminAccountManagerFilter.spec.ts` | admin filters contacts by account manager; a non-admin sees no such filter |
| `e2e/bulkContactTags.spec.ts` | tag several contacts at once |
| `e2e/createContactFromDeal.spec.ts` | create a missing contact from the deal form |
| `e2e/globalSearch.spec.ts` | an old contact still found when 12 newer notes mention it (the per-resource cap) |
| `e2e/userAddingATask.spec.ts` | add a task to a contact |

All seven are in scope. **They cannot run against the port unchanged**: `e2e/fixtures.ts` resets the database before every
test and creates users, sales, companies, contacts and notes through a Supabase admin client (`SERVICE_ROLE_KEY`, Supabase
API on 54341). Against the port there is no Supabase. Proposed: a port-side replacement of `e2e/fixtures.ts` only (same
exported fixtures and helpers, talking to the port's database or a test-only reset endpoint), kept in
`deploy/atomic-crm/e2e/`, with the seven spec files copied byte for byte beside it before each run and a check that they
still match the pinned commit. Specs are never edited. This is a decision for the owner to confirm; until then it is the
working plan. Specs open `page.goto("/#/sales")`, so the port must accept hash URLs.

### Results

Run: `ATOMIC_E2E=1 deploy/atomic-crm/local.sh new sqlite|pg && deploy/atomic-crm/e2e/run.sh` (both projects,
`--retries=0`; `run.sh` copies the seven specs from the pin and checks their bytes; the port's `fixtures.ts` is
`deploy/atomic-crm/e2e/fixtures.ts`). On Markless 0.25.0 as released, 2026-12-21, commit 1917914a:

| Spec (tests) | Desktop Chrome, SQLite | Desktop Chrome, Postgres | Mobile Chrome, SQLite | Mobile Chrome, Postgres |
| --- | --- | --- | --- | --- |
| adminAccountManagerFilter (2) | pass | pass | pass | pass |
| bulkContactTags (1) | pass | pass | skipped by the spec | skipped by the spec |
| createContactFromDeal (1) | **fail** (M21) | **fail** (M21) | skipped by the spec | skipped by the spec |
| globalSearch (1) | **fail** (M21) at 1917914a; pass since e948dd25 (see M21) | **fail** (M21) at 1917914a | pass | pass |
| onboarding (1) | **fail** (M21) | **fail** (M21) | pass | pass |
| signup (2) | pass | pass | 1 pass, 1 skipped by the spec | 1 pass, 1 skipped by the spec |
| userAddingATask (1) | pass | pass | pass | pass |

The red ones are Markless defect M21 (a layout's children lose their attribute updates). Which specs it hits moves with
small changes of the page (`globalSearch` was red again for one build that drew one button less).

2026-12-21 15:30, side by side, both projects together, the same on SQLite and Postgres:

| | Passed | Failed | Skipped by the specs |
| --- | --- | --- | --- |
| Markless 0.25.0 as released | 13 | 2 (`createContactFromDeal`, `onboarding`, Desktop Chrome) | 3 |
| with the M21 fix put into the installed package for the run (not committed, restored after) | 15 | 0 | 3 |

**Since the evening of 2026-12-21, 0.25.0 as released: 15 passed, 0 failed, 3 skipped by the specs, on SQLite and on
Postgres, nothing patched.** M21 is not fixed in Markless; the port no longer sets it off. Its trigger here was the
search button's `@if (icon)` on a prop that never changes. The original's search is a drawer on phones, with its own
sources and links, so the phone search became a component of its own (`components/mobile/search.tsrx`) and the desktop one
lost that `@if`. That was done for the phone, not to go round the defect, but it does go round it: the last commit that
shows M21 is `f9a400ae`. Anything that puts such an `@if` before a layout's children would bring it back.

## Server read and write shapes this port exercises

Names from the Markless goal note `notes/T002-server-split.md`, used only here:

- **S1** a server read driven by browser state: every list (filter, sort, page), the board's filters, header search.
- **S2** a server read used only before the page is shown: show pages, dashboard totals, settings.
- **S3** a plain export of a `.tsrx` file reaching server code: shared models and validation (`acrm/types.ts`,
  `acrm/contacts/contactModel.ts`) used by both the forms and the new server.
- **S4** every server read written twice: at scale, since every list is also re-read after each write.
- **S5** a secret not read from `process.env` reaching the browser: the upstream service-role key lives in `.env.e2e`;
  the port's own session secret must never reach a browser chunk.
- **S6** dev server and build disagree about server-only code.
- **S7** a browser-capable SDK given a secret: `@supabase/supabase-js` is exactly this; the port must not ship it, and
  nothing server-side may be importable from a page module.
- Beyond S1-S7: one write must show on every page that shows the record (the scenarios below).

## Cross-route scenarios, by hand and by test

1. Rename a company; open Contacts, then the deal board: every row and card shows the new name with no reload.
2. Drag a deal to another stage, then within a second click three other sections: the move is kept, the order of both
   columns is the same after a reload, and the dashboard's chart includes it.
3. Mark a task done on the dashboard; open its contact: done there too.
4. On Contacts filter by tag and status, sort, go to page 3, open a contact, press back: filters, sort and page return.
5. Start a save in an edit form, then click through five sidebar sections in two seconds: the save lands once, no page
   shows old data, nothing flashes an error.
6. Delete a record and switch pages before the save completes; undo (ra-core's undoable delete) still works.
7. Merge two contacts; their notes, tasks and deals all show under the winner, and the loser's page is gone.
8. Disable a sale as admin; that user's open session is refused on its next request; it is gone from account manager pickers.
9. The same steps on Postgres and SQLite give the same lists in the same order (nulls last, case-insensitive search).

### Scenario results (2026-12-21, `deploy/atomic-crm/tools/scenarios.mjs`, on the seed after `local.sh reset`)

| # | Port on SQLite | Port on Postgres | Original | Seen |
| --- | --- | --- | --- | --- |
| 1 | pass | pass | pass | "Yundt, Wiegand and Hirthe Renamed" on 1 contact row and 3 deal cards |
| 2 | pass | pass | pass | deal 5 dragged to Won lands first; the board's order is the same after a reload |
| 3 | pass | pass | pass | the first upcoming task checked on the dashboard is checked on contact 369 |
| 4 | pass | pass | pass | back to `/contacts?filter={"status":"cold"}&order=ASC&page=1&perPage=25&sort=last_name` (the filter "cold" has under 3 pages, so the page step did not run) |
| 5 | pass | pass | **fail** | the port writes an edit at Save; the original's edit is undoable, written when its toast goes, so the page opened right after still shows the old title. The port's contact and company edits now show the same "Element updated" toast with Undo (Undo writes the fields back; `lib/undo-edit.ts`, checked on both databases: title and company name back after Undo); the write itself still goes at Save, because the port's pages are read on the server. Proposed acceptance |
| 6 | pass | pass | pass | Undo after switching sections keeps the contact |
| 7 | pass on 0.25.0 since the phone search is a component of its own (failed before, from M21) | pass (same) | not run (the original's database is not to be touched in this stage) | on released 0.25.0 the target picker's popover never shows: its `hidden` and `aria-expanded` bindings in the dialog body (mounted by an `@if` arm) do not update, Markless M21. With the M21 fix put into `node_modules` for one run (restored after): Laura Labadie (17) merged into Nettie Bins (319), the dialog listed "3 notes will be reassigned, 1 email address will be added, 2 phone numbers will be added", her notes show on /contacts/319/show, /contacts/17/show no longer shows her |
| 8 | pass | pass | **fail** | the port refuses a disabled sale's session on the next request (a server rule written for it); the original keeps it until the token expires. To list for acceptance or align |
| 9 | same list | same list | same list | 16 names, the same order on all three |

## Plan command

Not run in this preparation: `plan` needs the original running (`src/plan/command.ts:17`) and a browser. Run it later
from the new app's folder, with Supabase and the built front end up:

```bash
node ../../src/cli.ts plan --old http://localhost:47350 --source ../../deploy/atomic-crm/old
```

The migrator reads hash routing from React Router sources (docs/check.md, "Which routes"); whether it finds ra-core's
`<Resource>` routes, which are not React Router `<Route>` elements, is unverified. If not, list the routes in
`.migrate/samples.json` and report the gap as a migrator fix.

## Risks found in the source

1. The front end speaks PostgREST: filter keys like `tags@cs`, `categories@ov`, `archived_at@is`, `id@neq`, `@or` with
   `@ilike`, and `nullslast` sorts (`acrm/contacts/ContactListFilter.tsx`, `acrm/deals/DealList.tsx:51,84`,
   `acrm/providers/supabase/dataProvider.ts:33,445`). The new server needs one translator from that grammar to portable SQL;
   `acrm/providers/fakerest/internal/transformFilter.ts` lists the operators in use.
2. Search is Postgres-only (tsvector, `unaccent`, `ts_rank`, GIN; `jsonb_path_query_array` in `contacts_summary`), in
   `supabase/schemas/08_search.sql` and `03_views.sql`; the replacement must keep ranking and the 200-per-resource cap.
3. Business rules live in triggers, GoTrue and Deno functions (`supabase/schemas/02_functions.sql`, `04_triggers.sql`,
   `supabase/functions/users/index.ts`, `merge_contacts/index.ts`), and the board reorder is N separate updates with no
   transaction (`acrm/deals/DealListContent.tsx:135-235`), which on Postgres with a pool can interleave.

Also: no seed data for Supabase mode (above); the e2e fixtures are Supabase-bound (above); mobile persists React Query to
localStorage with `offlineFirst` (`acrm/root/CRM.tsx:283-312`), so replayed writes reach the server.

## Set-up

Machine: Docker from Homebrew's free `colima`, `docker`, `docker-compose` (`colima start --cpu 6 --memory 12 --disk 60`);
Supabase CLI 2.122.0 through `npx supabase` in the original's folder; Postgres 17 client tools from Homebrew.

The tools' browsers find this machine and nothing else since 2026-12-22 04:00 (`deploy/atomic-crm/tools/browser.mjs`, and the
same rule in the specs' `playwright.config.ts`). Before that, tools and probes that did not block the hosts themselves, and the
specs, opened pages whose pictures they then asked of favicon and avatar hosts (demo names and websites, no accounts or keys).

1. `deploy/atomic-crm/fetch-old.sh`: clone at the pin, `npm ci` (npm 11 blocks install scripts; the build did not need
   them), `npm run build`, `dist/config.js` from `.env.development`.
2. `npx supabase start` in `deploy/atomic-crm/old`: 36 migrations, 11 containers. `deploy/atomic-crm/block-outside.sh`
   then rejects every packet from the Supabase network to a non-private address inside the colima VM. Without it the
   contact and company triggers call Gravatar and each website from inside Postgres. With it,
   `get_avatar_for_email()` answers `ERROR` in 30 ms, so a contact saved without an avatar gets `{"src":"ERROR"}` on the
   old side (the port must do the same; see "Avatars and logos" below when written). Edge functions were started once
   before blocking (`OPTIONS` to `users`, `merge_contacts`, `update_password`: 204 each).
3. The original's front end: `npx serve -l 47350 -s dist` (pid in `~/.mm-pg/atomic-crm/old.pid`).
4. Seed, `deploy/atomic-crm/seed/seed.sh`:
   - `generate.ts` runs the original's `dataGenerator` bundled by the original's own esbuild, with both faker instances it
     imports (`faker/locale/en` and `faker/locale/en_US`, separate Mersenne twisters) seeded with 20261218,
     `Math.random` seeded (faker's address module uses it), and `Date`/`Date.now()` fixed at 2026-12-18T12:00:00Z. Two
     runs give byte-identical JSON.
   - `load-old.mjs` makes the 6 users through GoTrue's admin API (`/auth/v1/admin/users`, the local default secret key read
     from `npx supabase status` at run time), first Jane Doe (the `handle_new_user` trigger makes her sale the admin), the
     others after a `user_invitations` row each, with fixed user ids `00000000-0000-4000-8000-00000000000n`. Every other row
     goes in by SQL as `supabase_admin` with `session_replication_role = replica` (no triggers, so no avatar lookups).
     Ids are the generator's plus one (it counts from 0). Emails lower-cased, as the `lowercase_email_jsonb` trigger would.
     Password for every user: `atomic-crm-demo` (`seed/common.mjs`; the generator's `demo` is under GoTrue's minimum of 6).
   - Rows: 6 sales, 6 tags, 55 companies, 500 contacts, 1,200 contact notes, 50 deals, 300 deal notes, 400 tasks.
   - `pg_dump -Fc --data-only -t 'public.*' -t auth.users -t auth.identities` to `~/.mm-pg/atomic-crm/seed.dump`
     (`-n public` with `-t` dumps only the `-t` tables, so the schema is given as a table pattern). Restore before each check:
     `truncate auth.users, public.<11 tables> cascade` then `pg_restore --data-only --disable-triggers`, 0.2 s.
5. `npm create markless@latest -- atomic-crm-markless --yes --starter minimal --agents claude-code --no-git --no-workspace`
   (Markless 0.25.0); its own `npm install` failed on a peer range (`@vitejs/devtools`), `npm install --legacy-peer-deps` passed.
6. `plan --old http://localhost:47350 --source ../../deploy/atomic-crm/old --auth .migrate/auth.json` (after the four tool
   fixes below): 28 routes loaded at `/#<route>`, 76 listed (46 reached only signed in: the contacts, companies and deals the
   dashboard and lists link to), hash routing, a `signed-in` guard from `<Admin requireAuth>`, login at `/login`.
   `deploy/atomic-crm/auth.json` (copied to `.migrate/auth.json`) has two roles, `admin` (Jane Doe) and `member` (sale 2),
   credentials from `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`MEMBER_EMAIL`/`MEMBER_PASSWORD`. The login form's labels are
   `Email *` and `Password *` (the required mark is in the label); plan's starter said `Email`, which `getByLabel(exact)`
   does not find. `deploy/atomic-crm/samples.json`: contact 319 (6 notes, a task, a tag), note 189, company 52 (12
   contacts, 3 deals), deal 30 (11 notes), sale 2.
7. First `convert` of `/login` and `/contacts` as admin (`--block marmelab.com --block www.gravatar.com --block
   favicon.show`): 71 s, 2 pages, 28 assets, 6 layers. `/contacts` is a 277 kB snapshot with the seed's first 25 rows written
   into the markup (both the desktop and the phone copy). See "Open question" below.

## Controls that did nothing (found 2026-12-21 14:44, done 15:35)

Text comparisons had not shown that some controls looked right and did nothing. Now working on both databases, driven by
`deploy/atomic-crm/tools/features.mjs`; `dead-controls.mjs` clicks them and reports one that does nothing.

| Control | Where | Now |
| --- | --- | --- |
| Export | `/contacts` (list and selected rows), `/companies`, `/deals`, `/sales` | the filtered, sorted list as CSV (`lib/export.ts`, `lib/csv.ts`); the formatter gives the same bytes as jsonexport 3.2.0, the original's library, on all rows of the four lists (`scripts/csv-check.mjs`). The files downloaded from both sides were compared in 7 cases on both databases (2026-12-22, `deploy/atomic-crm/tools/exports.mjs`): 5 identical; ticked contacts and deals differ only by the original's internal `fts` column, left out here, and in deals by the order of rows that tie on `index` |
| Change (picture) | contact, company, profile (desktop, phone), settings (two logos), the New Contact drawer | drop or pick, crop with the original's Cropper.js, upload to the port's file store (`components/image-editor.tsrx`) |
| Edit note, Delete note | contact and deal notes; the phone note page | shown on hover or focus (they were invisible before), edited in place, in a drawer on phones (`components/note-item.tsrx`, `components/mobile/edit-drawer.tsrx`) |
| Task edit on a phone | `/tasks`, a contact's tasks | the drawer |
| Refresh (the round arrow in the header) | every desktop page | reads the page again. Found at 22:20 while going through the contacts page's reds: it asked the router for the page already shown, which the router ignores (M23), and `click-all.mjs` had passed it because the click moved the focus |
| Typing in a list's search field | `/contacts`, `/companies`, `/sales` | searches half a second after the last key, as the original; before, only Enter or leaving the field did |

Also found on the way and fixed: an administrator saving their own profile lost the administrator right (the page sent
only names and emails, and the server clears what is left out).

### Found by comparing page by page (2026-12-21 and 22)

Each was missing or wrong until now, on both databases; `tools/forms.mjs` checks each one by using it.

| What | Where |
| --- | --- |
| Someone who is no administrator saw the users' pages and the settings (the server refused their writes). Now "Access denied", as the original | `/sales`, `/sales/create`, `/sales/:id`, `/settings` |
| An unknown address answered a bare "Not found"; a missing record a blank page. Now the original's Not Found page, and the list with "Element does not exist" | everywhere |
| Desktop pages opened on a phone, where the original's phone admin has none of them | `/companies`, `/deals`, `/sales`, `/profile` |
| A list forgot its filter, sort, page and ticked rows on leaving it; now kept as ra-core keeps them, and forgotten on signing out. The deals board also stays filtered behind an open deal | the four lists |
| Notes showed Markdown as typed; now formatted by the original's `marked` and `dompurify` (loaded only for a note that has any) | contact and deal notes, the phone's note page |
| No status, addresses, dates or tags | the phone's contact, Details |
| Edit opened the desktop page; now the original's drawer | the phone's contact |
| Names and addresses could not be edited | the phone's settings |
| Tags could not be made or edited from a contact, and the settings' tag form was a plain list of colours | contact, settings |
| The currency list opened as a line one pixel wide | settings |
| A long note could not be opened (its length was guessed; now measured) | notes after the first |
| Phone types, gender icon, newsletter, LinkedIn were not shown | contact aside |
| No control had a tooltip | every icon button, the users' column headings, the copy rows |
| No way to refresh on a phone (the original's CSS turns the browser's own off): pulling the page down now does | the phone |
| The contacts and companies lists had no first-use page; the four lists did not say that nothing was found, and Export stayed on | the lists |
| The phone's contact said nothing where it had no notes or tasks | the phone's contact |
| From a phone's Create menu on the dashboard a note could not be saved at all and a task was saved for nobody: neither asked for its contact | the phone's Create note, Create task |
| Opening a menu or a dialog moved the page by up to 32 px (it stands in the page, and its parent made room for it) | many |
| The global search listed names first, then the newest; now by `ts_rank` as the original, computed in the app for both databases (`server/rank.ts`: 1,369 ranks, none different from Postgres's) | search |
| Every page downloaded the code of all 96 icons, which stood in one module: a file each now (`components/icons/`). About a fifth less JavaScript run on each page (dashboard 2,901 to 2,279 KB, contacts 2,588 to 2,147, deals 1,477 to 1,171; uncompressed, 1.5 s after load, `deploy/atomic-crm/tools/js-size.mjs`). The original runs 2,566 KB on nearly every page; the port 941 to 2,764, and fetches 3.7 to 4.9 MB with what it gets ahead for the links in view, more than the original's 2.6. The sizes in commit 6e0b1f96's message (1.80 to 0.76 MB) are wrong: counted before the fetching ahead was over | every page |
| A header link lost the focus where the next page comes with a header of its own (Contacts from the board or from New Contact) | the header |
| Someone who is no administrator had the account manager picker on the deals board; now the switch "Only deals I manage", as the original. For an administrator the picker is cleared by its own button or by picking the same one again, not by an entry "Clear"; the company filter ticks and clears likewise (`deploy/atomic-crm/tools/board-filters.mjs`, 14 of 14 steps equal) | the deals board |
| "Add tag" opens with "Create new tag" highlighted, as the original; so is the first manager in the board's picker | the contact, the board |
| "Select all" ticked the 25 rows shown, not all 500 that match; it goes once used, as the original's | the contacts list |
| What was deleted stayed on the page until its message went: now gone at once and back on Undo, with the counts and the next rows (`lib/deleted.ts`, `server/gone.ts`; `deploy/atomic-crm/tools/deletes.mjs`, 11 of 11 cases equal). A contact or company deleted from its own page still shows in the list until then, as in the original, whose list is read afresh; the port's stayed even after | contacts, notes, deals, tags |
| Escape and the arrows did nothing on the trigger of an open menu | every menu and select |
| Choosing the rows per page already chosen loaded the list again; clearing the search kept the focus in it; "Back to tags" lost the focus | the lists, the tag dialog |
| "Load more" under the tasks did nothing, and a task ticked or deleted left a gap: the rows can only come from the server (M11), so the page is drawn again with what it showed (`lib/page-memory.ts`) | the dashboard, a contact, the phone's tasks |
| An empty note was refused without a word; now "A note or an attachment is required" and the focus in it, as the original | the contact, the deal |
| "Clear value" on a select failed in what the browser draws (M36) | the task and contact dialogs |
| Close, and a press beside it, did nothing on the drawers that edit a contact, a task or a note (M33 again: a module's function passed by its name) | the phone |
| Every shortened note has "Read more" in the original (its empty list of attachments counts as one); the port had it only where the text was cut | contacts, deals |
| With a pop-up picker open, the press that closes it now also does what it was for | the board, the forms |
| The merge dialog listed the oldest contacts first; the users' filters show ten, as the original | merge, the lists |
| The focus: in the row just added, on the first option of an empty select, on what was pressed in the header, on the page number and the filter pressed, back where it was when a message is closed; by a finger a drawer leaves it where it was | many |
| A pick in the board's manager or company filter could be lost (seen on Postgres): it was sent from the option that went as the list closed | the deals board |
| The header's refresh button turns into a spinner while anything is read or saved (`lib/loading.ts`); the port gave no sign that it was busy | every desktop page |
| The chart's width was rounded, so at odd widths its lines stood up to half a pixel off | the dashboard |
| A redraw that failed left `?&` in the address | every page |
| "Reset to Defaults" changed the settings' address; "Clear filters" on the phone and the board's filters now write `displayedFilters` as the original | settings, the lists |
| The field of a new note grows while it is used; a message slides in; a contact's status has the kit's plain select; drawing a page again no longer counts as another visit of its contact; a note's Edit and Delete show to the pointer only, as the original's | the contact, the deal, messages |
| The exported CSV had `tags` and `contact_ids` in another place, and ticked contacts had two columns more (`company_name`, `nb_tasks`) | Export |
| The company picker listed by name, not the newest, without a tick on the one chosen | contact, deal, the board's filter |
| A form with something wrong in it left the focus on its button; the user form did not say which field was wrong | every form |
| A popup without room below opened out of sight; now on the other side, and again when its results arrive. A select lies over its button, as Base UI has it, but not its scroll arrows, nor its growing while it is scrolled | every menu, select and picker |

Deviations kept: a save that fails says so in every case (the original is silent for a task's tick and postponing and a contact's tags); rows that tie in the sorted column (two contacts named Abbott, sorted by last name) come by id, where the original leaves them as Postgres's sort does, by no rule; the exported deals and ticked contacts leave out `fts`, the original's search index, which its export takes along by accident; a contact's page for a missing contact goes to the list like its siblings (the original stays on an empty
page); on a phone `/contacts/create` and `/contacts/:id` go to `/contacts` (the original shows the list there under the old
address) and `/companies` is not found (the original shows an empty page).

Found by the check of `/deals` (iteration 26, 2026-12-22 07:35), in the port's own code:

| What | The original | The port before | Now |
| --- | --- | --- | --- |
| Moving a deal without a mouse | the board's library (@hello-pangea/dnd) lifts a focused card with Space, moves it with the arrows, drops it with Space, puts it back with Escape, and tells screen readers every step | nothing | the same, with the library's words |
| Moving a deal with a mouse | the card itself follows, the others make room, Escape puts it back, near the window's edge the page scrolls | a copy of the card followed; nothing made room; no Escape | the same as the original |
| Moving a deal with a finger | held for 120 ms, then it follows | a drag began at once and fought the page's own scrolling | the same as the original |
| The theme after signing out, and its key | under `RaStoreCRM.theme`, forgotten with the rest of the store | under `RaStore.theme` (a wrong reading of the source), kept | the same as the original |
| A list come back to | scrolled where it was left (`RestoreScrollPosition`) | at the top | scrolled where it was left |
| A disabled button | also `data-disabled` | `disabled` only | both, but for six (M37) |

Found by the check of `/companies` (iteration 26, 2026-12-22 08:48; that build was from before the changes above):

| What | The original | The port before | Now |
| --- | --- | --- | --- |
| `/companies`, `/companies/create`, `/companies/:id` on a phone; `/tasks` on a desktop | the bars and an empty page: the admin knows the resource and has no page for it | "Not Found" | the same as the original |
| `/tasks/:id` on a phone | the tasks | "Not Found" | the same as the original |
| Narrowing the window on a page the phone does not have (`/deals`, `/companies`) | swapped in place | a new document, 0.3 s later, with `?&` left in the address: the router loads a document for an answer that is not 200 | swapped in place; these addresses answer 200, as the original's all do |
| The number of rows a page picked again | the address says what is shown | nothing | the same as the original |
| The pointer leaving an open menu's items | nothing is highlighted, the arrows start from the top | the last item stayed highlighted | the same as the original |

Found by the check of `/companies/52/show` and `/tasks` (iteration 26, 09:12 and 09:29; 129 and 90 failures):

| What | The original | The port before | Now |
| --- | --- | --- | --- |
| The arrow keys, Home and End on tabs | move the focus between the tabs, going round; Tab comes back to the one left | nothing | the same as the original |
| **The first click of a first visit** | does what it says | lost, or half a second late: the page was drawn before the browser had said its width and time zone, and drew itself again on the first click | the server guesses both and says so (`middleware/request.ts`); where the guess is right nothing is drawn again, where it is wrong the page is asked for again before it shows |
| The search dialog | beside the page | in the header, so a part of its navigation for assistive technology | beside the page |
| A popup as it closes | the popup itself fades out | a copy of it did | the popup itself |

`tools/board-drag.mjs` lifts and moves cards on both sides (keyboard, mouse, finger; nothing is dropped elsewhere on the
original) and compares where every card stands, the marked column, the words announced, the scroll position and the
focus after each of 74 steps: all the same. `tools/scroll-back.mjs` compares the lists' scroll positions. What still
differs there: a record opened from a scrolled list starts at its top in the port, part-way down in the original (its
router leaves the window where it was); and the original forgets a list's place when the page visited next is empty
while it loads (the dashboard), the port keeps it.

### Found by the check of `/profile` (2026-12-22, run 26, admin, 169 failures)

33 are the French texts of the original (translations are out of scope). The port's own, mended:

- **A list's rows could not be removed or cleared** in the secondary emails, and a company's context links could not be cleared. Both
  have the original's buttons now, "Clear the list" asks first (`components/clear-rows.tsrx`), and an address that is none is refused by its field.
- **Edit showed both versions at once for a frame** (18 ms): ten `@if`s of one state, each fetching its own code. Now one `@if` with its `@else`.
- The words over a copy button stayed after the press; they go with it, as the original's.
- A select's list is an element of its own in its popup, the chosen option is marked, one option takes the tab key, and the trigger says
  on which side it is open: every select and "Rows per page".
- The language select had the wrong margin and transition, and the icons in "Edit" and "Cancel" stood in a wrapper.

`tools/rows.mjs` had printed what came of each step without comparing it with anything; all nine steps now do.

### How it feels beside the original (2026-12-22, owner's finding)

The owner used both versions side by side and found the original faster. `tools/feel.mjs` does what a person does on both
sides, with 100 ms added to every request of both, and times the first frame that answers a press and the last; saves are
answered by the tool, as either server would, so neither database is written. The whole table, before and after, is at the end of this section.

What was slow, and why:

| What | Cause | Now |
| --- | --- | --- |
| Closing a deal's dialog (outside, X, Escape, Cancel, Save) | the dialog is a page of its own, and went when the next page came | it leaves at once with the original's fade, the address follows (`lib/deal-dialogs.ts`, `takeAway` in `lib/popups.ts`) |
| Opening a deal | the same, the other way | it opens with what the board knows of it, and the server's page is fitted into it |
| Tabs, filters, page numbers, "Only deals I manage", Add filter | they changed with the next page | they answer the press (`lib/at-once.ts`), and what they lead to is asked for as the pointer comes to them |
| Avatars flashed on page changes | the server drew the initials and the browser put the picture in their place, so every page change put the initials back and made a new picture | both are in the page and the document's own script shows the right one (`lib/avatars.ts`): `tools/kept-pictures.mjs` looks at every frame of nine page changes, with 100 and with 800 ms added: no picture is blank, replaced or back to its initials |
| A dropped deal | it stood lifted until everything was saved and drawn again, and no other could be lifted if that never reported back (found by the Cloudflare worker) | it is put down at once with its columns' sums, moves queue, and the board is drawn again once, when no card is held: `tools/board-moves.mjs` makes three moves in a row, waiting, fast (four times over) and by keyboard, with 0, 40 and 300 ms added. Its first version passed by luck: about one run in two, the board as it was before the last move landed on it, because the move was handed over by an event whose handler runs a moment later, and because a redraw under way was not let go once the board had been drawn again before (`dropRedraw` in `lib/refresh.ts`) |
| Ticking a task, adding a note, deleting a note, saving a form | each waited for one or two requests more than it had to | the box turns with the answer to its save, a note shows before the contact's own change is written, a deleted note goes at once, a form does not read its record again before saving it |

**Company logos were cropped** to fill the circle, where the original shows them whole (`object-contain`, the company's name
as their text). Every check had passed: all the demo data's pictures are on hosts that are not asked, so both sides only ever
showed the initials, and no check ever saw a logo. `tools/pictures.mjs` now answers those addresses with drawn pictures, wide,
tall or square, on both sides. The check itself can do the same since branch `check/stand-in-pictures` (`--stand-in-pictures`, with a test
that shows a cropped logo passing without it and failing with it).

**The whole table.** Milliseconds from the press to the first frame that answers it / to the last one that changes, 100 ms added
to every request of both. "fades": it goes or comes over several frames; "at once": in one. The original and "now" (`df6dd0b9`): the middle of
three runs; "before" (the last build before `835d8a68`): one run. "none / over 5 s" on both sides: the tool's step does not do what it says
there, so it says nothing about either.

| What | Original | Port, before | Port, now |
| --- | --- | --- | --- |
| /deals New Deal opens | 38 / 114 fades | 21 / 97 fades | 18 / 90 fades |
| /deals New Deal: outside | 32 / 134 fades | 115 / 115 at once | 8 / 113 fades |
| /deals New Deal opens again | 34 / 131 fades | 17 / 100 fades | 15 / 95 fades |
| /deals New Deal: X | 41 / 151 fades | 113 / 113 at once | 11 / 119 fades |
| /deals New Deal: Escape | 30 / 138 fades | 112 / 112 at once | 11 / 114 fades |
| /deals a deal opens | 32 / 116 fades | 17 / 110 fades | 15 / 93 fades |
| /deals a deal: outside | 25 / 134 fades | 121 / 121 at once | 6 / 103 fades |
| /deals the same deal opens again | 42 / 123 fades | 15 / 100 fades | 13 / 91 fades |
| /deals a deal: X | 35 / 135 fades | 115 / 115 at once | 13 / 120 fades |
| /deals another deal opens | 35 / 117 fades | 14 / 103 fades | 13 / 89 fades |
| /deals a deal: Escape | 28 / 136 fades | 120 / 120 at once | 14 / 119 fades |
| /deals a deal: Edit | 43 / 187 | 37 / 55 | 27 / 45 |
| /deals deal edit: outside | 34 / 137 fades | 122 / 122 at once | 11 / 117 fades |
| /deals deal edit: Escape | 29 / 144 fades | 112 / 112 at once | 10 / 120 fades |
| /deals Add filter opens | 27 / 89 fades | 13 / 95 fades | 11 / 92 fades |
| /deals Add filter: Escape | 13 / 121 fades | 13 / 113 fades | 11 / 115 fades |
| /deals Add filter: Company | 33 / 33 | 14 / 14 | 15 / 15 |
| /deals Account manager opens | 10 / 90 fades | 10 / 92 fades | 16 / 96 fades |
| /deals Account manager: outside | 16 / 118 fades | 3 / 104 fades | 4 / 117 fades |
| /deals Account manager: a choice, the field | 10 / 10 | 11 / 127 | 5 / 114 |
| /deals Clear value, the board | 522 / 522 | 114 / 114 | 113 / 113 |
| /deals a deal let go over another column, the board | 346 / 346 | none / over 5 s | 343 / 707 |
| /deals New Deal: Save, empty | 11 / 11 | 15 / 15 | 9 / 9 |
| /deals a deal: a note added | none / over 5 s | none / over 5 s | none / over 5 s |
| /deals a deal: Archive | 177 / 284 fades | 124 / 216 fades | 119 / 233 fades |
| / tab Contacts | 30 / 280 | 31 / 131 | 10 / 126 |
| / tab Companies | 28 / 677 | 31 / 131 | 14 / 150 |
| / tab Deals | 29 / 412 | 111 / 225 | 9 / 125 |
| / tab Contacts again | 46 / 146 | 24 / 24 | 9 / 26 |
| / tab Dashboard | 257 / 361 | 29 / 51 | 10 / 40 |
| / Search opens | 12 / 101 fades | 10 / 98 fades | 11 / 102 fades |
| / Search: outside | 4 / 119 fades | 6 / 100 fades | 6 / 113 fades |
| / Search: Escape | 9 / 127 fades | 6 / 140 fades | 18 / 134 fades |
| / Toggle theme opens | 26 / 92 fades | 10 / 96 fades | 10 / 93 fades |
| / Toggle theme: outside | 5 / 123 fades | 9 / 109 fades | 3 / 120 fades |
| / Dark chosen | 11 / 111 fades | 12 / 130 fades | 10 / 111 fades |
| / user menu opens | 25 / 92 fades | 11 / 91 fades | 10 / 93 fades |
| / user menu: Escape | 14 / 132 fades | 13 / 113 fades | 14 / 117 fades |
| / Create task opens | 9 / 98 fades | 11 / 101 fades | 11 / 97 fades |
| / Create task: type opens | 26 / 26 at once | 11 / 11 at once | 9 / 9 at once |
| / Create task: a type chosen | 9 / 29 at once | 10 / 10 at once | 8 / 8 at once |
| / Create task: contact opens | 13 / 96 fades | 15 / 94 fades | 10 / 96 fades |
| / Create task: contact Escape | 10 / 114 fades | 16 / 142 fades | 11 / 126 fades |
| / Create task: outside | 14 / 118 fades | 8 / 132 fades | 4 / 129 fades |
| / Create task: X | 12 / 121 fades | 13 / 123 fades | 14 / 133 fades |
| / Create task: Escape | 7 / 122 fades | 9 / 108 fades | 5 / 111 fades |
| / task actions opens | 28 / 93 fades | 15 / 95 fades | 11 / 93 fades |
| / task actions: Edit | 9 / 93 fades | 11 / 92 fades | 11 / 100 fades |
| / Edit task: outside | 5 / 5 at once | 6 / 121 fades | 5 / 121 fades |
| / a task ticked, its box | 127 / 127 | none / over 5 s | 112 / 252 |
| /contacts Sort menu opens | 24 / 92 fades | 18 / 93 fades | 16 / 91 fades |
| /contacts Sort menu: outside | 4 / 104 fades | 11 / 107 fades | 11 / 108 fades |
| /contacts Sort by first name, the list | 10 / 265 | 16 / 248 | 11 / 246 |
| /contacts filter Warm, its button | 32 / 32 | 10 / 10 | 9 / 9 |
| /contacts filter Warm off, the list | 29 / 29 | 14 / 113 | 11 / 115 |
| /contacts page 3 | 25 / 277 | 8 / 224 | 14 / 232 |
| /contacts rows per page opens | 25 / 110 fades | 10 / 94 fades | 10 / 97 fades |
| /contacts 50 rows, the list | 10 / 289 | 12 / 227 | 12 / 229 |
| /contacts a row ticked | 12 / 12 | 17 / 17 | 17 / 17 |
| /contacts typing in Search, the list | 67 / 817 | 65 / 712 | 64 / 710 |
| /contacts/17/show Add tag opens | 25 / 92 fades | 13 / 96 fades | 11 / 94 fades |
| /contacts/17/show Add tag: Escape | 13 / 115 fades | 11 / 112 fades | 12 / 112 fades |
| /contacts/17/show Add task opens | 10 / 107 fades | 10 / 107 fades | 10 / 107 fades |
| /contacts/17/show Add task: outside | 4 / 133 fades | 4 / 118 fades | 4 / 103 fades |
| /contacts/17/show Merge opens | failed / locator.scrollIntoViewIfNeeded: Timeout 6000ms exceeded. | failed / locator.scrollIntoViewIfNeeded: Timeout 6000ms exceeded. | failed / locator.scrollIntoViewIfNeeded: Timeout 6000ms exceeded. |
| /contacts/17/show Merge: outside | 6 / 6 at once | 4 / 4 at once | 4 / 4 at once |
| /contacts/17/show Merge: Cancel | failed / locator.scrollIntoViewIfNeeded: Timeout 6000ms exceeded. | failed / locator.scrollIntoViewIfNeeded: Timeout 6000ms exceeded. | failed / locator.scrollIntoViewIfNeeded: Timeout 6000ms exceeded. |
| /contacts/17/show status opens | 30 / 30 at once | 10 / 10 at once | 10 / 10 at once |
| /contacts/17/show status: Escape | 8 / 30 at once | 13 / 13 at once | 13 / 13 at once |
| /contacts/17/show status: Hot chosen, the field | 11 / 11 | 15 / 15 | 11 / 11 |
| /contacts/17/show a tag added | 8 / 128 | 10 / 10 | 10 / 10 |
| /contacts/17/show a note added | 242 / 242 | none / over 5 s | none / over 5 s |
| /contacts/17/show Add task: Save, the dialog | 116 / 227 fades | 119 / 228 fades | 113 / 237 fades |
| /contacts/17/show Edit contact | 39 / 261 | 28 / 28 | 27 / 27 |
| /contacts/17/show Cancel edit | none / over 5 s | none / over 5 s | none / over 5 s |
| /contacts/17/show a note: Edit | 8 / 8 | not measured | 9 / 9 |
| /contacts/17/show a note: Save, the note | 129 / 129 | not measured | 111 / 111 |
| /contacts/17/show a note: Delete | 26 / 26 | not measured | 7 / 125 |
| /contacts/17/show contact form: Save | none / over 5 s | not measured | none / over 5 s |
| /companies/52/show company form: Save | 39 / 159 | not measured | 234 / 234 |
| /  a task: Postpone to tomorrow | 12 / 243 | not measured | 11 / 247 |
| /  a task: Delete | 11 / 30 | not measured | 10 / 144 |
| /sales a user opens | 29 / 29 | not measured | 126 / 126 |
| /settings  settings: Save | 139 / 264 | not measured | 126 / 359 |
| /companies a company opens | 27 / 260 | 23 / 143 | 26 / 126 |
| /companies tab contacts | 11 / 227 | 11 / 59 | 10 / 62 |
| /companies tab Activity | 14 / 29 | 14 / 61 | 10 / 59 |
| /companies Back to the list | 35 / 148 | 32 / 32 | 28 / 28 |
| /companies filter 1 employee | 27 / 361 | 15 / 231 | 8 / 232 |
| /settings Edit tag opens | 10 / 120 fades | 10 / 109 fades | 10 / 105 fades |
| /settings Edit tag: outside | 5 / 5 at once | 4 / 118 fades | 5 / 115 fades |
| /settings Add tag opens | none / over 5 s | none / over 5 s | none / over 5 s |
| /settings logo Change opens | 11 / 96 fades | 10 / 99 fades | 13 / 96 fades |
| /settings logo: X | 11 / 112 fades | 9 / 124 fades | 13 / 143 fades |
| /settings currency opens | 16 / 94 fades | 11 / 95 fades | 11 / 95 fades |
| /settings currency: Escape | 9 / 132 fades | 14 / 132 fades | 14 / 130 fades |

Saving a company or a contact: the message comes with the press (11 to 15 ms, the original 27 to 67; before: 234), the write follows, and a
write that fails takes the message back and leaves the form as it was typed (`tools/save-edits.mjs`; `saveEdit` in `lib/undo-edit.ts`).

**Phones** (`feel.mjs --phone`, by finger, the same delay). "Before" is one run on the build of `a833a78e` and stands only where it was worse:

| What | Original | Port, before | Port, now |
| --- | --- | --- | --- |
| / bar: Contacts | 33 / 267 | 233 / 333 | 15 / 331 |
| / bar: Tasks | 32 / 568 | 118 / 118 | 19 / 115 |
| / bar: Home | 43 / 155 |  | 16 / 31 |
| / Create opens | 33 / 100 fades |  | 14 / 99 fades |
| / Create: outside | 16 / 119 fades | did not close | 18 / 117 fades |
| / Create: Contact, its drawer | 38 / 66 at once |  | 53 / 500 fades |
| / new contact: Close | 16 / 419 fades |  | 17 / 422 fades |
| / Create: Note, its drawer | 14 / 484 fades |  | 23 / 469 fades |
| / new note: Close | 15 / 416 fades | 17 / 17 at once | 17 / 432 fades |
| / Create: Task, its drawer | 16 / 484 fades | 133 / 581 fades | 18 / 467 fades |
| / new task: Close | 17 / 431 fades | 18 / 18 at once | 16 / 433 fades |
| / Search opens | 15 / 484 fades |  | 15 / 466 fades |
| / Search: Close | 10 / 415 fades | 12 / 12 at once | 12 / 428 fades |
| /contacts Add filter opens | 16 / 283 fades |  | 15 / 266 fades |
| /contacts Add filter: X | 15 / 221 fades |  | 18 / 233 fades |
| /contacts a contact opens | 41 / 170 |  | 120 / 218 |
| /contacts/17/show tab Tasks | 33 / 149 |  | 15 / 15 |
| /contacts/17/show tab Details | 32 / 52 |  | 16 / 16 |
| /contacts/17/show tab Notes | 32 / 52 |  | 19 / 19 |
| /contacts/17/show Edit, its drawer | 30 / 501 fades | 280 / 737 fades | 44 / 486 fades |
| /contacts/17/show Edit: Close | 14 / 434 fades | 21 / 21 at once | 12 / 433 fades |
| /tasks a task ticked, its box | 134 / 134 |  | 118 / 237 |
| /tasks a task: Edit, its drawer | 21 / 481 fades |  | 18 / 466 fades |
| /tasks a task: Close | 17 / 432 fades |  | 19 / 433 fades |
| /settings bar: Contacts from settings | 39 / 156 | 112 / 218 | 16 / 231 |

What was wrong on phones: a drawer's closing time is counted from a variable Base UI sets (`--drawer-swipe-strength`) and the port did
not, so every drawer vanished instead of sliding out; a tap on the page's header did not close the Create menu; a contact's Edit asked for
three things the page already had; a tab of the bar did not show that it was pressed.

Still later than the original: a contact opened by finger from the list (120 ms against 41; the original has the record already, the port asks the
server, and a finger does not rest on a link first), a user opened in `/sales` (61 against 31), and a note's own line, by about 60 ms.

### From the feel check, whole pages compared (2026-12-22, owner)

| What | Cause | Now, 300 ms added to every request |
| --- | --- | --- |
| Ticking a task ended 1.5 s after the original (2.4 s on a contact's form) | after a handler's save Markless reads every value of the page again ("Load it again after a save", one request each), and `refresh` had the server draw the page beside that. The original reads nothing after a tick | the tick shows with the answer to its save and nothing is read: 317 to 336 ms (it was 1839; the original 322) |
| "Postpone to tomorrow" filled in in two steps, 0.6 s late | the same, and the row went to its new group only with the server's page | the row goes there, with its new date, as the save is answered (since 2026-12-23: at once), one step, 329 to 337 ms (it was 1536; the original 324 to 954); the server's page then says the same |
| On a phone, "1 task" gone after Back | the page came back a round trip late, with the list still standing under its address: the router keeps no page | the browser keeps a page for 30 s, until this browser writes (`keepAWhile` in `middleware/request.ts`, taken from `preview/atomic-crm`), and a page left that it does not have, as one opened by its address, is asked for half a second after leaving it (`keepLeft` in `lib/at-once.ts`): Back shows after 2 to 15 ms (it was 316). After more than 30 s on the other page it waits a round trip again |

Every other save had the first cause too: 2 to 9 reads beside the redraw for a note, a status, a tag, a task, a form, settings. A save now runs
once its handler has returned (`detached` in `lib/refresh.ts`), which Markless does not count as one of the page's, so there is only the redraw. (Until 2026-12-23: see "The plain
pattern after a save".)
`tools/task-saves.mjs` (four places tasks are shown, also pressed twice in a row) and `tools/back.mjs` (and that a page changed since is not
shown as it was) are part of every round. Keeping the page left costs a request for each page opened by its address or changed since: 86 in the walk of
`tools/asks.mjs`, before 77, each after the new page is there.

### What a page put in place took from the visitor (2026-12-22, from the feel check's report and from the rounds)

The original changes its lists under what a visitor is doing. Here the server's page is put over the page shown, and until now that took:

- **Letters typed in a list's search** while its results came: with 300 ms added, "annabel" became "anabel", "anel" or "an" in 18 of 36 tries, on
  contacts, companies and deals. What is typed or half written now stays, and so does the caret (`holdTyped` in `lib/focus.ts`; also a note begun
  while the page is drawn again). `tools/typing.mjs`.
- **A menu, list or dialog opened while the page was on its way**, with a task begun in it. A redraw now waits until it is closed (`putOff`,
  `catchUp` in `lib/refresh.ts`; the deals' dialogs, which are drawn again themselves, are not waited for), and after a page for another address it
  is opened again, with what was typed to search in it (`holdPopups` in `lib/popups.ts`). `tools/open-while.mjs`.
- **The focus on "Edit" and "Cancel"** of `/profile`, which are one button in the original (`passFocus`).

A range of contacts is ticked with Shift, as in the original.

### From the full feel list (2026-12-22, `~/fleet/reports/feel-atomic-crm.md`, 24 findings on build df6dd0b9 of 11:56)

300 ms added to every request. "Before" is the list's figure for the port, "now" is this build's, by `tools/answers.mjs`, `presses.mjs`, `typing.mjs`,
`back-soon.mjs`, `reopen.mjs`, `feel.mjs`. The deals' part (3 to 5, 14, 15, 18) came with the preview's commits (`lib/deal-ahead.ts`, `lib/list-ahead.ts`,
`lib/page-ahead.ts`, `lib/place-kept.ts`), merged here.

| # | Finding | Original | Before | Now |
| --- | --- | --- | --- | --- |
| 1 | a contact's status chosen: a spinner | 10 | 2,450 | the field at once; one save and one redraw (`detached`) |
| 2 | a task ticked; ticked twice | 320 | 1,870 to 2,770 | 317 to 336; a second tick is not lost (`tools/task-saves.mjs`) |
| 6 | "Edit" on a phone's contact late, in pieces; its background without a fade | 60 to 115 | 655 to 695 | at once, whole; the background fades (`DRAWER_OVERLAY`); a second tap or Escape closes it |
| 8 | "Load more activity" | 6, whole at 640 | 930 | a spinner at 29, whole at 651: people, deals and companies are read together |
| 9 | "Postpone to tomorrow" | 320 | 1,245 | 329 to 337, one step |
| 10, 12 | a company or a user saved | 46, 340 | 630, 940 | the message with the press, the save behind it (`saveEdit`) |
| 11 | settings saved | 500 | 970, 3 steps | 372: name, message and button in one step; the deals are read before Save is pressed |
| 13 | letters typed while results load | - | one lost | none; also no longer written before the ones that are there |
| 16, 17 | a link pressed for the first time; Back at once | 10 to 60 | 330 to 350 | desktop 14 to 28 for contacts and companies in view, phone 32 to 35 for the bar and the links in view, by address the first one too |
| 19 | a company field | 48 | 321, "No matching item found." first | 27, with its companies (`lib/first-rows.ts`) |
| 20 | "Change" picture; and saving it | 120 | 335; the picture went for 0.3 s | 31; no picture goes away |
| 21 | a range ticked with Shift | 4 boxes | 2 | 4 |
| 22 | signing in, or asking for a password, with an empty field | says so | nothing | says so, each time, and on the page gone to |
| 23 | a menu pressed five times | open | closed | open. **Opened again while it faded it was not placed at its button nor given the focus**: it was looked for by an id two had |
| 24 | a phone's Search tapped twice | closed | open | closed: pressed beside a drawer that is on its way up, it goes back down |
| - | a list closed by a press beside it, on nothing | focus on its button | lost | on its button |
| - | an empty note sent again | still | jumped 8 px | still |
| - | `/contacts/319/notes/189` at desktop size, and any longer address of a record | the record | "Not Found" | the record (`pageOf` in `middleware/request.ts`) |

Found on the way, by the preview's own `tools/reopen.mjs` with 15 s of patience instead of 5: 7 of 48 tries stuck, and not from a slow machine.
A card pressed right after its deal was closed was lost with the page that was going (21 of 48 when done on purpose); it now waits for the board's
page (`holdPresses` in `lib/deal-dialogs.ts`). And "Save", pressed as the edit form's page came in place, pressed the field beside it, as it was found
again by its number among the buttons and the page had added some; it is now found by what it says (`lib/drawn.ts`). 0 of 96 since.

The preview's `lib/page-ahead.ts` and `lib/list-ahead.ts` showed nothing ahead on Node, whose server packs the inner answer they cut; mended in
`middleware/request.ts` (`readable`). A deal's notes are drawn by the server, as a contact's.

Not mended: after Back or Forward to a page shown before, the page is there in 8 to 20 ms, but Markless loads each of its values again, and the header's
sign turns for 0.95 to 1.85 s (the original's: 0.3 to 1.5 s). Nothing on the page moves by it.

Not mended: the header is still built again by some page changes (2 of 11 at desktop size, from the companies to a company and from the profile to
the contacts; on a phone the page's own header by all, the bar by some). The router keeps what two pages share; why not here is not known. Nothing
blinks by it.

What the pages ahead cost: one phone page asks for up to 12 pages behind it, one after another at low priority, each at most once in 28 s; none with the
browser's data saver.

### Found in the results of check 28 (2026-12-22, `/profile`, build c2489cfd)

- **Eleven selects opened up to 402 px left of their trigger**, on `/profile`, a contact, a company and a deal, since `c2489cfd` of 17:50: their
  options had been rebuilt as the original's, and the list was laid over its trigger by the tick beside the words, not by the words. `popup-places.mjs`
  passed it, as the list still touched its trigger; it now compares the words. All 47 popups stand where they should.
- **A company's account managers** came by last name; the original's field asks for no order and gets the newest first (`activeSales('newest')`).
- New tool `list-options.mjs`: every select and picker of ten pages and the phone's three drawers, their options, order and place, both sides: 28 of
  28 the same.
- After signing out the port asked for the pages behind the sign-in again. It no longer does.

### The keyboard in menus, selects and pickers (2026-12-23, from check 28's `/companies/52/show`)

Each key compared, in eight popups, with the original (`tools/popup-keys.mjs`, 24 series). What was other:

- **Tab in an open menu** left it open; in the header's two menus the focus then stood on a hidden element, and Escape did nothing any more. Now, as in
  the original, Tab closes the popup and goes to what follows its trigger, Shift and Tab to the trigger; a picker with a search field stays open then, and
  Escape closes it alone, not the dialog it stands in.
- In a select the arrows went round; they now end at the first and the last option. In a menu they go round, as before.
- Letters that find no item were kept, so that the next letter found nothing either.
- **Tab went out of every open dialog** into the page behind it. It now goes round in the dialog, both ways (`tools/dialog-keys.mjs`: 13 dialogs and
  drawers, 30 presses each). No check had said so.

### The plain pattern after a save (2026-12-23, `~/fleet/reports/after-save.md`)

What makes a page fast after a save is written the ordinary way now, on `integration/ready-3` of Markless (see "Building on ready-3" below).

- **Reads.** Each page asks one function of `server/pages.ts`, called in its `computed(async () => ...)`. Markless loads a page's values again by itself after
  a save, in one request. `lib/refresh.ts` (with `detached`), `lib/page-memory.ts`, `lib/task-rows.ts` and `components/tasks-by-due-date.tsrx` are gone.
- **What was changed and is not loaded yet** is state laid over the loaded value, and is taken away when the save ends: ticks and postponed or deleted
  tasks (`components/task-list.tsrx`), a contact's tags, cards moved and deals edited (`lib/board-moves.ts`), filters shown or hidden on the board.
- **Lists in forms** (a contact's e-mails and phones, a company's links, the profile's addresses, the settings' lists) were ten rows in the page with the
  rest hidden. They are state, with a component each: `typed-list.tsrx`, `text-list.tsrx`, `settings/list-editor.tsrx`. There is no limit of ten any more,
  as in the original. What is typed stays in its field: with a row's text in state, each key replaced the row's element.
- **A deal's dialog** closes by `open = false` and then goes to the board.
- **A card moved** is one request, `POST /api/functions/v1/move_deal`, which does what `updateDealStage` does in the original's browser: two reads and an
  update a deal. Markless counts a save for its handler only when it is sent before the first `await`, so the reads in between made the card jump back for a
  second. It also is one transaction now: two moves in a row cannot mix.
- **A new picture** is uploaded straight from the handler, for the same reason: "upload, then save" had the page loaded again between the two, and it stayed
  one picture behind.

Kept, as nothing ordinary does it: `lib/again.ts` for the header's Refresh, a phone's pull, and a window that becomes a phone's, and `goTo` in
`lib/list-params.ts`. Both keep what is typed, open and focused while the page comes. `readAgain` goes to the page shown, which Markless reads again since
#1850; before, it had to ask for the address with an empty parameter at its end and put it back (M23).

| 300 ms added | before | now |
|---|---|---|
| a task ticked: shown | 316 | 11 to 29 |
| the same: the page's last change | 316 | one step; loaded again quietly at about 630 |
| a card put down elsewhere | at once | at once, and it stays |

Found by the rounds on the way, and mended:

- **Cards jumped** when a move was laid over a board that had it already, or half of it: a move said "in the place of deal X". It now says which card it ends
  up before, which is the same however often it is applied.
- **A list opened beside a filter just added closed** as the page came: the field shown at once and the page's were two elements. One field now.
- **What was opened during a Refresh did not come back.** `lib/again.ts` holds it now as a page for another address does.
- **Back right after a deal was pressed** left its dialog standing. **A deal pressed again just after closing it** was lost in 3 of some 30 tries, where the
  page said it was awake before the dialogs' code listened: 48 of 48 now.
- **Undo of a deleted deal** did not bring it back to the board: the board had been loaded without it. After an Undo the page is read again.
- Of two e-mail addresses typed right after pressing "Add" twice, the first was not saved: once in about 200 tries on a busy machine, and again in round 26.
  Explained and mended for iteration 42: a new row was given the focus a frame after it was drawn, when the row above could already have it and be typed in,
  so that the first address went into the second row and was written over there. The original gives the focus as it draws the row; `focusRow` (`lib/rows.ts`)
  does so now, on a contact's lists and in the settings. `tools/rows.mjs` has a case for it with the frames made late, which fails on the build before.

**Since 2026-12-26 the port builds on the published Markless 0.28.0** (`npm install` in the app is enough; every fix it waited for is in that release), and its files
end in `.tsui` instead of `.tsrx`, as Markless reads only those since 0.27.0. Older parts of this log name them by their old ending. An install over a folder of an
older version stops at `refusing to replace unowned package slot(s): oxlint, oxfmt`: remove `node_modules` and install again. What follows is how it was before.

**Building on ready-3.** `package.json` still names the released 0.25.0, with which this branch does not build. Until a release has it: build Markless at
`integration/ready-3`, `pnpm pack` its packages, and unpack them over `node_modules/@markless/*`. It needs #1843, #1844, #1848 and #1849, which ready-3 has
since 833e7f149. That same merge made the second of two quick presses late on a busy server: 30 ms before, 1,080 to 1,590 after (commit 7155b375a, reported).
It is mended in 992655eec: 30 ms again. The branch was merged on 36a33661a with #1849 on top (iteration 38) and is on 992655eec since (iteration 39). Nothing
was patched in this repository, and no package is committed.

### Beside the original with 300, 100 and 0 ms added to every request (2026-12-23, build 21d70140 on Markless 992655eec)

First reaction / done, in ms, the middle of three runs (`tools/feel.mjs --delay=300`, 100 and 0, without and with `--phone`: 96 things pressed on a desktop, 26 on
a phone), with the browser's cache on. "Done" is the last change seen: for a tick or a tag, whose mark is there at once, the page drawn again after the save.

| What | Original, 300 ms | Port, 300 ms | Original, 100 ms | Port, 100 ms | Original, 0 ms | Port, 0 ms |
|---|---|---|---|---|---|---|
| /deals New Deal opens | 32 / 201 fades | 18 / 142 fades | 39 / 202 fades | 20 / 188 fades | 34 / 192 fades | 20 / 213 fades |
| /deals a deal opens | 34 / 203 fades | 18 / 188 fades | 32 / 211 fades | 17 / 282 fades | 34 / 203 fades | 18 / 233 fades |
| /deals a deal: X | 24 / 131 fades | 13 / 123 fades | 32 / 161 fades | 15 / 126 fades | 26 / 148 fades | 18 / 130 fades |
| /deals a deal: Edit | 37 / 180 | 92 / 115 | 43 / 181 | 23 / 42 | 48 / 185 | 34 / 52 |
| /deals a deal let go over another column, the board | 351 / 351 | 353 / 353 | 351 / 351 | 348 / 348 | 353 / 353 | 348 / 348 |
| / tab Contacts | 29 / 664 | 10 / 543 | 25 / 276 | 10 / 243 | 28 / 79 | 9 / 40 |
| / tab Companies | 28 / 1866 | 9 / 530 | 27 / 696 | 10 / 131 | 39 / 81 | 10 / 41 |
| / tab Deals | 33 / 1000 | 7 / 328 | 28 / 410 | 12 / 31 | 29 / 102 | 10 / 28 |
| / tab Dashboard | 258 / 571 | 9 / 30 | 252 / 361 | 10 / 31 | 248 / 381 | 10 / 27 |
| / a task ticked, its box | 328 / 328 | 11 / 630 | 128 / 128 | 10 / 230 | 28 / 28 | 9 / 46 |
| / a task: Postpone to tomorrow | 9 / 641 | 10 / 625 | 10 / 243 | 12 / 228 | 8 / 38 | 13 / 44 |
| /contacts Sort by first name, the list | 10 / 662 | 13 / 625 | 12 / 280 | 12 / 222 | 12 / 62 | 11 / 47 |
| /contacts page 3 | 28 / 660 | 10 / 629 | 31 / 272 | 8 / 227 | 28 / 60 | 10 / 26 |
| /contacts typing in Search, the list | 65 / 65 | 61 / 910 | 62 / 815 | 64 / 710 | 64 / 612 | 65 / 632 |
| /contacts/17/show a tag added | 10 / 328 | 12 / 628 | 5 / 127 | 10 / 225 | 10 / 28 | 10 / 25 |
| /contacts/17/show a note added | 627 / 627 | 623 / 623 | 228 / 228 | 229 / 229 | 29 / 29 | 29 / 29 |
| /contacts/17/show Edit contact | 39 / 651 | 27 / 27 | 39 / 263 | 28 / 28 | 35 / 58 | 31 / 31 |
| /contacts/17 contact form: Save | 51 / 371 | 10 / 632 | 48 / 168 | 10 / 122 | 49 / 68 | 10 / 29 |
| /companies/52/show company form: Save | 38 / 358 | 10 / 317 | 36 / 159 | 10 / 116 | 38 / 56 | 10 / 26 |
| /companies a company opens | 25 / 645 | 10 / 311 | 27 / 261 | 14 / 113 | 26 / 59 | 31 / 33 |
| /companies Back to the list | 34 / 346 | 26 / 26 | 35 / 144 | 26 / 26 | 44 / 55 | 25 / 25 |
| /sales a user opens | 29 / 29 | 26 / 26 | 31 / 31 | 27 / 27 | 29 / 29 | 21 / 21 |
| /settings settings: Save | 121 / 445 | 10 / 311 | 115 / 239 | 12 / 111 | 117 / 144 | 10 / 29 |
| phone: / bar: Contacts | 33 / 653 | 21 / 333 | 30 / 252 | 16 / 135 | 30 / 48 | 14 / 30 |
| phone: / bar: Tasks | 31 / 934 | 15 / 33 | 33 / 538 | 20 / 37 | 185 / 334 | 15 / 33 |
| phone: / Create: Contact, its drawer | 31 / 67 at once | 24 / 466 fades | 32 / 66 at once | 23 / 467 fades | 32 / 66 at once | 24 / 469 fades |
| phone: / Search opens | 12 / 480 fades | 15 / 466 fades | 11 / 483 fades | 15 / 465 fades | 21 / 485 fades | 13 / 466 fades |
| phone: /contacts a contact opens | 35 / 352 | 320 / 618 | 36 / 151 | 34 / 133 | 38 / 53 | 35 / 35 |
| phone: /contacts/17/show tab Tasks | 33 / 335 | 16 / 16 | 33 / 148 | 14 / 14 | 29 / 51 | 15 / 15 |
| phone: /contacts/17/show Edit, its drawer | 22 / 485 fades | 21 / 466 fades | 22 / 482 fades | 21 / 467 fades | 23 / 483 fades | 21 / 466 fades |
| phone: /tasks a task ticked, its box | 336 / 336 | 14 / 618 | 135 / 135 | 16 / 233 | 34 / 34 | 10 / 33 |

Later to react than the original by more than two frames, of all 122: two rows, both at 300 ms, both repeated with seven runs.

- **A deal: Edit** (92 against 37 ms, 94 against 35 the second time; done sooner, 117 against 175): the form was asked for 250 ms after the deal stood, so a press
  soon after waited for the end of that. It is asked for after 100 ms now: 34 / 51.
- **Phone: a contact opens** (320): by chance, 35 / 333 against 40 / 354 in seven runs. The tool now names every row whose runs lie more than 60 ms apart
  ("uneven"), which a middle of three hides.

Before these numbers (the rewrite's first run, at 300 ms only):

- **A user opens** (576 ms) and **a contact opens on the phone** (921) were this tool's fault, not the port's: it answered pictures and saves through
  Playwright's `route`, which switches the browser's cache off, so what the page had fetched ahead was fetched again at the press. It asks the browser itself now
  (`answerHere`). Pressed at once as the page lands with 300 ms added, a user took 1,007 ms on 36a33661a and 623 on ecff67db9.
- **Edit** on a contact, a company and a deal (229 to 351) and **Back to the list** (330) took a round trip, where the original has the record already. The form is
  asked for as soon as its page rests (`askedAhead` in `lib/at-once.ts`), the page left stays with the browser for 30 s.
- **A note added** took 929 ms on the port where the original's shows after 625: the note, then its contact, then the page read again. It is one request now,
  `POST /api/functions/v1/add_note`, in one transaction.

What this list does not show rightly: "Create: Contact, its drawer" is "at once" for the original only because its drawer stands still below the page for some
frames first; frame by frame both slide the same, in about 450 ms (the tool waits for it now). A note added in a deal's dialog never shows in the original here,
because nothing is really saved. "contact form: Cancel" and "Add tag" in the settings measured nothing on either side; the tool is mended.

With nothing added (0 ms), a deal's dialog was cut off as it closed instead of fading: the board's page was there after 30 ms and took it away. It fades now,
in 117 to 144 ms.

The phone's search and filter sheets had lost their slide in the rewrite; they have it again (466 and 265 ms, as the original's).

### Found by the check of `/companies/52/show` (2026-12-23, build 014dec38's predecessor, admin and member)

The check stopped at its limit of 2,400 s with 11 of 12 steps done, on a busy machine, so its counts are not final.

- **"Load more activity"** read the log and then, in a second round trip, the records its lines name. It asks `GET /api/activity` now, once: 317 ms with 300 ms
  added (about 600 before).
- **About 20 of the administrator's failures are the checker's**: it names the user menu's button "J", from initials that are hidden beside the picture. The
  browser gives it no name on either side. Fix on branch `check/names-without-hidden-text`.
- **The phone's layout stayed at 1024 to 1280 px** (member; the sizes after 767 and 768): a window that crosses 768 px and comes back within some 30 ms. The
  second reading was given the first one's page, or asked with the phone's cookie, or nobody listened while the other layout was put in. `followViewport` in
  `lib/layout-root.ts` reads once at a time and until the page is the window's, also as a layout starts: right in 120 of 120 tries, both ways, from 0 to 600 ms apart.
- **A press on the magnifier** before a search field took the focus away from the field; in the original it goes to the field (`InputGroupAddon`). All eight
  searches in popups have it now, from one component, `components/field-mark.tsrx`.
- **The second of two quick presses beside a dialog**, or on its X, went through the fading dialog to the page: on the board it opened the deal under it. A dialog
  keeps the pointer until it is gone, as in the original (`letThrough` in `lib/popups.ts`; `presses.mjs`, 4 cases).
- **New Deal closed** left the focus nowhere; it goes back to the link, as in the original. A dialog that comes with its own page did not know what opened it.
- **First paint on a slow line, signed out**: 2.33 s on 3G where the original's first frame, its loading sign, is there after 0.76. Seventeen script files and the
  font shared the line with the style sheet. Markless puts its preloads after the style sheets that stand before the document's first script, and ours stood after
  three of them; the styles come first now (`document.tsrx`). Before and after, through the redirect to `/login`: 3G 2,116 and 1,140 ms, slow 4G 1,300 and
  916, 2G 6,160 and 3,076. The rest of the difference is **open**: the original paints an empty page with a sign, the port the form itself.
- **The page's picture**, 6,637 pixels apart in that check: 24 now, at the edges of two letters. A full-page picture makes the window taller, on which the original
  draws its data again, and the picture may be taken before that is done (its chart's bars half grown, its lines without the deals' names). `tools/pixels.mjs`
  makes the window as tall as the page first. So compared, build d142e81b: 18 pages 1280 wide as the administrator, 8 as the member, some at 820 and 1024, and 9 at a
  phone's width are 0 to 89 pixels apart, always the edges of a few letters.

**The next check, 14:20 to 16:09, build ca8dec95, SQLite. It came to its end this time: signed out 9 failures, administrator 95, member 73.** Mended since, for iteration 41:

| What | The original | The port before |
| --- | --- | --- |
| A press on the company's tab one is on | nothing | the page was asked for again; what "Load more activity" had brought was gone |
| The theme's menu as Dark or Light is chosen | fades out changing its colours | had the new colours at once (this LOG said "the same" before: it was not looked at frame by frame) |
| A press on a link that something else stops (`preventDefault` before the router) | nothing | the page kept for it was shown and stayed, over the wrong address (`lib/page-ahead.ts`) |
| A dialog's opening | drawn once | styled where it was put in, moved, and styled again: a second start of its animation, not seen, but paid for |
| The first press before the page has been idle once | loads no code | loaded the code of the forms asked for ahead, which now waits for the idle time |
| Code of the pages one may go to next | | `fetch()`ed, so it stood among a page's requests; preloaded with `<link rel="modulepreload">` now |

`tools/quiet.mjs` (in the round) compares the first four with the original; all four were apart on the build before.

The checker's own, each on its branch with a test: a full-page picture makes Chromium's window 1x1 for a moment, on which the original puts its phone layout in
and back, and it was photographed without its deals' names (6,705 and 20,572 pixels "of the port"); a press's changes still named the user's button by its hidden
initials (24 failures of the administrator); the last look at the pictures counted the `<img>` kept empty for a person without one (11); an animation no
frame ever showed was counted (28). Problems 14 to 17 below.

What stays, measured:

- **Signed out, the first frame on a slow line**: the original's is its loading sign (0.77 s on 3G in Chromium, 0.81 in Firefox), the port's is the form itself
  (1.45 and 3.14 s; WebKit 0.48 against 0.50). To the form, 3G: port 1.8 s in Chromium and 3.4 in Firefox, the original 31 to 33 s. Its test server sends its script
  uncompressed (2.57 MB; 0.75 MB with gzip), so on a host that compresses it would be some 8 s by its size alone. Firefox shares the line between the style sheet, the font
  and the 169 kB of code preloaded; Chromium lets the style sheet go first.
- **Refresh pressed before the page has been idle once** loads the router (38 kB).
- **The dashboard from a phone's bar with the processor slowed four times, straight after loading**: the page changes after 60 ms in the
  original and 225 in the port. The original has none of its data then: it asks for its lines at about 150 ms and for their names and companies until about 340,
  each answer 40 ms away (the check's samples). The port changes to the whole page.
- **Refresh turns its sign** for as long as the page takes to come; in the check the original's requests are answered from a copy in no time, so its sign never turns.
- **"Load more activity"** asks the port's own server; the original asks its database's host, which the check does not list, so it says "(none)" for it.

**The check after that, 18:42 to 20:37, build f2f3dedd, SQLite: signed out 9, administrator 54, member 49.** No picture differs any more. What the mends above were for is gone.

| Failures (administrator, member) | What it is |
| --- | --- |
| 13, 13 browser storage; 8, 7 requests; 4, 4 "Load more activity"; 3, 3 `/config.js` and Safari's Search; 1, 1 Logout; 2, 2 Refresh's sign | stays, "Accepted differences" |
| 12, 12 the outline of a menu | the checker's: the outline has no style and draws nothing (problem 20) |
| 4, 4 the ring of a dialog's Close, pressed by a key | the port gives the focus back as the dialog begins to fade, the original after it (some 100 ms); stays, "Accepted differences" |
| 3, 0 the user's menu named "J" | the checker's (problem 18) |
| 1, 1 a blank region while a page is put in place | the checker's (problem 19). Read frame by frame: from the dashboard to the company one of the two pages is always on show, also with the processor slowed four times |
| 3, 2 first presses: Refresh, the phone's Dashboard, the Activity tab | see below |

**The times of this check are not used.** The machine was overloaded for part of it (load average up to 47; the check itself was paused eight times). Refresh's code before
the first idle time does not depend on time and stands. The Activity tab had a cause of
its own: the key beside Search was written "⌘K" by the server and put right in the first idle time, which the checker's press comes before, and that was the change it saw.
On a Mac nothing shows; on Windows and Linux the text jumped from "⌘K" to "Ctrl K" after loading. The server writes the right one now, by the browser that asks
(`server/agent.ts`), and a press on Activity changes nothing on either side (`tools/quiet.mjs`, two new cases, Windows apart on the build before).

### Found by the check of `/profile` (2026-12-23, 21:08 to 24:02, SQLite, build 2f5dbf72 with the key beside Search)

Signed out 3 failures (all in "Accepted differences"), administrator 137, member 126. The member's part stopped at its limit of 4,800 s, with 11 of 12 steps
done, so its count is not final. No picture differs. Counted by a script, by cause:

| Administrator, member | What | |
| --- | --- | --- |
| 39, 39 | the page in French, or the choice of it kept in the browser | translations are out of scope. The port offered "Français" and stayed English; the choice is taken out ("Left out on purpose") |
| 14, 14 | the select of languages otherwise: the original keeps its closed list in the page, hidden; parts named by their number | gone with the select. The names are the checker's (problem 21). Its button, given the focus while the list lies over it, closes the list in the original: every select does now |
| 28, 28 | Save, and `data-disabled` on it | `data-disabled` waits for Markless (M37). **Mended**: Save stayed on after a change was taken back (a letter deleted again, a row added and removed, the list cleared). It compares with what is stored now |
| 8, 9 | the colours of Edit, Cancel and Save jumped | mended: Edit and Cancel are one button, as in the original, and Save goes on and off |
| 7, 7 | "Remove" and "Clear the list" faded after what they belonged to was gone | mended: they go with it, at once |
| 2, 2 | the copy buttons held both signs, one hidden | mended: one sign at a time (`components/copy-button.tsrx`) |
| 1, 0 | the picture held three versions, two hidden | mended: one (`components/image-editor.tsrx`; the `@if`s of M26 build and work now) |
| 9, 9 | "Change password": the original says it failed | the check's: it holds the request back and answers with nothing, which the original takes for a failure |
| 7, 2 | the picture's dialog | one is the check's: its hidden file input (problem 22). Otherwise the port stores the picture first (`POST /api/files`). Mended: it asked who the user is before it saved, which the page knows |
| 2, 0 | a strip of 16 px at the window's edge, on the original only | not repeated by hand: the page scrolls alike on both sides (`/profile` with scrollbars shown). To be looked for in the next check |
| 1, 1 and 1, 1 | Cancel; an empty row | the original brings back what was typed before Cancel, and sends an empty address along; proposed in "Accepted differences" |
| 6, 0 | times | measured on a busy machine (load about 20); not used |
| the rest | browser storage, requests, `/config.js`, Logout, Refresh's sign, a ring after Escape | "Accepted differences" |

`tools/my-profile.mjs` compares twelve of these on both sides; eight were apart on the build before.

Page changes, the build before (f2f3dedd) and this one in turn, nine runs each, 2026-12-24 between 01:57 and 02:05, load average 5 to 15: after a pause 44 to 49 ms before, 42 to 50 ms
now (the middle one 46 and 45); at once 44 to 48 and 43 to 50 ms (47 and 47).

"Edit" pressed 2.5 s after loading, both sides in turn, eight times, load about 10: 33 ms on the original, 32 ms on the port. The check had 32 and 56 ms. It presses before the page's first
idle time, which was not measured here, and ran on a machine with a load of about 20.

**The check after that, 2026-12-24, 04:36 to 06:44, SQLite, build 404b3d46: signed out 3, administrator 60 (was 137), member 50 (was 126, unfinished; it came to its end this time).** No
picture differs. What the mends above were for is gone.

| Administrator, member | What it is |
| --- | --- |
| 22, 22 | `data-disabled` on Save: waits for Markless (M37, draft #1854). Every one of them names it |
| 10, 8 | "Change password": the check answers the request with nothing, which the original takes for a failure |
| 8, 8 | browser storage, requests, `/config.js`, Logout: "Accepted differences" |
| 7, 2 | the picture's dialog: its hidden file input (problem 22); the port stores the picture first; as it fades after "Update Image" the original shows the cropped picture anew, at 102 px instead of 128, for the 130 ms it is still seen |
| 6, 4 | times, see below |
| 2, 2 and 2, 2 | Refresh's sign; a dialog's ring after Escape: "Accepted differences" |
| 1, 1 and 1, 1 | Cancel; an empty row: "Accepted differences" |
| 1, 0 | a strip of 16 px at the window's edge after a copy button, on the original only, as in the check before at another height: its scrollbar. Not seen by hand |

**Its times come before the page's first idle time**, which the checker holds back until its press. A person's press does not. Pressed at set moments after the control first shows, the idle
work left alone, 40 ms added to every answer, both sides in turn, seven runs each, 06:46 to 06:54, load average 12 to 15; ms from the press, the middle of the runs:

| | Pressed after | Original | Port |
| --- | --- | --- | --- |
| Edit on `/profile`, desktop, to the form | 0, 50, 150, 400, 1,500 ms | 13, 12, 9, 11, 7 | 28, 18, 20, 20, 19 |
| Dashboard in the phone's bar, processor slowed four times, to the page's text | 0, 300, 1,000, 2,500 ms | 136, 156, 153, 156 | 87, 67, 57, 57 |
| Contacts in the same bar | 0, 1,000, 2,500 ms | 206, 277, 231 | 119, 104, 79 |

The page's first idle moment came 2 ms after Edit was to be seen on the desktop, and 7 to 185 ms after the bar on the slowed phone. Edit takes about a frame longer than the original's, at most 15 ms, after a page that shows
65 ms sooner (64 against 129 ms). On the phone the port is sooner at every moment tried: the check's 253 against 75 ms for Dashboard is not what a person meets, or
the checker counts a change of the original's that is not in the page's text. (`/profile` is "Not Found" on a phone, on both sides.)

### Found by the check of `/contacts` (2026-12-24, 07:01 to 11:19, SQLite, build 404b3d46)

Signed out 3 failures (all in "Accepted differences"), administrator 270, member 242. The member's part stopped at its limit of 7,200 s with 11 of 12 steps done, so its count is not final. By cause:

| Administrator, member | What | |
| --- | --- | --- |
| 93, 71 | the pager is put in anew at every filter, sort and page | **mended.** The port shows a list's rows and pager as soon as they are there, ahead of the page (`lib/list-ahead.ts`), and put in a new pager each time. It changes what differs now, as the original: the select and the numbers that stay are the same elements |
| 43, 43 | rows that tie in the sorted column (two contacts named Abbott) | "Accepted differences": by id in the port, in no set order in the original |
| 26, 26 and 13, 13 | "Rows per page" and "Sort by": where their lists are read, and how they open | two causes. **Mended:** a list or menu open at the end of the page was not read right after its button (`aria-owns`), nor named by it (`aria-controls`); the header's two menus had the first already. Now every one has both (`nameFor` in `lib/popups.ts`). The check's: the original keeps a select's list in the page, hidden, after its first use, and what changes in it as it is shown or hidden was held against the port, which draws it anew (problem 23) |
| 19, 19 | "Tag": the original's dialog asks for the tags as it opens, its button "Create new tag" off until they are there | the port has them with the page. Proposed in "Accepted differences" |
| 14, 8 | sizes of the pictures in the list | **mended:** the picture of an empty list was in the page, hidden, so every picture after it was compared with its neighbour. It is an `@if` now, as in the original, here and on `/companies` |
| 16, 15 and 14, 15 | browser storage, requests, `/config.js`, Logout; Refresh's sign | "Accepted differences" |
| 9, 9 and 4, 4 | Export and "Select all" read from the port's own server, which the check lists, and the original from its database's host, which it does not; the ticked contacts' file is shorter by the original's `fts` column | the files are equal otherwise (`tools/exports.mjs`) |
| 4, 1 | a strip of 16 px at the window's edge, on the original only | its scrollbar, as on `/profile` |
| 4, 5 and 2, 0 | the colours of two contacts' tags fade when a filter changes the list, other ones on each side | looked at after the second check, below: stays, the port's order is right from the start |
| 3, 3 | "Search" in Safari (2); "Rows per page" gone after a choice (1) | the first is accepted; the second went with the pager |
| 1, 1 | JavaScript run at load: 1.17 MB against 0.80 MB | open, as on every page: it is the pages' generated code, one part of 426 kB for this page. That part is 54 kB compressed: more than half of it is text in quotes, and 166 kB of that is said more than once (descriptions of where each piece goes). It also holds the source text of handlers in rows (`handlerSource`), which nothing in the build reads, but that is 5 kB here and 19 kB in all pages together |
| 1, 1 | "Delete" of ticked contacts | the port draws the list without them; the original takes them out in the browser. Both write only when the message has gone |
| 0, 1 | a phone's page 2,271 px tall on the original, 4,264 on the port | the original was photographed before its second 25 contacts were there; both are 4,264 px |

Found while looking into these, and in no finding:

- **Next pressed twice in quick succession went one page on**, not two: on `/companies` 30 ms apart, and on `/contacts` too with 60 ms added to every answer. A press on a list started from the address shown, which changes only as the next page comes. It starts from the list last asked for now
  (`searchNow` in `lib/list-params.ts`), on every list, as in the original. A status and a tag chosen up to 200 ms apart had lost the status in the same way.
- **The bar of ticked contacts came after the pager** for the Tab key and a screen reader; it comes before it, as in the original.
- **A list with nothing chosen** had its long address after "Contacts" was pressed (`?filter={}&order=DESC&page=1...`); it has the plain one, from a link and typed.

`tools/list-presses.mjs` (new) compares 25 of these on both sides, with 60 ms added to every answer and 150 ms more to the port's pages: none apart on this build, 17 on the build before (16:16 to 16:22). Five more since: the sign and the marks frame by frame on both lists, and the focus on a page number pressed; 30, none apart.

**What the round found in these mends** (2026-12-24, 16:51 to 18:17, both databases, build 2c80d65e): everything as in iteration 42 but two reds, the same on both databases. With no handler reading `url` any more, Markless changes a list's page
in place when only its query changes: it asks the server for the page's values (`/_markless/values/...`), and the elements stay, as in the original. Two things met that:

- **A filter kept its mark** after it was taken off (`forms.mjs`: 0, 1, 2, 2 marks for 0, 1, 2, 0). A pressed filter gets its mark at once (`lib/at-once.ts`), and that one had gone only because the whole page was put in anew. It gives way now in the moment the list's own is drawn (`markSoon`), with no frame between without a mark.
- **The header's sign stopped after about 20 ms**, seen while looking into the mark and in no tool: in place, `navigate()` settles with the new address, before the list is there. The rows' own request turns the sign now (`lib/list-ahead.ts`), and it stops as they come, as in the original.
- **`/sales` threw** at a search (`typing.mjs`). A defect of Markless, M51 below; `/sales` is as it was until its fix is in.

**The second check** (2026-12-24, 21:26 to 01:49, SQLite, build f0455ddb, both roles to their end): signed out 3, administrator 351, member 293. More than before, by four causes that came with the lists changing in place, and by the timings, which
the first check never reached. (Beside its administrator part, 21:43 to 22:02, a commit hook ran; no timing falls in it.)

| Administrator, member | What | |
| --- | --- | --- |
| 99, 89 only this, and beside others | a press on a filter or a page asks for `/_markless/values/...` | the checker's (problem 24): that is Markless's own way to the page, as a fragment is |
| 92, 53 | pictures on the phone | two causes. **Mended:** the picture of an empty list was still in the phone's list, hidden, so every one after it was compared with its neighbour. The checker's (problem 25): it scrolled a growing list by the clock and met 114 on one side, 60 on the other. Scrolled by hand, both sides grow the same, 25 to 350 |
| 43, 43 and 19, 19 and 38, 37 | ties by id; "Tag"; what the first check had already | as above |
| 23, 12 | rows painted 57 px high, then 58 | **a defect of Markless, M52**, and to be seen: at a filter the new rows stood for a frame with 4 of their 40 tags. Gone in a trial build with the fix (read frame by frame: rows and tags together, three presses of three). The port shows it until it is built on packages with the fix |
| 20, 20 | the colours of tags fade in the original, not in the port | the original draws a new row's tags in the order its cache has them ("musician, holiday-card") and sorts them as the answer comes, 40 to 80 ms later, so the colours change places. The port has the right order from the start. Proposed in "Accepted differences" |
| 3, 7 | "a large part of the page moves" | not the port's: read by the browser's own count, the same rows move by the same amount on both sides (0.208 and 0.276); the check had the original's as none |
| 3, 1 | links of the pager get `data-markless-router-prefetch` | part of the values' answer; look again in the next check |
| 11, 12 | first presses. On a slowed phone filters in 240 to 500 ms, "no visible result" on the original; "Sort by" on the desktop 111 against 63 ms | the phone's are the checker's (problem 26): it showed the port's desktop page on the phone, where there are no such buttons. A phone gets the phone's page at every speed (three of three at 1x and 4x). The desktop's one counts the page's wake-up, see `/profile` above |

With the phone's empty list mended (2026-12-25, SQLite): `forms` 47, `choices` 17, `back` 10, `list-presses` 30, `features` 15. Page changes, the build of the second check and this one in turn, nine runs each, 03:02 to 03:18, load average 12 to 22, twice, the build before always first: after a pause the
middle one 44 and 46 ms, then 45 and 45; at once 47 and 47, then 46 and 46. A contact's page was slower once and sooner once (32 and 38, then 52 and 39); alone, press by press in turn, 24 each, 44 and 44 ms.

Page changes, the last build with a green round (404b3d46) and this one in turn, nine runs each, 19:25 to 19:33, load average 10 to 27: after a pause 44 to 64 ms before, 36 to 50 ms now (the middle one 47 and 45); at once 43 to 47 and
44 to 47 ms (46 and 46).

Page changes, the build before and this one in turn, nine runs each, 12:36 to 12:44, load average 14 to 29: after a pause 43 to 52 ms before, 32 to 50 ms now (the middle one 47 and 46); at once 43 to 50 and
42 to 48 ms (47 and 45). A first measurement at 12:27 is not used: another server stood on the first port, so both columns were this build.

**The third check** (2026-12-26, 09:25 to 12:53, SQLite, on Markless 0.28.0, build of 0ba9b955, against the copy without the storage key; both roles to their end): signed out 3, administrator 118, member 112. Nothing in it is new of the port's.

| Administrator, member | What | |
| --- | --- | --- |
| 42, 43 | rows that tie in the sorted column, by first or last name; nothing else differs in these | with the owner |
| 20, 20, and 43, 37 more in one line | the colours of tags fade as a filter changes the list | as in the second check: proposed in "Accepted differences" |
| 19, 19 | "Tag": the button "Create new tag" is off until the tags are there | proposed in "Accepted differences" |
| 9, 9; 4, 4; 7, 6 | Export; "Select all"; requests to Supabase | "Accepted differences" |
| 1, 1 each | Logout, `config.js`, "Delete" of ticked contacts; the browser's storage, here only because this copy does not write the key | as above |
| 2, 2 | "Search" in Safari: two unnamed buttons around the dialog | "Accepted differences" |
| 4, 0 | "a large part of the page moves" | not the port's, as in the second check |
| 2, 2 | the last line of the phone's list fades at the end of the page | the checker's, **mended** (problem 31) |
| 1, 1 | JavaScript run at load: 1.18 MB against 0.80 MB | open, as on every page |
| 2, 0 and 1, 1 | first presses: "Sort by" 72 ms (45), "Today" 122 (99), "Dashboard" on a slowed phone 192 to 384 (74 to 105) | the check presses before the page's first idle moment. By hand, seven times each in turn: "Today" 66 ms from 300 ms after the page is there (original 66 to 80), 215 in its very first moment (77), but the rows are there after 51 ms instead of 161. "Dashboard" 101, 74 and 74 ms after 300, 1,500 and 4,000 ms (97, 100, 100) |

### Found by the check of `/companies` (2026-12-25)

03:40 to 06:15, SQLite, build of 0266c0c0, both roles to their end, against the original with the left-out controls hidden: signed out 3, administrator 190, member 182. (On 22 December: 360 for the administrator.)

| Administrator, member | What | |
| --- | --- | --- |
| 114, 89 only this | `RaStoreCRM.contacts.selectedIds.storeKeys` in the browser's storage | "Accepted differences" |
| 29, 28 | requests the browser makes to Supabase | the port's server reads its own database |
| 15, 49: "not exercised" 11 and 22, steps that end in "Something went wrong" or on its "Go Back" 4 and 9, all eight pictures of the member's page, ten motions of the theme's change | **the original fell over** | see below |
| 20, 3 | order of companies with equally many contacts | "Accepted differences" |
| 3, 3 Export; 2, 2 Refresh sign; 1, 1 Logout; 1, 1 `config.js`; 1, 1 the strip of the scrollbar | | "Accepted differences" |
| 0, 2 | names first, then the initials of the contacts (three views, 312 and 405 ms, where the original has them in 65 and 140) | M52, until the port is built on packages with the fix |
| 3, 2 | first presses: "Sort by" 76 and 83 ms (45 and 55), the choice of rows a page 78 (49), a filter 123 (104), and once "Contacts" on a slowed phone 215 (184) | the page's wake-up, as on `/profile` and `/contacts`; open. None of the eighteen phone ones that `/contacts` had: the checker's mend (problem 26) holds |
| a few | "Companies" pressed again after ten rows a page: the address keeps `perPage=10` in the original; words typed one by one arrive in six steps there and in one here | to be read again when the original stands still |

**Again on 2026-12-26, 02:38 to 05:23, SQLite, on Markless 0.28.0** (against the original with the left-out controls hidden and React's limit raised, as before): signed out 3, administrator 218, member 197. Nothing is left of rendering, pictures, motion and first presses, and the names of M52 are gone.

| Administrator, member | What | |
| --- | --- | --- |
| 157, 135 only this | `selectedIds.storeKeys` | with the owner. **It hid what came after it**: a check ends a journey at its first difference. Hence `old-without-store-keys` (`local.sh`), a copy of the original for checks that does not write it |
| 29, 28 | requests the browser makes to Supabase | the port's server reads its own database |
| 20, 20 | order of companies with equally many contacts | with the owner |
| 5, 6 | the views in between as a list changes, 116 to 156 ms in the port and 113 to 221 in the original, each with the storage key in the same finding | to be judged without it |
| 3, 3 Export; 1, 1 Logout; 1, 1 `config.js`; 1, 1 the strip of the scrollbar | | "Accepted differences" |
| 1, 1 | "Companies" pressed after other rows a page: the list went back to 25 | **the port's, mended**: so it was after every filter, order and page, on `/contacts` too. Since the lists change in place, Markless's router takes a link to the page shown before any listener added later, and the address was filled in too late. The boot script listens now (`lib/list-memory.ts`), and each press is a step to go back from, as in the original. `tools/list-links.mjs`, 56 cases, in the round |
| 0, 1 | words typed key by key arrive in 8 changes, in the port in one | not the port's: at an even pace both ask once, at the same moment (5.45 to 5.49 s, three times each); a key held up for half a second makes either ask midway |

Page changes, three times three runs each in turn, load average 7 to 9: 44 to 51 ms after a pause and 46 to 49 at once, before 43 to 48 and 43 to 48.

**And on 2026-12-26, 05:49 to 08:58, against the copy without the storage key** (build of 0ba9b955): signed out 3, administrator 76, member 64. The link that lost a list's filter is equal now, and so are the views in between as a list changes. What the key had hidden:

| Administrator, member | What | |
| --- | --- | --- |
| 29, 28; 20, 20; 5, 5; 1, 1; 1, 1 | requests to Supabase; order of companies with equally many contacts; Export; Logout; `config.js` | as above |
| 1, 1 | the browser's storage as the page loads: here only because this copy does not write the key | the copy's |
| 9, 5 | the strip of the scrollbar | the checker's, **mended** (problem 29). It was no difference of the two |
| 2, 1 | words typed key by key | the checker's, **mended** (problem 30). By hand both ask once, 5.43 to 5.46 s after the first key |
| 5, 0 | five filters pressed with Enter after arriving from `/companies/create`: the page moves | not repeated: 0 of 12 with the check's own steps. The cards move alike on both sides, within half a second of the key, where a move does not count; the machine was late once |
| 1, 0 | a filter pressed for the fourth time, after a reload: other parts of the view change | not explained; to be read again in the next check |
| 2, 2 | first presses: "Sort by" 67 and 72 ms (45 and 53); "Contacts" on a slowed phone 193 and 203 (142 and 157) | the page's wake-up. The check presses before the page has had an idle moment. After one the menu opens in 30 to 35 ms, the original's in 42 to 56 (seven times each, at four waits). Open, for Markless |

**The original's `/companies` falls over on a busy machine.** It then shows "Something went wrong. A client error occurred" in place of the page: React's error 185, more than 50 updates in a row. Its cause is the pictures. Each avatar (Base UI's)
sets its state again in a layout effect as its picture arrives, and the page has up to 100. Opened again and again with a visitor's stored keys, on 47350: 0 of 40 at full speed; with a processor four times slower 14 of 14 with pictures that answer at once,
9 of 12 with pictures 60 to 460 ms late, 10 of 12 with none. (Load average 10 to 23 meanwhile, so the counts are rough.) The port draws the pictures in its markup and has nothing like it.
A page that fell over is no reference, so the copy with the left-out controls hidden (`serve-old.mjs --without-left-out`) now lets React nest 5000 updates in place of 50: 0 of 14 at four times slower, 0 of 14 at six. The original's own files and its server on 47350 are as they were.

### Found by the check of `/companies/create` (2026-12-25)

06:40 to 09:30, SQLite, the build of 0266c0c0, against the copy that lets React nest 5000 updates (above). **Only the administrator's `/companies/create` was checked to its end**: 55 findings, 50 on the page itself (the table) and 5 on the way to it. Of the 50, 1 was settled by the checker itself (a file button neither side lets one use). The member's lost its
browser on the overloaded machine. `/companies/52` stopped part way for both roles, which is a defect of the checker (problem 27).

| Findings | What | |
| --- | --- | --- |
| 13 | requests to Supabase, `config.js`, what a page keeps in the browser's storage, Logout | "Accepted differences" |
| 8 | the strip of the scrollbar beside a dialog | "Accepted differences" |
| 9 | the header's Refresh sign: seven presses where only the original's turns, two where only the port's does | "Accepted differences" |
| 2 | **Save shows nothing while the server is asked**: the original's button turns its icon and cannot be pressed from the first frame (4 ms); the first change in the port came after 110 ms | **mended**: the original's `SaveButton` as a component of its own (`components/save-button.tsrx`), in the ten forms that wait for the server |
| 1 | the word "Required" drawn where the page was scrolled to, then the page jumped to the field | **mended**: the field has the focus before that frame (`lib/notify.ts`) |
| 7 | "Sector", a list over its trigger: how far it grows as it is scrolled (its top 156 px above the trigger, 38 in the port), and the key End. Measured: the original's list is cut off by the window, grows with every scroll until it is whole, and has an arrow where there is more | **mended** (`growWithScroll` in `lib/popups.ts`), but for two guards of the focus beside it (open) |
| 3 | the word "Add" stayed over its button after Enter; "Clear the list" did not come with Tab: the page scrolled under a resting pointer, which was taken for its leaving | **mended** (`lib/tooltips.ts`) |
| 3 | two messages at once: the older one still says it is in front (a defect of Markless, M54); and with reduced motion asked for, a message still slides (a defect of Markless, M53) | |
| 2 | "Cancel" in the dialog of a link: in the original its ring begins to come with the key Escape while the dialog is already fading | not to be seen; left |
| 1 | "Contacts" on a slowed phone 172 ms (141) | the page's wake-up; open |

The ones marked "mended" are in the build with Markless's `main` (below), and hold there in the port's own tools. No page check has run on it yet. The ones marked open are to be looked at in a browser on that build.

**The port on Markless's `main`** (2026-12-25, SQLite; built from packages made on this machine, so its commit stays local until such packages can be had). Markless's `main` of that morning with #2013, #2014 and #2015, TypeScript 7.1.2, Nitro 3.0.26122300. The type check is clean. What it changes beside the mends above:

- `/contacts`, `/companies`, `/sales` and `/deals` change in place when only their search changes, each with one request for values. The rows are no longer asked for a second time by the port (`lib/list-ahead.ts` is gone). `/deals` needed M55's form for it, `/sales` waited for M51.
- `data-disabled` is back on four buttons (M37).
- The tags in the contacts' list no longer carry `source="name"`, which the original writes there without any effect: Markless's types refuse an attribute HTML does not have, and a spread in place of it stops the browser from building the row (`MARKLESS_KEYED_REPEAT_ROW_MINT_UNSUPPORTED`). A difference in the markup, not to be seen.

Tools, all without a failure: board filters 14, dragging 74, moves 108, going back 10 and 30, reopening 6, `list-presses.mjs` 30, `list-options.mjs` 30; on the build just before, which differs in the board: forms 47, saved forms 16, `my-profile.mjs` 12, `quiet.mjs` 6, keys in popups 24 and in dialogs 18, typing 17. **Not run on it yet:** the original's specs, the scenarios, the features, and anything on Postgres.

Lists, in ms until the new rows are there (original / build before / this one): filter on the contacts 95 / 86 / 78, on the companies 98 / 129 / 58; next page of the contacts 42 / 92 / 81, **of the companies 33 / 94 / 126, slower than before and than the original (open)**. Page changes, the build before and one just before this in turn: after a pause 44 and 48 ms, at once 46 and 47 ms, while the machine's load was rising; to be measured again on a quiet one.

The steps between pages, which every page had:

| Findings | What | |
| --- | --- | --- |
| 5, 5 on `/companies/create` | a link "markless-migrate navigation check" in the corner of the page | the checker's own: problem 28 |
| 1, 1 on `/companies/52` from its page | a link in the page has the colour it has under the pointer | to be read again: the pointer may still be on it |
| 2, 2 on `/companies/52` | "Change": the picture in the editor has another shape than on a fresh load, and another for each role | to be read again: the stand-in for the logo may differ by itself |
| 6, 6 signed out, and 3, 3 | the first frame on a slow line; the redirect to `/login` | "Accepted differences" |
| 1 signed out, `/companies/52` | the link from `/companies/create` was not followed | both are behind the sign-in; to be read again |

### Found by the check of `/login` (2026-12-26, 13:00 to 13:43, SQLite, build of 0ba9b955, against the copy without the storage key)

Signed out 6 findings, administrator 3, member 4.

| Signed out, administrator, member | What | |
| --- | --- | --- |
| 1, 1, 1 | the form sent, its answer held back by the check: an empty answer reads as another error on each side, which no server gives. **And the port said "Updated" beside it**: after a wrong password a screen reader heard "Invalid login credentials" and then Markless's own "Update failed" | the second is the port's, **mended**: `aria-live="off"` on the root of the pages without a header too (`/login`, `/sign-up`, `/forgot-password`, `/set-password`), as on the others |
| 1, 1, 1 | `/config.js` | "Accepted differences", but signed out it was answered 500, not 404, and so was every missing file with an ending: the page "Not Found" was drawn for a visitor who is nobody. **Mended** (`middleware/request.ts`) |
| 1, 1, 1 | the browser's storage: the cookies `atomic_mobile` and `atomic_zone`; signed in only because this copy does not write the key | "Accepted differences" |
| 1, 0, 0 | requests to Supabase | "Accepted differences" |
| 1, 0, 1 | "Forgot password?" on a slowed phone 107 ms (72 and 70) | the press before the page's first idle moment, held back by the check. By hand, seven times each in turn: 63, 67, 65 and 63 ms after 0, 300, 1,500 and 4,000 ms (the original 65, 66, 65 and 63) |
| 1, 0, 0 | the first press on "Password" on a slowed phone | not judged: the original's own runs lie too far apart (135 to 188 ms; the port 24 to 40) |

`tools/signed-out.mjs` (new, in the round) compares these pages after a wrong password and three forms not filled in, with what is said to a screen reader, and asks the port for two files that are not there: 3 of 6 apart on the build before, none now.

Page changes, the build before and this one in turn, nine runs each, 13:48 to 13:56, load average 6 to 9: after a pause 42 to 49 ms before, 44 to 49 now (the middle one 46 and 47); at once 44 to 47 and 41 to 48 ms (46 and 46).

### Found by the checks of `/forgot-password`, `/sales`, `/profile` and `/settings` (2026-12-26, 13:57 to 20:00, SQLite, build of 1f4dfef1, against the copy without the storage key)

| Page | Signed out, administrator, member | How long |
| --- | --- | --- |
| `/forgot-password` | 5, 5, 5 | 33 min |
| `/sales` | 3, 45, 25 | 85 min |
| `/profile` | 3, 33, 28 (24 Dec: 3, 60, 50) | 2 h 05 |
| `/settings` | 3, 126, 81 | 2 h |

Each role is checked in full, one after the other: 50 to 55 minutes for a page with about a hundred ways through it; the times on loading and of page changes come once a page at the end, 12 to 17 minutes.

**`/forgot-password`: nothing new.** The form sent, its answer held back by the check: an empty answer is a success to the port and none to the original, so its button answers with a page change. `/config.js` and the cookies are in "Accepted differences".

**`/settings` and `/sales`: faults of the port, all mended.**

| What | The port before |
| --- | --- |
| **"Reset to Defaults" did nothing**: rows taken away, names typed, colours, title and currency stayed. Lost with f688e279 (the counter that was to draw the form anew was counted and read by nothing) | every field takes its value again (`fill` in `lib/settings-form.ts`), after a save too |
| The buttons under "Pipeline Statuses" stayed as loaded while stages were moved, renamed, added or taken away | they are the stages as they stand in the form (`components/settings/deal-settings.tsui`) |
| **A member with a narrow window was refused `/settings`** and shown "Access denied" on `/sales`, where the original has one's own settings and "Not Found". A browser that has not said its width yet, or last had a wide window, is taken for a desktop: it was sent to `/access-denied`, and drawn again there once it had said so. Phones are known by their name and were let in. The other way round, `/contacts/create` in a wide window | the address asked for goes along in a cookie for ten seconds (`atomic_meant`), and the page's first script asks for it again |
| A stage moved by keys: the tooltip of the button came up | not shown, as in the original; the focus stays on the button |
| After a press on a sort head of `/sales` its tooltip came again as the sign in it changed | it stays away until the pointer has left |
| The signs in those heads: `min-width` 0 | they are the button's own children to the style sheet |
| Home and End in a picker moved the choice | they move the caret, as in the original |
| A tag's dialog on `/settings` faded as it closed and gave the focus back; its name field had the focus after 153 ms (the original after 7) | gone at once and the focus nowhere, as in the original; 16 ms |
| The picker of the currency: the keyboard's stops around it (Floating UI's guards) were not there; the phone's theme buttons had `gap: normal` | as in the original |

`tools/settings-form.mjs` (new, in the round) compares thirteen of these on both sides: 10 apart on the build before, none now.

Not the port's: the section buttons of `/settings`, 350 to 370 ms in the check and 16 in the original: the press before the page's first idle moment, held back by the check. By hand, 1.5 s after loading, both answer within 60 ms. The header's Refresh sign, Export's request, "Change password",
the picture's dialog and Logout are in "Accepted differences" or above, with `/profile`.

Left: the menu for the rows on a page grows from 56 to 59 px with its button as it fades (nothing to see: it is at least 144 px wide).

**One fault of Markless on the way, M56**: the first mend of "Reset to Defaults" drew the form anew in a `@for`, and the note statuses then lost their colours and were named as the company sectors.

Page changes, the build before and this one in turn, nine runs each, 20:59 to 21:07, load average 10 to 22: after a pause 43 to 54 ms before, 46 to 53 now (the middle one 51 and 49); at once 46 to 53 and 44 to 54 ms (50 and 49).

### Found by the check of `/sign-up` and `/companies/create` (2026-12-27, 02:18 to 03:48, SQLite, build of 9e7a36eb, against the copy without the storage key)

| Page | Signed out, administrator, member | How long |
| --- | --- | --- |
| `/sign-up` | 187, 188, 190 | 8 min each |
| `/companies/create` | 3, 32, 35 (25 Dec: the administrator 55) | 41 and 37 min |

**`/sign-up`: one fault, the port's.** Once there is a user the original leads this address to the sign-in page (`SignupPage.tsx`); the port showed the form for the first user. Sending it was refused all along (`server/auth.ts`), so no account could be made with it. **Mended** in `middleware/request.ts`; the comment on the page had said so before it was true.

**`/companies/create`:**

| Administrator, member | What | |
| --- | --- | --- |
| 4, 4 | "Sector": the keyboard's stops around an open list (Floating UI's guards) were not there | **mended** (`nameFor` in `lib/popups.ts`), and wider than the check saw: every menu and picker of the original has them, six each with those at its trigger, and none of the port's but the currency's had all. In a picker left open by Shift+Tab, Tab now leads back into it and Shift+Tab closes it, as in the original |
| 0, 1 | "Clear the list", closed by Escape: part of the page was gone for 113 ms, in 5 of 5 runs, the original's in none | **mended, and a fault of nearly every popup**: the page stayed locked and hidden from a screen reader until what closed had faded (about 100 ms), because the observer did not count a popup that stands at the end of the body as closed before it was taken out. The finding itself had another cause and came again: see the next check |
| 4, 4 | the way from `/sign-up`: a link "markless-migrate navigation check" in the corner of the page | the checker's own, problem 28: mended |
| 7, 7 | an account manager chosen: the original asks for the user's record, and the header's Refresh sign turns for about 25 ms | the port has the record and asks for nothing: with the Refresh sign in "Accepted differences" |
| 1, 1 | "Cancel" after coming from `/companies`: the original keeps `RaStoreCRM.companies.list.scrollPosition` in the browser's storage | proposed for "Accepted differences" |
| 2, 2 | "Cancel" in the dialog of a link: the ring that begins to come as the dialog fades | not to be seen; left (25 Dec) |
| 1, 0 | "Contacts" on a slowed phone 212 ms (173), both sides' runs far apart (156 to 273, 146 to 423) | to be timed alone |
| 0, 3 | the colour of a select's button under the pointer, the ring of "Website" while all fields are filled | only in the member's run, on the same form; to be read again |
| the rest | `config.js`, requests to Supabase, the browser's storage, the Refresh sign, Logout, a file button neither side lets one use | "Accepted differences" |

**Found by `forms.mjs` on the way: a tag's name typed in the first frame of its dialog was lost.** Since 9e7a36eb the dialog on `/settings` opens empty and is filled a frame later, as the original's; that wrote over what had been typed, and the old name was saved. What is typed or picked by then stays now (`components/tag-dialog.tsui`).

`popup-keys.mjs` compares the guards and two more ways through the keys (40 cases), `dialog-keys.mjs` the page behind what fades (six cases, 5 apart on the build before), `signed-out.mjs` the address `/sign-up`.

Tools on this build, without a failure: `forms` 47, `popup-keys` 40, `dialog-keys` 24, `popup-places` 46, `list-options` 30, `list-presses` 30, `presses` 26, `choices` 17, `settings-form` 13, `my-profile` 12, `open-while` 10, `signed-out` 7, `reopen` 6, `quiet` 6. The specs, the scenarios and Postgres are for the next round.

Page changes, the build before and this one in turn, nine runs each, 05:04 to 05:13, load average 17 falling to 3: after a pause 44 to 49 ms before, 43 to 49 now (the middle one 45 and 44); at once 44 to 49 and 43 to 48 ms (46 and 47).

### Found by the check of `/contacts/create` and `/companies/52` (2026-12-27, 05:14 to 06:52, SQLite, build of daadd43b, against the copy without the storage key)

98 minutes for the two, both roles. Signed out 3 each.

| Page | Administrator, member |
| --- | --- |
| `/contacts/create` | 179, 177 |
| `/companies/52` | 43, 43 |

**`/contacts/create`: what the form did not do.** Mended, and compared in `deploy/atomic-crm/tools/form-checks.mjs` (17 forms, 93 steps, both sides after each; 16 the same, the phone's "New Contact" waits for M59):

| What the original does | The port did |
| --- | --- |
| "Account manager" is required: without one the form is not sent | sent it. A new contact got the signed-in user, one there is lost its manager |
| an email address and a LinkedIn address are checked, with a message under the field | saved whatever was typed. A company's links were not checked either |
| once sent, each field is checked again with every change of it | a message stayed until the next press of Save (also in a company's form and in one's own profile) |
| the picture shows the letters of the names as they are typed | nothing |
| an address typed or pasted before there is a name gives both names | nothing |
| the arrow keys go through the pronouns; a press on their words, or on "Has newsletter", gives the focus to the control | the arrows did nothing, the focus stayed where it was |
| a name of blanks only counts as a name | refused it |
| a type cleared is saved as none; the first change of an untouched form, if it is this, is taken back by the form library | saved as "Work"; cleared at once |

**Other faults of both pages, all the port's:**

| Findings, each role | What | |
| --- | --- | --- |
| 52 | on a phone `/contacts/create` and `/contacts/17` led to `/contacts`; the original shows the list under the address asked for, and the form again once the window is wide. So every look at a wider window compared the list with the form | mended (`middleware/request.ts`), as for `/tasks/...` |
| 62 | "Company" was named by its content ("Search"), and every list after it counted from another number | mended: the label's id, as in the original |
| about 10, `/companies/52` | **"Change" at a company's logo put its first letter in the logo's place**, until the page was loaded again | mended in the port (`components/image-editor.tsui` reads its own state, as it has to after a change anyway); the value lost is Markless's, M58 |
| 5 or 6 a page | a select's button took the colour of being pointed at while the pointer was on its label | mended: the label no longer names the button as its control (the original's does not either), so a press on the label does nothing now, as there |
| 3 | a second "Add" after a row was taken out did not give the new row the focus | mended (`lib/rows.ts`): the row was there before it was looked for |
| 4, among the 62 | the picker's field did not name the option the keys went to (`aria-activedescendant`), and its first option was selected a moment after it was drawn | mended (`lib/command-keys.ts`, `lib/render.ts`) |
| 3 | "Clear the list", closed by Escape: "part of the page gone" for 127 ms; the ring of "Cancel" as a dialog fades | mended: **every popup but a select keeps the focus until it is gone** in the original (100 to 120 ms), and gave it back at once in the port, which showed the tip of the button under the dialog. One row fewer in "Accepted differences" |
| 1 | the first press on a pronoun "answered after 246 ms" (16) | the page's next change was the header's Refresh sign, which turned for the companies read ahead; it no longer turns for what is only read ahead. To be measured by the next check |

Tools on this build, each on a fresh database (after `forms`, which writes, the others compare other data): `forms` 47, `dialog-keys`, `popup-keys` 40, `popup-places` 46, `list-options`, `list-presses` 30, `presses`, `choices`, `settings-form`, `my-profile`, `open-while`, `signed-out`, `reopen`, `quiet`, `widths`: nothing apart. Page changes before and after, nine runs each in turn (08:29 to 08:37, load 6 to 19): after a pause 45 and 45 ms, at once 46 and 47. The specs, the scenarios and Postgres are for the next round.

**Left, or proposed before:** the requests to Supabase, `config.js`, the browser's storage, Logout, the Refresh sign (also for a user chosen in a form); an edit is written at Save, not when its message goes (iteration 5), so the check, which holds back every write, sees `/companies/52` stay where it is; "Change" pressed before the page's first idle moment; a link in the bar of a slowed phone.

### Found by the check of `/companies/52/show` and `/contacts/17/show` (2026-12-27, 08:37 to 10:26, SQLite, build of d9d68066, against the copy without the storage key)

109 minutes for the two, both roles. Signed out 3 each.

| Page | Administrator, member | |
| --- | --- | --- |
| `/companies/52/show` | 23, 22 | 19 of them are in "Accepted differences" or proposed; the other four are times: the first press on "Search" and the link "Dashboard" on a slowed phone (144 ms beside 99, 235 beside 72), the first press on the theme's button (68 beside 43), JavaScript at load. **Nothing on it says, shows or does anything else than the original** |
| `/contacts/17/show` | 102, 103 | below |

| Findings, administrator | What the original does | The port did | |
| --- | --- | --- | --- |
| 24 | a status or tag is shown once it is saved; an answer without a record changes nothing | showed it at once and, with the check's empty answer, stopped with an error and put it back | mended (`contact-aside.tsui`, `contact-details.tsui`, `lib/data.ts`): it waits for the answer, one round trip, where the original takes one or two |
| 5 | "None" is saved as an empty status, and is written in black | saved none at all (`null`), and wrote it in grey | mended |
| 2 | choosing the status it has already sends nothing | sent it | mended, for every select |
| 20 | the choices of a status have their colour's dot | **words only, in the contact's status and in a note's** | mended (`select-field.tsui`) |
| 5 | a dialog fades as it was | **"Create a new tag" lost its title, shrank by 14 px and lit up "Save" while it faded.** Markless empties what an `@if` showed as it closes; the port's popups have been moved to the end of the page by then and are still seen | mended (`lib/popups.ts` gives back what went) |
| 2 | a press beside a dialog, while a list of it is open, closes both | closed the list only | mended |
| 5 | a note's Edit and Delete stay while its form's list is open | went, as the pointer was over the list | mended (`lib/notes-ui.ts`) |
| 1 | the tab key in the tags' menu goes to "Create new tag" first | closed the menu | mended |
| 1 | the search's recent contacts are without their companies | with them | as in the original |
| 3 | a message fades, and stays while it is pointed at | see below | mended |
| 12 | "Show options" goes; the choices end 12 px above what follows; a note's elements are fewer | was hidden; 0 px, and the choices were not cut off; three boxes more a note | mended, also in a deal's notes |

**The messages at the foot of the page did a small part of what sonner does.** They went after 4 s whatever happened, without fading: "Undo" could go from under the pointer. Now, as there (`lib/toasts.ts`, compared by `tools/notices.mjs`): they fade; the time stands still while one is pointed at, pressed, or the page is hidden, and goes on where it was, also through a change of page; several fan out; one can be swiped down; Alt+T goes to them; what had the focus gets it back; their colours follow the dark theme, which they did not.

Tools on this build, each on a fresh database (11:36 to 12:11): the new `contact-show` (8 cases, 19 steps) and `notices` (7 cases, 20 steps), `forms`, `dialog-keys`, `popup-keys`, `popup-places` 46, `list-options`, `list-presses` 30, `presses`, `settings-form`, `my-profile`, `open-while`, `signed-out`, `reopen`, `quiet`, `widths`: nothing apart; `choices` asked for an option by its former name and does no more; `form-checks` 16 of 17 (M59). Page changes before and after, nine runs each in turn (12:20 to 12:28, load 17 to 33): after a pause 47 and 43 ms, at once 47 and 47; a contact's page by itself, 16 runs each, 34 and 35. The specs, the scenarios and Postgres belong to the next round.

**Left:** after "Delete note" the next note, now under the pointer, shows its Edit and Delete, in the original only once the pointer has left it and come back (React does not hear of it): the port's way is the better one, proposed as accepted. After an edit is cancelled, "Read more" near the end of the page scrolls the original by the 76 px it adds. First presses, 51 to 66 ms beside 32, wait for the pages asked for ahead. The page's first links on a slowed phone as before.

### Found by the check of `/contacts/17` and `/deals` (2026-12-27, 13:52 to 15:36, SQLite, build of e7ad2bd5, against the copy without the storage key)

104 minutes for the two, both roles. Signed out 3 each.

| Page | Administrator, member |
| --- | --- |
| `/contacts/17` | 96, 94 |
| `/deals` | 151, 142 |

**A part of the board was missing: saved queries.** With a filter on, the original's "Add filter" menu goes on below its two filters: "Save current query..." (a dialog asks for a name), each saved query by its name, which brings its filters, sort and page size back, "Remove query ..." for the one the board shows now (a dialog asks), and "Remove all filters". The port had the two filters only. Built now (`components/deals/saved-queries.tsui`, `lib/saved-queries.ts`), the queries kept in the browser under ra-core's key, and compared step by step (`tools/board-menu.mjs`).

| Findings, administrator and member | What the original does | The port did | |
| --- | --- | --- | --- |
| 56, 56 on `/deals` | a list or menu stands apart from the page as it opens | stood in the page's flow for a moment before it was carried to its place, and moved the rest by 72 or 252 px. Never painted, but anything that measures the page then sees it | mended (one rule in `document.tsui`) |
| about 16, 10 | an opening list selects its first line right after it is drawn | drew it selected | mended (`lib/render.ts`) |
| about 14, 14 on `/contacts/17` | the values of selects, pickers, switches and circles have no name in the form | had one | mended: read by `data-name` (`lib/forms.ts`) |
| about 12, 14 on `/deals` | a list stays beside its field as the field grows with what was chosen, also while it fades; the manager's stands on the field's middle | stayed where it had opened; on its start | mended (`lib/popups.ts`, `filter-manager.tsui`) |
| 2 | the manager's list fades as it was | **said "No matching item found." while it faded** (as the tag's dialog lost its title) | mended |
| 1, 2 | Enter turns a switch, a press on the words of "Only deals I manage" gives it the focus | nothing; no focus | mended |
| 0, 4 | in a field that takes several: Backspace takes the last one back, Escape leaves it, its list stays open after a choice, the badges stand in the order of the choices, typing finds as cmdk does, a badge's cross takes no focus | none of these | mended in all three (the board's categories, a deal's categories and contacts) |
| 1 | a message slides in | was there at once, since the messages were rebuilt the same morning | mended |

Tools on this build, each on a fresh database (15:57 to 16:33): the new `board-menu` (8 cases, 47 steps) and the 17 others: nothing apart; `form-checks` 16 of 17 (M59). Page changes before and after, nine runs each in turn (16:33 to 16:40, load 10 to 18): after a pause 44 and 45 ms, at once 46 and 46. A company's page and the search looked slower in those runs; by themselves they are not: 31 and 32 ms (14 runs each), 41 and 38 (50 runs each).

**Left:** someone in the original who takes the last category out of the filter keeps a board filtered by it, with no badge that says so; the port shows all deals again (proposed as accepted). The export of deals is smaller by the original's search column (`tools/exports.mjs`). About 5 findings a role on `/contacts/17` compare two different buttons: the check counts the user menu's hidden initial as its name, so its "button #3" is not the original's. First presses, 53 to 67 ms beside 32 to 48; "Dashboard" on a slowed phone, 172 and 223 ms beside 61 and 65.

### Found by the check of `/` and `/sales/create` (2026-12-27, 17:00 to 18:25, SQLite, build of a9a88094, against the copy without the storage key)

85 minutes for the two, both roles. Signed out 3 each.

| Page | Administrator, member | |
| --- | --- | --- |
| `/` | 159, 116 | |
| `/sales/create` | 17, 25 | a member is refused on both sides |

| Findings, administrator | What the original does | The port did | |
| --- | --- | --- | --- |
| about 65 on `/` | "Create task" reads the contacts to choose from, and the header's sign turns | read them without the sign (since 27 December, when what is only read ahead stopped turning it) | mended: a press asks for these |
| 15 | an option of the contact picker is named by its words | its picture counted as one more thing in it | mended (`alt=""`) |
| about 8 | a task postponed or ticked is shown so once that is saved | showed it at once and moved the row, whatever the answer | mended (`task-list.tsui`), as the contact's status and tags the same day |
| 5 | "Edit task" is gone at once as it closes | faded | mended |
| 4 | the contact picker fades with its list | **shrank to its search field while it faded** | mended |
| about 14 | the chart's months stand on whole pixels (nivo rounds the middle of a rounded band) | on half pixels where a bar has an odd width, at 1023 and 1024 px | mended |
| 1 on `/sales/create` | a user the server does not answer for: "Failed to create the user" | said "Cannot read properties of null" | mended, also for a changed user |
| 1 | a press on "Admin" or "Disabled" turns the switch and gives it the focus | nothing | mended |
| (not found by the check) | a task's box is off while it is being saved, and a second press does nothing | took it and saved twice | mended (`tools/task-saves.mjs`) |
| (not found by the check) | once sent, the new user's form checks each field again as it changes; blanks count as a name | kept the message until the next Save; refused them | mended |

A task postponed or ticked on a phone's contact, and all of the above, are in the tools; the new `tools/dashboard.mjs` compares them step by step (5 cases, 19 steps). **A mistake with it, undone:** the shared part of these tools (`both.mjs`) held back the writes to the database and not those to the functions, so its first run made a user in the original. The seed was restored by `local.sh check`, before anything else was compared, and every write is held back now.

Tools: all 20 on the build before the last mend of the tasks (18:33 to 19:14; `forms` once 1 failed in that busy hour, the phone's picture, and three times none after), and `dashboard`, `task-saves`, `forms`, `popup-keys`, `popup-places`, `presses`, `list-presses`, `contact-show`, `open-while`, `quiet` again on the last (20:14 to 20:33): nothing apart, but for `form-checks` (16 of 17, M59). Page changes before and after, nine runs each in turn (20:33 to 20:41, load 2 to 4): after a pause 45 and 42 ms, at once 47 and 45. The specs, the scenarios and Postgres belong to the next round.

**Left:** the amount beside a bar of the chart is painted where the pointer first met the bar, and moves with it a moment later (4 findings a role). "Load more" of the tasks turns the original's sign, which reads their contacts then; the port has them. First press on "Create task", 85 ms beside 56. "Dashboard" on a slowed phone as before.

### Found by the check of `/deals/create` and `/deals/30/show` (2026-12-27, 20:41 to 21:54, SQLite, build of 7ddb3ab1, against the copy without the storage key)

73 minutes for the two, both roles. Signed out 3 each.

| Page | Administrator, member |
| --- | --- |
| `/deals/create` | 112, 111 |
| `/deals/30/show` | 113, 111 |

| Findings, administrator | What the original does | The port did | |
| --- | --- | --- | --- |
| about 9 | "Archive" closes the deal once it is archived, and says "Error: deal not archived" if there is no answer to that | said "Deal archived" and went to the board whatever came back | mended. A new deal, a changed deal or note, a deal sent back to the board and an added note wait for their record, too, and keep what was typed if it does not come |
| 1 | with the list of companies open and the focus on its button, Escape closes the list | **closed the whole form, and what was typed in it was lost** | mended (`lib/popups.ts`), for every picker, menu and select in a dialog |
| 48 | around a dialog stand one more layer and two stops that turn the focus back | neither around any dialog, so each box beside it was compared with another | mended for all dialogs (`frame` in `lib/popups.ts`) |
| about 24 | a control that lets go of the focus leaves it there: Tab goes on from it | the dialog took it, and Tab began at its top. That is meant for a control that goes away | mended |
| about 20 | contacts, categories: the list stays as one is picked | came in once more with each pick | mended (`lib/render.ts`) |
| 1, critical | the field of such a list names it (`aria-controls`) | did not | mended |
| 4 | a key at the end of a list goes nowhere and names no option; one that is gone is not named | named it | mended (`lib/command-keys.ts`) |
| 1 | a new deal without its company: the focus stays on "Save", as a picker cannot be given it | put it on the company | mended (`lib/notify.ts`) |
| 5 | "Cancel" goes back to where one was: from a deal's form to the deal | **to the board, always**, and one page more to go back through | mended |
| 7 | the letters go when the picture of a contact is there | hidden | mended in the lists of the pickers |
| 2 | a note saved as it was sends nothing | sent all of it | mended, and **a changed deal, note, company, contact or task sends only the fields that changed** (`changesOf` in `lib/data.ts`), as the original: it wrote back every field of the form before, over what someone else had changed meanwhile |

`tools/deal-dialogs.mjs` (new, in the round) compares these on both sides: 7 cases, 41 steps, none apart. Every save was tried against the port's own server as well (a deal made, renamed, archived and sent back, a note added and changed, a company and a contact changed and undone).

**One fault behind another, found by these steps:** a page is asked for ahead by telling a link of a focus it does not have. The dialogs and the bars took that for the visitor's: the bars forgot what had been pressed in them, and a dialog where its focus was. Both look at what has the focus now (`lib/popups.ts`, `lib/layout-root.ts`).

Tools: all 22 on the build before the last three mends ("Cancel", and the two of the focus; 22:29 to 23:10), each on a fresh database: nothing apart but the first focus of the deal's page (mended by them) and `form-checks` (16 of 17, M59). On the build after them `deal-dialogs`, `dialog-keys`, `popup-keys`, `contact-show`, `dashboard`, `open-while`, `forms`, `presses`, and on the last one `deal-dialogs`, `presses`, `list-presses`, `reopen`, `signed-out`, `notices`, `save-edits`, `board-moves`, `back`, `back-soon`, `typing`, the features (15) and the scenarios (9 of 9): nothing apart. `rows` and `answers` each failed a step, on the build before these mends too: they looked in the very frame of the press. A stage moved in the settings is there after 15 to 30 ms on both sides, and the settings' new name comes a frame before its message on both; both tools allow for that now. The round runs the tools written since the 27th as well. Page changes before and after, nine runs each in turn (23:54 to 00:03, load 20 to 34): after a pause 46 and 47 ms, at once 47 and 47; a deal's dialog 43 and 32. The specs and Postgres belong to the next round.

**Left, or proposed in "Accepted differences":** typing in the pickers of companies and contacts (below); first presses, 62 to 70 ms beside 40, and "Archive" 137 beside 29 as the first press on the page; "Close toast" after an empty note, which the check did not find and by hand is there on both sides; the original counts its first change after "Read more" elsewhere (16), to be read again after these mends. After the browser's own Back the focus is nowhere, where the original's stays on what was pressed in the bar.

### Found by the check of `/deals/30` and `/sales/2` (2026-12-28, 00:33 to 01:58, SQLite, build of 1e475cc1, against the copy without the storage key)

85 minutes for the two, both roles. Signed out 3 each.

| Page | Administrator, member |
| --- | --- |
| `/deals/30` | 89, 92 |
| `/sales/2` | 36, 40 |

| Findings, administrator | What the original does | The port did | |
| --- | --- | --- | --- |
| 21, and as many of `/deals/30/show` before | a deal opened by its address, the window made as narrow as a phone's and wide again: "Delete" (or "Archive") has the focus as before | gave it to the company's logo | mended (`loadedAt` in `lib/popups.ts`) |
| 8 | the dimmed page behind a dialog cannot be selected | could | mended for all dialogs |
| 18, and most of "34 more" | one layer under the dimmed page of Search | two since the last mends, one of them its own; the check then compared each with its neighbour. The dialogs of tags, tasks, saved queries and "Clear" had it as well | mended |
| 4 | the list of companies stays at its button when the dialog is scrolled, and goes to its other side where there is more room | **stayed where it was, over its own button** | mended for every pop-up (`placePopup`) |
| 6 | a contact added stands among the badges where the list has it, those the list does not show after them, also as the list changes with what is typed; saved is the order they were picked in | at the end | mended |
| 2 | a space typed for a contact offers "Create" | "Start typing" stayed | mended |
| 2 | a deal changed is changed on the board once it is saved | with the press, and back again if the server refused | mended |
| 1 (2 for the member) | Escape with a field's list open: the list goes, the dialog fades | the list came in once more in the fading dialog | mended |
| 1 | the words beside a switch give it the focus without a ring, which a key brings | with a ring | mended for switches and circles in all forms: the words belong to the field that is not seen, as in the original |
| 3 | first presses on the form | 71 and 87 ms beside 48 for two of them (the member's contacts 72), with seven answers on their way: the dialogs of the board's other deals, asked for ahead | those are asked for once the board is in reach (`lib/deal-ahead.ts`). By hand, seven presses each in turn, load 15: "Stage" 40 (48 before, 24 in the original), the companies 48 (40, 48), the contacts 40 (32, 40) |

**Found beside it, on a page the check does not open:** at one's own user (`/sales/1`) the switches "Admin" and "Disabled" are greyed in the original and out of the keyboard's way. The port's looked as if they could be turned. Mended.

`tools/deal-dialogs.mjs` has five cases more (12, 65 steps): the narrower window, the badges, a list whose button is scrolled, Escape with a field's list open, the words beside a switch. `tools/board-filters.mjs` takes the port's address.

Tools on this build, each on a fresh database (02:36 to 03:31): `deal-dialogs`, `dialog-keys`, `popup-keys`, `popup-places`, `board-menu`, `forms`, `choices`, `settings-form`, `my-profile`, `contact-show`, `dashboard`, `notices`, `open-while`, `list-options`, `list-presses`, `presses`, `save-edits`, `board-moves`, `reopen`, `signed-out`, `quiet`, `typing`, `board-filters` (14 steps, both roles), the features and the scenarios (9 of 9): nothing apart. `list-options` did not start at first, as the original's copy on 47351 had stopped. Types clean; no unit test is about these files. Page changes before and after, nine runs each in turn (03:17 to 03:25, load 26 to 9): after a pause 46 and 45 ms, at once 47 and 47; a deal's dialog 35 and 36 after a look, 58 and 54 at once. The specs and Postgres belong to the next round.

**Left, or proposed in "Accepted differences":** the header's sign as a company or contact is picked, and what a changed user sends (below). "Delete" with every request held back, as the check does it, makes the port load the board as a document; nothing holds them for a visitor. Not found by hand: after "Edit" on a deal's page, the first letters in "Description" move the board by 54 px; to be read again in the round. The companies' picture has its letter in the page, hidden, where the original takes it out: nobody sees or hears it.

### Found by the checks of `/changelog`, `/access-denied`, `/set-password`, `/auth-callback`, `/sign-up/confirm`, `/tasks` and a company's two tabs (2026-12-28, 03:31 to 08:10, SQLite, build of 5a569b15, against the copy without the storage key)

| Page | Signed out, administrator, member | iPhone (WebKit) | |
| --- | --- | --- | --- |
| `/changelog` | 3, 11, stopped | administrator run; **member not run** | nothing new |
| `/access-denied` | 3, 4, 13 | administrator run; **member not run** (judged at 04:02) | the first page with only differences that are in "Accepted differences"; 9 of the member's 13 are links of the header the check meant to judge on `/changelog` as a member |
| `/set-password` | 121, 374, 356 | **not run** | one fault, below |
| `/auth-callback` | 9, 42, 42 | **not run** | it leads to the dashboard or to the sign-in page: those pages' findings |
| `/sign-up/confirm` | 2, 2, 2 | **not run** | `/config.js` and the browser's storage only |
| `/tasks` | 7, 16, 12 | **not run** | 74 pixels at the edges of letters, below; the rest is in "Accepted differences" or known |
| `/companies/52/show/contacts` | 3, 231, 230 | **not run** | two faults, below |
| `/companies/52/show/deals` | 3, 118, 116 | **not run** | one of the two |

WebKit does not start on this machine since 03:58: its window server started anew then, and nobody is logged in on its screen. The iPhone parts marked "not run" are open, not passed.

| Findings | What the original does | The port did | |
| --- | --- | --- | --- |
| nearly all on `/set-password` | without a link's token it goes on to `/`, and a visitor from there to the sign-in page (ra-supabase-core's `useSupabaseAccessToken`) | stayed on "Access and refresh tokens are missing" | mended |
| nearly all on a company's tabs at a phone's width | the phone's page of the company is all there is under its address, whatever follows it | **showed the wide page, with the wide header, to a phone** | mended, for a contact's address too (`middleware/request.ts`) |
| about 90 on the contacts tab | sorting changes the list and says nothing in the address; the order goes when one leaves the tab and stays over Refresh | wrote `?sort=...&order=...` into the address and drew the page anew | mended: sorted in place (`GET /api/company-contacts`); Refresh tells the server the order in a cookie that is there for that one request (`atomic_sorted`, `lib/company-sort.ts`), so no other order is seen meanwhile |
| 5 on both tabs | "Activity" pressed on another tab keeps the focus | the page got it, and the keys led nowhere | mended |
| (not found by the check) | an address of a tab there is not shows "Activity" | no tab and no list | mended |
| (not found by the check) | the form for a new password says "Passwords do not match" at both fields, and looks at each again as it changes | said it at the second alone, until the next Save | mended |
| 4 on `/tasks`, administrator | the space after a task's kind and its text are two pieces of text, so its letters start on another fraction of a pixel | one piece | mended |

The new `tools/company-tabs.mjs` compares the tabs step by step (6 cases, 50 steps), `tools/signed-out.mjs` the form for a new password and where the visitor's addresses lead.

Tools: 20 on this build (09:31 to 10:02), the features and the scenarios (9 of 9) among them: nothing apart, but one line of `forms` that still expected a single message under the new password, put right and run again. Page changes before and after, nine runs each in turn (10:02 to 10:10, load 12 to 18): after a pause 44 and 44 ms, at once 46 and 46. Not run on this build: the page check, the specs, Postgres and the iPhone; they belong to the next round.

**Left, or proposed in "Accepted differences":** a new password with nothing typed (below). The toast after an empty "Sign in", which `/auth-callback` counted as moving in the port only, moves alike on both sides (by hand, from that page and from `/login`).

### Found by the round on both databases and the checks of `/contacts/319/notes/189`, `/set-password`, a company's two tabs, `/tasks` and `/changelog` (2026-12-28, 10:16 to 16:57, build of 1549eaa9, page checks on SQLite, against the copy without the storage key)

| Page | Signed out, administrator, member (before) | iPhone (WebKit) | |
| --- | --- | --- | --- |
| `/changelog` | 3, 4, 4 (3, 11, stopped) | administrator run on 28 December in the morning; **member not run** | only differences that are proposed below |
| `/set-password` | 5, 35, 25 (121, 374, 356) | **not run** | it leads to the dashboard and the sign-in page: those pages' findings |
| `/companies/52/show/deals` | 3, 9, 8 (3, 118, 116) | **not run** | proposed, but for "Activity" pressed: the tab is another element then, with the focus |
| `/companies/52/show/contacts` | 3, 74, 79 (3, 231, 230) | **not run** | 50 and more are the reading of the sorted contacts, which the check lists for the port only (proposed); the rest below |
| `/tasks` | 3, 10, 9 (7, 16, 12) | **not run** | proposed or known: first presses, "Dashboard" on a slowed phone |
| `/contacts/319/notes/189` | 3, 114, 110 (first check) | **not run** | the contact's form in a wide window, the note's page on a phone; below |

The round, the same on SQLite and on Postgres: specs 14 passed, 3 skipped by themselves, **1 failed**; scenarios 9 of 9; features 15 of 15; the tools nothing apart but `list-links` (1 of 56, M62) and `form-checks` (16 of 17, M59).

| Findings | What the original does | The port did | |
| --- | --- | --- | --- |
| the spec "user onboarding" on Mobile, both databases | a contact made on a phone is not announced: its sheet deals with the answer itself (`misc/CreateSheet.tsx`) | said "Element created", which since the messages stay as long as sonner's lay over the bar, so "Dashboard" could not be pressed | mended (`contact-sheet.tsui`); specs 15 passed, 3 skipped (SQLite; Postgres not run yet) |
| 1 of 56 in `list-links` | a filter and the list's link at once: the link keeps the filter, always | at times the page was dead afterwards | a fault of Markless: M62 |
| 3, 3 on `/contacts/319/notes/189` | "Edit" of a task gives the focus to "Description" once the task has been read before: always on a contact's page, on the dashboard from the second time on | always to the dialog | mended (`firstField` in `lib/focus.ts`), compared by hand on four pages, by mouse and keyboard |
| 8, 8 on the same | a note's page on a phone has a place for attachments, also without any; its date is plain text | had none; the date was in an element, which moved the space before it | mended |
| 1 on the company's contacts, member | the menu's first picture | counted once at another place | not a fault: before its first picture every menu is still where it was put, at opacity 0 (looked at frame by frame in three lists) |
| about 8 on the company's contacts | the contact under the pointer after sorting takes its colour in 150 ms; the menu shows the other direction as it fades, and is 8 px wider | has the colour at once; the menu fades as it was, as the answer comes later | open |

**On the build with these mends and Markless 0.30.0 (29 December, 07:01, SQLite):** twelve tools, nothing apart but `form-checks` (16 of 17, M59): `task-saves`, `contact-show`, `dialog-keys`, `forms`, `form-checks`, `notices`, `dashboard`, `list-links` (M62 did not show this time; it comes in some tries only), `quiet`, `popup-keys`, `back`, `company-tabs`. The other tools, the features, the scenarios, Postgres and the page checks come with the next round.

Page changes, medians of nine runs a build, the two builds in turn, load 3 to 9 (before: 1549eaa9 on 0.29.0): after a pause 45 and 45 ms, at once 47 and 48, a deal's dialog after a look 26 and 14, at once 41 and 35, a contact's page 34 and 36, a company's 31 and 31, the task dialog 14 and 15, a search 28 and 29.

### Found by the round and the six page checks on 4a25ddc2 (2026-12-29, 07:37 to 13:42, both databases; page checks on SQLite, against the copy without the storage key)

The round, SQLite and Postgres: specs 15 passed, 3 skipped by themselves; scenarios 9 of 9; features 15 of 15; the tools nothing apart but `form-checks` (16 of 17, M59, both) and `list-links` (54 of 56 on Postgres, M62; 56 on SQLite).

| Page | Signed out, administrator, member (28 December) | iPhone (WebKit) |
| --- | --- | --- |
| `/contacts/319/notes/189` | 3, 108, 105 (3, 114, 110) | **not run** |
| `/set-password` | 5, 35, 25 (the same) | **not run** |
| `/companies/52/show/contacts` | 3, 83, 82 (3, 74, 79) | **not run** |
| `/companies/52/show/deals` | 3, 9, 8 (the same) | **not run** |
| `/tasks` | 3, 11, 10 (3, 10, 9) | **not run** |
| `/changelog` | 3, 4, 4 (the same) | **not run** |

| Findings | What the original does | The port did | |
| --- | --- | --- | --- |
| 14 on the company's contacts, administrator and member, 1 on the note's page | a button keeps its colour as its menu opens | the layer that catches a press outside lay over the whole page, its own button too, for the one picture before the menu was placed; the button lost its hover. On 0.29.0 the browser began no fade in it, on 0.30.0 it does | mended in all 19 pop-ups with such a layer: it takes the pointer once it is placed (`placePopup` in `lib/popups.ts`); compared step by step with the original |
| 1 more on `/tasks` | the first press of "Search" on a slowed phone: 102 ms | 168 ms | known, open |

On the build with this mend (SQLite, 13:50 to 14:23): `popup-places` 46, `popup-keys`, `presses`, `choices`, `list-options`, `board-menu`, `deal-dialogs`, `contact-show`, `company-tabs`, `task-saves`, `forms`, `open-while`, `quiet`, `settings-form`: nothing apart. Page changes, nine runs a build in turn against 1549eaa9, load 2 to 4: after a pause 44 and 47 ms, at once 48 and 47, a deal's dialog 25 and 18, at once 38 and 32, a contact's page 33 and 37, a company's 31 and 30, a search 42 and 38. The page checks were not run again on it yet.

Mended next (build of 14:36, SQLite), from the findings of `/contacts/319/notes/189`:

| Findings | What the original does | The port did | |
| --- | --- | --- | --- |
| 16, administrator | "Change" and "Merge with another contact" have one layer under the dimmed one | had two (one written out, one from `lib/popups.ts`), so the check compared other layers; "Edit" of a task the same | mended |
| (not found by the check) | Tab on the button of an open picker goes into it, the next one leaves and closes it; Shift+Tab goes back and closes it | did so only for one left by Shift+Tab; else the focus went to an element nobody sees | mended, 12 cases the same (a contact's company, the merge dialog, the currency) |
| (not found by the check) | the status list beside a contact is named by what is chosen | named by a label that is not there, so without a name | mended |
| 1 | ArrowDown on "Company" with its list open "changes the dialog, the page" | nothing | focus, list and scrolling are the same on both sides by hand; left |
| 4 on "button #3" | an e-mail's remove button | a phone number's: the check counts the user menu's hidden initial as a name | a fault of the check, known |

Tools on it: `popup-places` 46, `popup-keys`, `dialog-keys`, `presses`, `choices`, `list-options`, `contact-show`, `deal-dialogs`, `task-saves`, `forms`, `settings-form`, `open-while`, `quiet`, `board-menu`, `notices`: nothing apart; `form-checks` 16 of 17 (M59). Page changes as before (load 3 to 5): after a pause 47 and 46 ms, at once 48 and 48, a deal's dialog 21 and 14, at once 34 and 30, a contact's page 31 and 31, a company's 32 and 31, a search 28 and 29.

The two pages again on the build with these mends (61fb8ada, 29 December, 15:18 to 16:54, SQLite, without the iPhone, load 4): `/contacts/319/notes/189` 3, 83, 78 (3, 108, 105 before), `/companies/52/show/contacts` 3, 66, 65 (3, 83, 82 before). Nothing new in either. On the company's contacts 50 of the 66 are one cause: the port asks its own server for the sorted lines, the original its database host, which the check does not list. On the note's page 13 of the 83 name another part of the page as changed, and 21 are the same request sent to another address.

**The full check** takes the pages of `deploy/atomic-crm/targets.json`: every page in scope once. `check --all` would take 79: 48 of them are other contacts, companies and deals the lists link to, the same pages with other data, and `/import` and `/oauth/consent`, which are out of scope; it lacks `/access-denied`, `/auth-callback` and a company's two tabs, which are added. `/manifest.json` and `/robots.txt` are compared as files. Without the iPhone (**not run**) and without page load, which is measured by itself afterwards.

### The full check on both databases (iteration 47: 2026-12-29 16:58 to 2026-12-31 00:03, build of 61fb8ada, against the copy without the storage key)

Every page of `deploy/atomic-crm/targets.json`, signed out, as administrator and as member; two pages at once, load 3 to 5. Postgres took 10 h 34 min. SQLite took 20 h 31 min, 10 h 52 min of them stopped from outside (30 December, 09:08 to 20:00: the machine was needed). **iPhone: not run. Page load: not run.**

| | Signed out | Administrator | Member |
| --- | --- | --- | --- |
| Postgres | 285 | 1451 | 1186 |
| SQLite | 255 | 1454 | 1148; `/` and `/companies` **not finished** (the stop ran them into their limit of four hours) |

54 of the 174 pairs of an address and a role have no finding, on each database: the two files, and the addresses with a slash at the end, most of them once signed in. **No page is green.** What only one of the databases shows is single first presses and single filters of `/contacts`, others in each run; no fault belongs to one database.

The pages by themselves are as in their own checks. New is the stage that compares a page reached by a link with the same page loaded afresh, which those left out: 454 findings on Postgres, 423 on SQLite.

| Findings (Postgres, SQLite) | What it is | |
| --- | --- | --- |
| 362, 326 | an empty `<template>` and `<script>` the server's page still holds, Markless's table of addresses on `body`, an empty `style` on `body` | marks, nothing to see; for the checker |
| 21, 21 | single pictures of their own while `/set-password`, `/auth-callback` or a form is put in place | open; the check adds the link to the first two itself |
| 16, 16 | Back from a company's tab "stays there" | the check's: it presses "Activity", which opens another address, and then goes back once. By hand Back leads to the dashboard, from five pages |
| 16, 15 | a few hundred pixels of a deal's dialog, the edge after the theme was changed | where the focus is, and the theme, are the same as in the original by address and by a link (8 steps by hand); not looked at further |
| 15, 15 | an empty `value` on a hidden checkbox | not seen and not sent |
| 10, 16 | a link not followed or not pressed | signed out it leads to `/login`; behind a deal's dialog it is covered |
| 4, 4 | another picture to be cropped | the check's stand-in for a picture is drawn from its address, which has the time in it |
| 10, 10 | a link's colour under the pointer (4), a mark on a link asked for ahead (4), a file `/companies` runs only when loaded afresh (2) | nothing to see |

**A fault found: a contact's tags come a picture later than its row** after a filter on `/contacts`, so the rows below move down by 9 px. The original draws both at once. See below.

**The late tags, by hand** (SQLite, six filters pressed on and off three times, each picture read): in 23 of 36 presses the tags came a picture after their rows, for about 16 ms with 0 to 7 of the 15 to 38 tags; in the original in 0 of 36. All of it is there about 50 ms after the press. A list inside a row the browser builds is drawn a task after the row: a fault of Markless, M63 below.

Mended after the full check (build of 31 December, 00:07, SQLite):

| What the original does | The port did | |
| --- | --- | --- |
| a task's menu goes with its row as "Delete" is pressed: the row, the menu and the message change together, 45 ms after the press | the menu faded for another 115 ms | mended, all together after 26 to 40 ms (`goWithHolder` in `lib/popups.ts`) |
| the menu of a company's contacts shows the directions to choose from next as it fades, and is as wide as they need | faded as it was | mended, the same in all six steps, picture by picture (`turnSortMenu` in `lib/behaviors.ts`) |

Tools on it (00:14 to 00:43, load 3 to 4): `popup-places` 46, `popup-keys`, `presses`, `choices`, `company-tabs` (50 steps), `task-saves`, `contact-show`, `quiet`, `notices`, `forms`, `open-while`, `deletes` 11 of 11: nothing apart. Page changes, nine runs a build in turn against 61fb8ada: after a pause 46 and 46 ms, at once 47 and 46, a deal's dialog 15 and 15, at once 33 and 32, a contact's page 30 and 32, a company's 32 and 34, a search 32 and 28.

**The whole round on this build** (3416ed95, 31 December, about 01:10 to 03:17, load about 3 at its end), SQLite and Postgres alike: the original's specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15 of 15; `popup-places` 46; `board-filters` 14 of 14, `board-drag` 74 of 74, `deletes` 11 of 11, `exports` 7 of 7; the 30 tools after them nothing apart, but `form-checks` 16 of 17 (M59, not in 0.30.0). The six tools that say only their sum (`contact-show`, `notices`, `board-menu`, `dashboard`, `deal-dialogs`, `company-tabs`) were counted as "0 ok" by `round.sh`; their own words are "0 apart" on both, and the round now prints those.

**`/` and `/companies` again on SQLite** (same build, 03:17 to 05:03, the two pages alone, no iPhone, no page load), both now finished for the member too. The link stage has fewer places to go to with two pages than with all, so these counts do not compare with the table above:

| | Signed out | Administrator | Member |
| --- | --- | --- | --- |
| `/` | 5 | 128 | 86 |
| `/companies` | 7 | 66 | 66 |

Not seen in the full check on these pages: the first press on a sector, "Consumer Discretionary", took 106 ms against 85 (as member; it waits for the filtered list); the link "Contacts" on a slowed phone 161 ms against 118 as administrator, 148 against 117 as member; a strip of 7 by 521 px at the right edge of `/companies` after the theme was changed on the way. All three are open. The first two are of a kind known from other pages.

### Markless 0.30.0 (2026-12-28)

From npm, 27 December. No line of the app changed for it; types clean; `npm install` over the old packages stopped at `@markless/oxc` ("refusing to replace unowned package slot(s)") and said what to do: `node_modules` removed, installed again. It does not have the fixes of M59 (#2245) and M60 (#2292), which were merged after it, so `form-checks` stays at 16 of 17. The fault M62 is still there too; its fix (#2379) was merged after it, on 28 December.

### Markless 0.29.0 (2026-12-27)

From npm, with the tools its new apps have (`vite-plus` 1.12.0, Vite 8.4.5). No line of the app changed; types clean. The nine desktop pages run 2 to 5 % less JavaScript and fetch 2 to 4 % less. The 18 tools of the last section: nothing apart (12:45 to 13:20; `form-checks` 16 of 17, M59). Page changes, 0.28.0 and 0.29.0 in turn, nine runs each (13:20 to 13:28, load 16 to 27): after a pause 47 and 44 ms, at once 47 and 47. Of the limitations below, 0.29.0 has the fix of M56.

### Where the next page of `/companies` spends its time (2026-12-25: first by reading, then measured)

126 ms on the build with Markless's `main`, 94 on the one before, 33 in the original. The filter "2-9 employees" on the same page goes the same way and takes 58: it brings 10 cards with 30 avatars of people, the next page 25 with 65 (counted in the seed). So most of the time grows with the cards, on the server and in the browser together. How it is divided is not known until it is measured.

- **Each card is rendered as components in the browser.** With a component in it (`Avatar`, `HandshakeIcon`) a row is no template: Markless renders each card whole, reads the markup and registers it, then does the same for each avatar of a person (65), one after the other. The build before put the server's finished markup in (`lib/list-ahead.ts`) and did this afterwards; that is the likely difference between 94 and 126.
- **The server draws the whole page and sends only its values** (`renderPageValues` in Markless: a first pass that starts the reads, then the page to its end, with what it needs to wake up; the markup is thrown away).
- **The server reads all of 257 contacts**, every column with their tags and a count of tasks each, for three avatars and a "+n" a card. The original shows its cards first and asks for these afterwards.
- **The page's code for changing in place starts with the press.** Markless starts it when the pointer rests on a link to another query, but the pager's links are `href="#"`, as the original's. Every list has this; how much it costs is open.

**Measured after the round (21:28 to 21:32, load average 4 to 6), nine runs each in turn, the middle one, ms.** Mended: the card is markup only, which the compiler makes a template of, and the contacts are read with five columns.

| | original | before | with the two mends |
| --- | --- | --- | --- |
| companies, next page | 40 | 64 | 43 |
| companies, "2-9 employees" | 45 | 40 | 38 |
| contacts, next page | 37 | 46 | 47 |
| contacts, "Cold" | 47 | 44 | 44 |
| typed in Search, contacts and companies (most of it the wait before a search is sent) | 546, 546 | 550, 541 | 544, 537 |

The machine was quieter than for the 126 above; only numbers of one table can be compared. How the 21 ms divide between the two mends was not measured. The change in Markless (a request for values draws the whole page) is not needed for this page. Changing from page to page is as before: 44 to 46 ms after a pause and 46 to 47 at once, with the mends 44 to 47 and 45 to 48 (three runs each in turn). The next page of the contacts was the list left behind the original: its rows held two components each.

**The contacts' rows as markup only (22:52 to 22:58, load average 3 to 4), eleven runs each in turn, the middle one, ms:**

| | original | before | after |
| --- | --- | --- | --- |
| contacts, next page | 40 | 50 | 40 |
| companies, next page (the same code in both builds) | 38 | 41 | 43 |
| contacts, "Cold" | 47 | 44 | 50 |
| companies, "2-9 employees" (the same code in both builds) | 46 | 43 | 44 |

On a busy machine (load average 28 to 39) the contacts' next page took 57, 71 before and 41 in the original.

### Content that came in more than one step (2026-12-22, owner: "content arriving late in pieces")

`tools/feel.mjs --steps` (and `--phone`) records, frame by frame, each time the text, the number of elements or the height of what
opened changes after it first shows, on both sides, with 100 ms added to every request: 63 steps of the desktop, 14 pages opened by their
address, 24 on the phone. The deals' dialogs are being changed on `preview/atomic-crm` and are only listed here.

| Where | What came late | Original | |
| --- | --- | --- | --- |
| every page opened by its address | the text's font, about 220 ms after the page: all text drawn again, the page 20 to 735 px longer | no | mended: the font is asked for with the page (`document.tsrx`) |
| the dashboard | the revenue chart, 435 ms after the rest, and gone for a frame or two at every redraw (a task ticked, postponed or deleted) | drawn once | mended: the server draws it, at the width it had last (`components/dashboard/deals-chart.tsrx`), the same markup element for element |
| `/settings` | the line under the last row of five lists: the page 5 px shorter after 0.7 s, and for a frame at every save | no | mended: the server leaves it out |
| `/profile`, Edit | both versions at once for 18 ms | no | mended (above) |
| a note with Markdown in it (contact, note page) | its text with the marks first, then as HTML, 25 to 160 ms later: "# Plan - **call** them", 92 px, then 187 px | no | mended for what most notes have (paragraphs, headings, lists, bold, italic, code, quotes, links): the page draws them itself (`lib/note-blocks.ts`, `components/note-blocks.tsrx`). **Open** for tables, lists in lists, pictures and HTML, and in a deal's notes, which wait for the live-speed worker |
| **a deal** opened again from the board | its heading (29 elements), the rest 120 ms later (267) | all at once when seen before, else in 3 steps | the live-speed worker's |
| **New Deal** | heading and frame, the fields 10 to 20 ms later | all at once | the live-speed worker's |
| pictures of people and companies | the initials, then the picture, about 100 ms later the first time | the same | as the original |
| a contact opened, tabs, page numbers, filters | the press at once, the new content in one step after | in 2 to 9 steps | fewer than the original |

**Notes with Markdown.** No note in the demo data has any, so nothing had shown it. Markless writes no raw HTML into a page. Putting the
server's HTML in place from the document's head was tried: Markless finds its elements by their order in the page and counts them only after
the first paint, so anything put in before makes it fail (M44). So a note is sent as data and drawn with elements of the page's own;
`test/note-blocks.test.ts` compares that with what the original's `marked` writes, and checks that an address that runs a script, a file's
address and any HTML are left to the browser and `dompurify`. Each piece of plain text stands in a `<span>` there, one element more than in the original.

### Page changes got slower for a while (2026-12-22, found by the Cloudflare worker)

After `835d8a68` and `df6dd0b9` its `speed.mjs` measured 169 to 282 ms for a page change after a pause, where it had been 88. Every page of
the board asked for all of the board's data again as it woke: seven requests more on each, which compete with the pages fetched ahead
where one process answers everything. One prop did it: `behind={path !== '/deals'}`, now `path={path}` with the comparison inside (M42).
Counted with `tools/asks.mjs` on two builds that differ in nothing else: **126 requests with it, in 7 of 19 steps for data the page came
with; 77 without it, in none.** A header tab is also fetched ahead only after the pointer has rested on it, and only where the list's
remembered address is not the link's own.

`tools/speed-here.sh` (the worker's script, no outside host asked, three runs), the page changes only:

| Build | after a pause | at once | requests |
| --- | --- | --- | --- |
| `835d8a68`, on this machine | 43 to 47 ms | 49 to 55 ms | 57 to 58 |
| this one, on this machine | 43 to 49 ms | 49 to 55 ms | 35 to 37 |

On this machine the time was never slower, also in the local Workers mode, so **the worker's own measurement has to say whether its 88 ms are back**; what is
shown here is that the seven requests are gone. From now on both tools run before every commit.

### Left out on purpose

Out of scope (Scope section, owner 2026-12-20). A control that does nothing is worse than a red check, so these are not
drawn, and the check reports them missing:

- **Import CSV** on `/contacts`, `/companies`, `/deals`, and **Import from JSON** (`/import`) in the user menu.
- **Import data** in the dashboard's first-steps card is drawn, because the original's `onboarding.spec.ts` looks for it;
  it says "Importing data is not part of this version".
- **Attachments**: the drop zone in the note forms and "Attach document" on phones.
- **The choice of language** on `/profile` and in the phone's settings (translations; taken out 2026-12-24): "Français" was chosen and the
  page stayed English. The original shows no choice either where it has one language.

## What keeps the dashboard red (admin, build ca3b6b31, 340 failures)

Counted by a script from the first words of each failure, so the groups are approximate. "Proposed" is for the owner.

| Failures | Cause | |
| --- | --- | --- |
| 106 | the port drew menus and dialogs where they stand in the page and showed or hid them; the original adds them to the page only while they are open | **being removed, not proposed** (owner, 2026-12-21): all menus, popovers and dialogs are mounted when they open since 1dd30319; see "What is still hidden instead of absent". To be counted again on that build |
| 36 | list separators at 16 px where the original computes 17 px | not explained yet |
| 28 | Markless's own "Updating", "Updated" status after a save | gone since ac7d6287 (`aria-live="off"` on the page's root) |
| 26 | the user menu without "Import from JSON" (out of scope) | proposed |
| 24 | motion | to look at again on a build with the popup fixes |
| 14 | other browser requests: the pages come rendered | proposed (brief) |
| 11 | first interaction about 220 ms against 20 to 70 ms, and navigation on a slow phone: Markless fetches a handler's code when it is first used | to work on |
| 9 | places of controls in the task column | to look at |
| 8 | focus lost after a save | to look at, may be M24 |
| 2 | browser storage, `/config.js` | proposed |
| 1 | JavaScript run at load: 1.32 MB against 0.84 MB | to work on |
| 75 | other | to go through |

## Who may write what (2026-12-21)

Every route of the port that writes, against the original's rules: `supabase/schemas/05_policies.sql` (row-level
security), `06_grants.sql`, `07_storage.sql`, `08_search.sql`, `functions/{users,merge_contacts,update_password}` and
`functions/_shared/authentication.ts`. The port's rule for records is in one place, `tableFor` in `server/write.ts`.
Tests: `test/access.test.ts` calls the routes as an administrator, a member, a disabled user and a visitor
(`npx vp test run`; `TEST_DATABASE_URL` for Postgres).

| Write | Original | Port |
| --- | --- | --- |
| `companies`, `contacts`, `deals`, `tags`, `tasks`, `contact_notes`, `deal_notes`, `favicons_excluded_domains`: insert, update, delete | any signed-in user | same |
| `configuration`: insert, update | administrator | same. **Was wrong:** insert was open to every signed-in user |
| `configuration`: delete | no one (no policy: nothing is deleted) | refused for everyone, 403. **Was wrong:** any signed-in user could delete it, and with the insert replace it |
| `sales`: insert, update, delete | no one directly | refused, 403 |
| views (`contacts_summary`, `companies_summary`, `activity_log`, `init_state`) | not writable (joins and counts) | refused, 400. **Was wrong:** the two summaries wrote through to their tables, with the same rights as the tables |
| `users`, `sessions`, `auth_tokens`, `files`, `sent_emails`, `sale_emails` | not in the API | 404 |
| an update or a delete with no filter | not compared (PostgREST settings) | refused, 400 |
| `users` function, POST (create a user) | administrator, else 401 | same |
| `users` function, PATCH | one's own, or any as an administrator; `administrator` and `disabled` only as an administrator | same |
| `merge_contacts`, `update_password` | any signed-in user | same |
| sign-up | the first user only (`handle_new_user`) | same |
| sign-in, sign-out, recovery email, set password with an emailed token | open | same |
| file upload | any signed-in user, any type | any signed-in user, **raster pictures only**, see below |
| file delete | any signed-in user | no such route |
| a disabled user | keeps its session until the token expires | refused at once, on every route (listed as a difference) |
| `/api/e2e/*` | (the Supabase admin key) | 404 unless the server runs with `ATOMIC_E2E=1` |

**Files.** Upload takes PNG, JPEG, GIF and WebP, judged from the bytes; the sender's type and file name are not used; SVG and
all else is refused (415). Files are served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox;
default-src 'none'`; the type is read off the bytes again, and what is not a picture comes as a download. Before, a
member could store an SVG with a script and have it served as one.

**Also found and fixed in the server code**

- Links in reset and invitation emails were built on the host the request named. They now need `PUBLIC_ORIGIN`, except on
  this machine.
- On SQLite, writes made while another request's transaction was open were part of it, and lost if it failed, after
  their sender had been told they were saved. Writes and transactions now queue (`server/db.ts`, `test/transactions.test.ts`).

**Before any deployment:** set `PUBLIC_ORIGIN`; never set `ATOMIC_E2E` (it opens an endpoint that empties the database);
emails are only stored and logged, links included, so a mailer is needed and that log line must go. Sign-in and recovery
have no rate limit (GoTrue's has).

### What is still hidden instead of absent (2026-12-22, build 4837931e)

68 elements keep `hidden={...}`; the original leaves them out of the page.

| Elements | Why | Where |
| --- | --- | --- |
| 24 | refused by the build (`MARKLESS_BRANCH_ARM_UPDATE_UNSUPPORTED`): the test is decided by a prop the caller fills from page data, and the content holds a component or rows. Draft PR #1802 in compiled-run/markless lifts it | `companies/company-aside` 4, `mobile/company-show` 5, `companies/company-show`, `deals/deal-show`, `dashboard/hot-contacts`, `dashboard/stepper` 2, `pagination` 2, `note-item` 2, `mobile/contact-show`, `mobile/contacts-list`, `layout` 2 (the user menu's Users and Settings), `contacts/contact-details` 2 (gender, LinkedIn) |
| 25 | parts of a list row the build says cannot change after the load (`MARKLESS_ROW_BRANCH_FLIP_UNSUPPORTED`, or `MARKLESS_KEYED_REPEAT_ROW_MINT_UNSUPPORTED`): as `@if`s they would go on showing the old state after a save | `deals/board` 4, `tasks-by-due-date` 5, `pages/companies/index` 6, `pages/contacts/index` 4, `companies/company-show` 2, `mobile/contacts-list` 2, `pages/sales/index` 2 |
| 7 | the row itself (a row must be one element) | the fixed rows for emails, phones, links, secondary emails and settings lists; the board's managers that do not match what is typed; a task group without tasks |
| 5 | small marks added on 2026-12-22, hidden rather than absent in rows the browser draws | the tick of a select's chosen option (2), a phone type "Other", the copy button's check mark, the dot of an empty status |
| 7 | build clean and fail at run time | `image-editor` 4 (M26), `merge-dialog-body` (M29), `pages/settings` "No tags yet" (M30), the phone's note page (M31) |

## Iterations

| # | Time | Green (Postgres) | Green (SQLite) | What the check caught, and what changed |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-21 11:53, 7 min | not run | 0 of 3 (`/sales`: anonymous red, admin and member not checked) | `local.sh` and `check.sh`, `--route /sales`, both roles. Red: anonymous access (the original's shell answers 200 and redirects in the browser; the port 302s) and the cookies and storage keys of signing in (all in "Accepted differences", proposed). Admin and member stopped at `page.screenshot: Timeout 30000ms` (an infrastructure failure: load average over 30 on the shared machine). |
| 2 | 2026-12-21 12:15 | not run | stopped | The first whole run; stopped after a few minutes because `local.sh stop` (run for a dev restart) also stopped the check's server. `stop` now leaves a running check alone. |
| 3 | 2026-12-21 12:20, 33 min | not run | stopped, 20 admin routes judged, 0 green | Most routes stopped with "Execution context was destroyed": the boot script reloaded the document when the check resized the page. |
| 4 | 2026-12-21 13:33, 45 min | not run | stopped after the anonymous pass and one signed-in route, `/` as admin: 517 failures | The first signed-in page judged to its end. Mostly shared causes, so the run was stopped to fix them before the other routes. The check ran without `--server-clock` (now in `local.sh`), so the port drew the real date. Port defects found and fixed: dates in the server's time zone; the dashboard's "Create task" button did nothing (wrong event name) and its dialog had no Contact picker; the phone activity log linked to desktop pages; menus and selects did not answer the arrow keys, Home, End or letters; a save reloaded the document; the layout did not follow a resize. Still red: closing animations, first-save update (M24), script weight, spacing in the activity and task columns. |
| 5 | 2026-12-21 14:33, stopped after 55 min | not run | `/` only, build 4ba4e0e5: anonymous red (the redirect), admin 447 failures (was 517), member not reached | The dates, zones and phone layout are right now: text differences 68 to 7. No route stopped part way. Left: the chart's month labels, the menus' names and highlighted item, closing animations (fixed after this build), JavaScript weight and first-interaction time, network (server-rendered). |
| 6 | 2026-12-21 15:36, stopped after the admin result | not run | `/` only, build bce30c73: admin 423 failures | From iteration 5's list, fixed after this build: the chart (one band per month name, as nivo; the amount on pointing at a bar; stage labels and currency from the settings), menus (highlighted item, pressed trigger, names), scroll lock, the page behind a dialog hidden from assistive technology. After it, also: page 16 px too tall (closed dialogs took a gap), blocks hidden instead of not drawn, menus' origin animated on opening. Found by reading its list, not by it: Ctrl+K and Cmd+K, the arrow keys and Enter in every search list, and "Recently viewed" in the search dialog were missing; added. |
| 7 | 2026-12-21 16:28, stopped after the admin result | not run | `/` only, build f9a400ae: admin 370 failures, 2 of them text (Markless's own "Updated" status) | Fixed from its list: the space bar did nothing on a checkbox or a switch; an invalid form showed no message; the chart drew both of two months with one name (nivo draws the first); the theme menu locked the scroll; the pickers' popups had no animation and another search field. Found while fixing: leaving the page while a delete could be undone lost the delete without a word (the browser now asks, as ra-core does), and messages came back after a page load. Left: items that follow from the parts left out (the user menu without "Import from JSON"), popups drawn in the page's place rather than at the end of the body, network, script weight, first-interaction time. |
| 8 | 2026-12-21 17:20, stopped after the admin result | not run | `/` only, build ca3b6b31: admin 340 failures | `tools/click-all.mjs` (every control clicked, 514 on desktop, 53 on a phone) found what the check of one page could not: adding and removing emails and phones on a contact, and rows in the settings' lists, did nothing or failed; the phone's filter sheet reopened on every load. Fixed. |
| 9 | 2026-12-21 19:05, `tools/popup-places.mjs` | not run | 16 of 45 popups away from their trigger, now 0 | From iteration 8's list, "not aligned (-1147 px across)": menus opened at the left edge the first time (measured while still as wide as their container). |
| 10 | 2026-12-21 19:53, stopped at 21:39 | not run | nine pages, one check each, build 57230cc9, `--touch android` | WebKit stopped starting on this machine at about 19:40 (its process waits for macOS to say it has launched; Chromium starts). Until it does, the pages are checked without the iPhone taps, which are owed for every page. Stopped with one user on one page done (`/contacts`, member, red): it tested the build from before the `@if` work, and the navigation timing alone took about 43 minutes a page and kept starting WebKit. |
| 11 | 2026-12-21 18:00 to 21:52, by the original's specs and the port's own tools after each family | specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15 of 15 | the same | Hidden markup turned into `@if`, commits 1351e9bf (12 menus), c3c61fa8 (6 pickers and selects), 1dd30319 (6 dialogs), be10ed0c (required lines, edit states, tabs), b5ff3ac5 (sections decided by page data), a13317d6 (parts of rows): 24 popups and 164 other elements. Two faults were pushed and repaired in the next commit: selects with a composed id opened away from their trigger (c3c61fa8, repaired in 1dd30319), and a tag in the settings could not be edited (be10ed0c, repaired in b5ff3ac5). New tools: `choices.mjs`, `forms.mjs`, `sweep.mjs`; `popup-places.mjs` now reports a popup it cannot open or Escape does not close. |
| 12 | 2026-12-21 21:39, stopped at 22:07 | not run | nothing judged | Stopped for migrator problem 7: what it would have compared after a click was the original's error message. |
| 13 | 2026-12-21 22:07, stopped at 23:08 | not run | `/contacts`, `/`, `/companies`, `/deals`, one check each, build a13317d6, `--touch android --no-nav-timing`, with the fix for problem 7 | `/contacts` as an administrator judged: 512 failures, none of them the original failing to fetch (problem 7). From iteration 10's one result (`/contacts` as a member, 515 failures), fixed after this build: the contacts, companies and users lists searched only on Enter, now while one types, with "Clear search"; the header's refresh button did nothing; four menus had no name; the rows-per-page select did not open on its value; two Create links had the wrong style; the user's button showed two initials for one. The navigation timing is owed once at the end with its Chromium and Firefox cells; the iPhone parts are owed for every page. |
| 14 | 2026-12-21 22:25 to 2026-12-22 00:20, `tools/compare.mjs` | specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15 of 15 | the same | A quick comparison of both sides, page by page: the accessibility tree and the place and style of every visible element (it clicks nothing, and is not the check). Before: 7 of 7 phone pages and 13 of 18 desktop pages differed. After: every phone page and every desktop page is equal but for what is left out on purpose (Import CSV, attachments), "+N" avatars 2 px wider on `/companies`, and a label's box inside the company field. What it led to is in "Found by comparing page by page". |
| 15 | 2026-12-21 23:08, stopped 2026-12-22 00:25 | not run | nothing judged | `/` first, build 4325901e. Stopped to test the build with iteration 14's changes. |
| 16 | 2026-12-22 00:27, stopped at 01:05 | not run | ten pages, one check each, build 4837931e, `--touch android --no-nav-timing` Nothing judged; stopped for the build with tooltips and first-use pages. |
| 17 | 2026-12-22 01:06, stopped at 01:52 | not run | the same ten pages, build 65bd5c64, `--touch android --no-nav-timing` Nothing judged; stopped for iteration 18's changes. |
| 18 | 2026-12-22 01:10 to 01:50, `tools/compare.mjs --open` | specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15 of 15 | the same | The same comparison of 41 menus, dialogs and pickers opened on a desktop and 16 on a phone. What is left is out of scope (Import, attachments), or small: "Create new tag" is one element where the original nests a button in a menu item, the first manager in the board's filter is not highlighted, and a phone's name field in the settings has a name for screen readers that the original's has not. |
| 19 | 2026-12-22 01:55, stopped at 02:59 | not run | the same ten pages, build c0131df1, `--touch android --no-nav-timing` | `/contacts` as admin: 436 failures, the first page judged after migrator problem 7. 99 of them show tags the check itself had saved on the port only (problem 8), 57 are the Import CSV left out. Real and mended in iteration 20: a trigger pressed again while its menu is open (covered by the backdrop; Base UI cuts it out), no opening animation on the list sorts, rows per page and selects, the board's Add filter 128 px wide instead of 224, the rows-per-page trigger moving 8 px as its list opened, ArrowUp on a select, `+` for a space in a list's address, a list's link naming its filter once pressed, the focus in the tag dialog. |
| 20 | 2026-12-22 03:00, stopped at 03:56 | specs 15 passed, 3 skipped by the specs, both databases; scenarios 9 of 9; features 15 of 15 | `/contacts` as admin, build e211db9f, with `--hold-writes` | 353 failures, none of them the check's own tags any more. 14 name Import CSV; about 200 more follow from its absence: what stands left of it is 130 px further right, so a menu does not open "at the same place" (the check then lists the trigger's own attributes as well). Mended: see "Found by comparing page by page" (Select all, deletions at once, the keys on an open trigger, rows per page, focus). |
| 21 | 2026-12-22 03:57, stopped at 04:50 | not run | `/` as admin, build 7109d631 | 257 failures, judged at 04:29 (read by kind, not counted by cause): "main" and "banner" named as changed because pop-ups are drawn in place (M34); Markless's own "Updated" announcement, now off (`aria-live="off"` on the page's root); "Load more" and "Clear value", mended. |
| 22 | 2026-12-22 04:05 to 04:47, `tools/click-both.mjs` | specs 15 passed, 3 skipped by the specs, both databases; scenarios 9 of 9; features 15 of 15; board filters 14, deletions 11, exports 7, all equal | every control of 13 pages and 5 phone pages used once on both sides, then every control that showed, writes stopped, on SQLite | 724 uses, one to two minutes a page. It found the nine rows from "Load more" to "A pick in the board's manager". Left: what the owner left out; a save shown at once in the original and after the answer here; names in the recent searches; small things of focus. |
| 23 | 2026-12-22 04:51, stopped at 05:53 | specs 15 passed, 3 skipped by the specs, both databases; scenarios 9 of 9, features 15 of 15, board filters 14, deletions 11, exports 7, forms 47 | `/` as admin, build ac7d6287, against the original with the left-out controls hidden (`LEFT_OUT_HIDDEN=1`) | 261 failures, counted by a script: 142 name another region as changed (the header's spinner and the markers beside an open menu's trigger, which the port did not have; dialogs drawn in place), 27 a closing pop-up that is a copy (M34), 23 motion, 16 the chart, 12 requests the rendered page does not make, 12 focus and state probes, 11 code fetched at the first use, 10 ra-core's keys and `/config.js`, 8 other. Mended: the spinner, the two header menus drawn in the header, the chart, the address after a failed redraw. `rendered`, `data`, `seo`, `i18n`, `http` and `auth` pass. |
| 24 | 2026-12-22 05:53, stopped at 06:54 | the same | the ten pages, `/` last, admin only, left-out controls hidden, without the slow-network and load lanes (they try WebKit, which does not start here) | `/contacts/17/show`: 280 failures, about 100 of them only the words "attach files, or" (now taken out of the copy with the left-out controls hidden). Mended: see "The field of a new note grows". `http`, `auth`, `seo`, `i18n`, `data` pass. |
| 25 | 2026-12-22 06:18, SQLite, the port's source on Markless 0.25.0 with the three fixes (M30, M31, M33) built in `/private/tmp/acrm-fixed` | specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15 of 15; board filters 14, deletions 11, popups 45 | not run | The fixes change nothing the port relies on. The port itself stays on the released 0.25.0. |
| 26 | 2026-12-22 06:54, running | specs 15 passed, 3 skipped by the specs; the whole of `tools/round.sh`, both databases | the same ten pages, the dashboard and a contact last | `/deals` 305 failures (judged 07:35), `/companies` 360 (08:48; about 150 of them name `RaStoreCRM.contacts.selectedIds.storeKeys`, proposed for acceptance): what was the port's own is mended, see iteration 28; most of the rest is M34 |
| 27 | 2026-12-22 07:33, SQLite, as iteration 25 with the fourth fix too (M29 and M36) | specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15, forms 47, board filters 14, deletions 11, popups 45 | not run | As on the released version. |
| 28 | 2026-12-22 08:24, both databases, after the changes from the first page of iteration 26 ("Found by the check of `/deals`") | specs 15 passed, 3 skipped by the specs, both databases; scenarios 9 of 9; features 15, forms 47, board filters 14, deletions 11, exports 7, popups 45; new: 74 steps of dragging a card equal to the original's | as iteration 26, its pages from `/companies/52/show` on are checked with this build | |
| 29 | 2026-12-22 09:47, both databases, menus, lists and popovers at the end of `body` | specs 15 passed, 3 skipped by the specs, both databases; scenarios 9 of 9; features 15, forms 47, board filters 14, dragging 74, deletions 11, exports 7, popups 47 | iteration 26 goes on, each page with the build of its start: `/companies/52/show` 129 failures, `/tasks` 90, both without this | About 60 of the 129 and 70 of the 90 are what this iteration and the search dialog's place change |
| 30 | 2026-12-22 13:48, both databases, a card's moves saved without an event, seven requests less on every page of the board (M42) | specs 15 passed, 3 skipped by the specs, both databases; scenarios 9 of 9; features 15, popups 47, board filters 14, dragging 74, deletions 11, exports 7, 18 series of three moves; `asks.mjs` 77 requests, none twice; page changes 47 to 48 ms after a pause, 48 to 53 ms at once | no page check | |
| 31 | 2026-12-22 14:58, both databases, saves that answer at once, phone drawers and bar | as iteration 30, and rows 6, choices 17, forms 47, moves 108, saved forms 16; `round.sh` now says each tool's count: before, one that crashed or ended with an error in the page said nothing, and `choices` had ended with M43 in every round. `asks.mjs` 77 requests, none twice; page changes 42 to 49 ms after a pause, 49 to 65 ms at once with another project keeping the machine busy | no page check | |
| 32 | 2026-12-22 17:50, both databases, pages in one step, the chart from the server, `/profile`, selects | as iteration 31, rows now 9 and each compared; one failure seen once in five rounds, with other builds running on the machine: a save that failed was said twice (`tools/save-edits.mjs`). 96 slowed-down tries sent one request and said it once each, so it is not explained; one error object is now said once | run 27 (15:21 to 17:40, admin): thrown away, see checker problem 12 | |
| 33 | 2026-12-22 19:20, both databases, notes with Markdown, tasks and Back from the feel check, saves without a second reading | as iteration 32, and saved tasks 76, going back 10. On Postgres the deals' company filter failed once in the round and passed three times alone: a list opened while the page is on its way is closed when it lands (older than this, to be mended) | run 28 (admin) has judged no signed-in page yet | |
| 34 | 2026-12-22 21:09, both databases, what is typed or open while a page comes | as iteration 33, and `tools/typing.mjs` 17 and `tools/open-while.mjs` 10 on SQLite. On Postgres, with another project keeping the machine busy, `typing.mjs` failed in 3 of its 9 searches: the letters typed at the moment the results land go before the ones there (`nabelan` for `annabel`). Before this change letters were lost in every such search; to be mended next | run 28 stopped by hand: the port had moved on. It judged `/companies/52/show` 33 (129 before) and `/profile` 239 | |
| 35 | 2026-12-23 00:50, both databases, the full feel list, the preview's commits merged, selects over their triggers | specs 15 passed, 3 skipped by the specs, both databases; scenarios 9 of 9; features 15, popups 47 (by their words), board filters 14, dragging 74, deletions 11, exports 7, rows 9, choices 17, forms 47, moves 108, saved forms 16, saved tasks 76, going back 10 and 30, reopening 6, typing 17, open while a page comes 10, quick presses 22, answers 18, lists of options 28. The last changes (the selects' place, a company's account managers, signing out) were run with the first eight and choices, forms, saved forms, answers and options, not with all. Page changes 44 to 48 ms after a pause, 46 to 47 ms at once (before 43 to 48, 47 to 49); a deal's dialog complete 20 to 34 ms, a contact's page 27 to 35 ms; `asks.mjs` 130 requests with the pages asked for ahead, none for data a page came with | run 28 stopped, see iteration 34 | |
| 36 | 2026-12-23 01:35, both databases, the keyboard in menus, selects, pickers and dialogs | as iteration 35 but for the last part: choices 17, forms 47, saved forms 16, typing 17, open while a page comes 10, quick presses 22, keys in popups 24. The round in dialogs (`dialog-keys.mjs` 13) and the tabs' two attributes came after and were run on a trial build with SQLite, with forms, choices, quick presses and keys in popups | no page check | |
| 37 | 2026-12-23 04:30, the rewrite to the plain pattern, on `integration/ready-3` a0f3404f with drafts #1848 and #1849 (branch `port/atomic-crm-plain`) | SQLite: specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15, popups 47, board filters 14, dragging 74, exports 7, rows 9, choices 17, forms 47, moves 108, saved forms 16, saved tasks 76, going back 10 and 30, reopening 6, typing 17, open while a page comes 10, quick presses 22, answers 18, lists of options 31, keys in popups 24 and dialogs 13; deletions 10 of 11 (a deal's Undo), 11 of 11 after it was mended. Postgres: the same counts, but moves 106 of 108: of two moves by keyboard in quick succession the second read the board before the first was committed; moves now lock the board (test "many at once"), and the same deletion. `asks.mjs` 123 requests, none twice (137 on the build before); page changes 44 to 47 ms after a pause, 43 to 48 ms at once (45 to 48 and 45 to 49 before) | `/companies/52/show`, all roles, a build before this one: red, see "Found by the check of `/companies/52/show`" | |
| 38 | 2026-12-23 08:15, the rewrite, on Markless 36a33661a with #1849; merged into `port/atomic-crm` as 726e7854 | both databases: specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15; every tool of `round.sh` as in iteration 37, moves 108 on Postgres too, deletions 11, answers 20. Rounds before it: one red for drawers that outlived their page (mended), one for the late second press of Markless 833e7f149 | no page check | |
| 39 | 2026-12-23 11:12, a window that crosses 768 px and comes back, Refresh as a plain `navigate()`, on Markless `integration/ready-3` 992655eec; merged into `port/atomic-crm` as 21d70140 | both databases: every count as in iteration 38, and `tools/widths.mjs` 24. Page changes 43 to 48 ms after a pause, 45 to 48 ms at once | no page check | |
| 40 | 2026-12-23 14:20, the feel list's mends: styles before scripts, a fading dialog keeps the pointer, New Deal gives the focus back, the magnifier of the searches in popups, a form asked for ahead after 100 ms (build d142e81b) | both databases: every count as in iteration 39, but quick presses 26 and keys in dialogs 18 (new cases). One red in the round, on SQLite: "a company" deleted, 10 of 11, where the original had not come to its list after 1.2 s while other comparisons kept the machine busy; alone, 11 of 11 three times on each database. Page changes 44 to 50 ms after a pause, 43 to 49 ms at once (48 to 50 and 46 to 49 before) | no page check | |
| 41 | 2026-12-23 18:40, the mends from the check of `/companies/52/show`: the chosen tab pressed again does nothing, the theme's menu fades in its old colours, a stopped press leaves the page, a popup is styled once, what is asked ahead waits for the idle time (build f2f3dedd) | both databases: every count as in iteration 40, nothing red, and `tools/quiet.mjs` 4 (new; all four apart on the build before). Page changes 44 to 48 ms after a pause, 46 to 49 ms at once (before 41 to 49 and 44 to 48) | `/companies/52/show`, SQLite, on the build before these mends (ca8dec95), came to its end: signed out 9 failures, administrator 95, member 73 | sorted under "Found by the check of `/companies/52/show`"; check it again on this build |
| 42 | 2026-12-24 02:05, the mends from the check of `/profile` and the key beside Search (build 81a48be0), then a new row's focus as it is drawn | both databases: every count as in iteration 41, but `quiet.mjs` 6 (two new cases) and `my-profile.mjs` 12 (new). Two reds: `rows.mjs` on Postgres, a typed address lost, a defect of the port and mended (`focusRow`); and `list-options.mjs`, which compared the choice of a language, left out on purpose; it now compares with the original without what is left out. With both mended, on both databases, 03:52 to 04:31: specs, scenarios, features, the four comparisons and seven tools (`rows.mjs` 10 with its new case, `list-options.mjs` 30), nothing red; the other tools were not run again. Page changes, the build before and this one in turn, nine runs each, 03:44 to 03:52, load average 9 to 13: after a pause 43 to 49 ms (before 44 to 49), at once 41 to 48 ms (before 45 to 47), the middle one 46 each time | `/profile`, SQLite, on the build before (2f5dbf72 with the key beside Search): signed out 3, administrator 137, member 126 (stopped at its limit, 11 of 12 steps) | sorted under "Found by the check of `/profile`"; check it again on this build |
| 43 | 2026-12-24 21:12, the mends from the check of `/contacts`: the lists change in place, a press starts from the list last asked for, the menus stand after their buttons, the bar of ticked contacts before the pager; then what the first round found in them (build f0455ddb) | the first round (16:51 to 18:17, build 2c80d65e) had two reds, the same on both databases: a filter kept its mark (`forms.mjs`, mended here) and `/sales` threw at a search (`typing.mjs`, M51, a defect of Markless; `/sales` is as it was before). The whole round again, 19:44 to 21:12, both databases: every count as in iteration 42, and `list-presses.mjs` 30 (new), nothing red. Page changes, 404b3d46 and this build in turn, nine runs each: the middle one 47 and 45 ms after a pause, 46 and 46 ms at once, load average 10 to 27 | `/contacts`, SQLite, on the build before these mends (404b3d46): signed out 3, administrator 270, member 242 (stopped at its limit, 11 of 12 steps) | sorted under "Found by the check of `/contacts`"; check it again on this build |
| 44 | 2026-12-25 20:00 to 21:27, the port on Markless's `main` (main of 07:33 that day with #2013, #2014 and #2015, all three on `main` since; build 4d27d02c, kept local while the packages are) | both databases: every count as in iteration 43, nothing red: specs 15 passed, 3 skipped by the specs; scenarios 9 of 9; features 15 of 15. Load average 12 at the start, 9 at the end | no page check since | no page is green |
| 45 | 2026-12-25 21:28 to 22:16, the cards of `/companies` as markup only, their contacts read with five columns (on the build of iteration 44, local as well) | SQLite: `forms` 47, `list-presses` 30, `back` 10, `back-soon` 30, `list-options` 30, `typing` 17, `quiet` 6, `widths` 24, `presses` 26, as in the round; the cards' markup is the same as before, attribute for attribute, on load, after the next page and after a filter. The next page 43 ms, 64 before, 40 in the original. Load average 12 to 26. A first run of these tools counts for nothing: a server of the build before still held the port | no page check since | Postgres not run with these two mends |
| 46 | 2026-12-25 22:21 to 23:03, the rows of `/contacts` as markup only, the tick read from the page's own state (M12 no longer holds on Markless's `main`); the events `rowselect` and `rowset` and `components/row-checkbox.tsrx` are gone (local as well) | SQLite: ten tools as in the round (`forms` 47, `list-presses` 30, `back` 10, `back-soon` 30, `list-options` 30, `typing` 17, `presses` 26, `open-while` 10, `quiet` 6, `widths` 24), features 15, deletes 11 of 11, exports 7 of 7. Ticking compared with the original, 17 steps the same: with Shift, the space bar, on a next page, after a reload, a filter, "Select all", a contact and back; going back a page was not pressed on either side. The next page 40 ms, 50 before, 40 in the original. Page changes, three times three runs each in turn, load average 4 to 6: 41 to 47 ms after a pause and 43 to 48 at once, before 43 to 50 and 44 to 49 | no page check since | Postgres not run with these mends |

## Accepted differences

(Only the owner accepts.) Proposed, with the reason each needs no port:

With the owner since 2026-12-25, no answer yet: the browser storage key `selectedIds.storeKeys`, and the order of rows tied on a sort key. Until then the checks count both, each under its own heading.

| Check row | Old | New | Why it differs, and why it should stay |
| --- | --- | --- | --- |
| `http` redirect chain, `auth` access as anonymous (every page behind sign-in) | 200 (the one-page app's shell; the browser then goes to `/#/login`) | 302 to `/login` | The original has one HTML page and decides in the browser; the port renders on the server and must not render a signed-in page to a visitor. The visitor lands on the same login page either way. |
| `auth` cookie `atomic_session` after signing in | not set (the session is supabase-js's tokens in localStorage) | HttpOnly, SameSite=Lax session cookie | The server half replaces Supabase Auth; a server-rendered page needs the session in the request. HttpOnly keeps it from scripts, which the original's localStorage token was not. |
| `auth` cookie `atomic_mobile` | not set | `0` or `1` | The original picks its desktop or mobile admin from the viewport in the browser; the port renders on the server, which reads this cookie (LOG "Desktop and mobile"). |
| `auth` cookie `atomic_zone` | not set | the browser's time zone, as `America%2FChicago` | The original writes dates and times in the browser, which knows its zone; the port writes them on the server, which has to be told. Without it a task due today could stand under tomorrow until the page wakes. |
| `auth` browser storage: `RaStore.auth.current_sale`, `RaStore.auth.is_initialized`, `RaStoreCRM.app.configuration`, `RaStoreCRM.version`, supabase-js's token | kept | absent | ra-core's caches of the identity and configuration, and Supabase's token; the port reads each from the server on every page. `RaStoreCRM.theme` (the one a user sets) is kept under the same name. |
| browser storage: `RaStoreCRM.contacts.selectedIds.storeKeys`, and the same of `contacts_summary` and `deals` | written by every list and card of contacts or deals shown | absent | ra-core's own list of the names of its selections (`companies.18.contacts.selectedIds`, ...), which it reads to unselect a deleted record. The port has one selection and nothing to read there; writing it would only be to look alike. |
| browser storage: cookie `atomic_meant` | not set | the address a member was refused, for ten seconds | The server takes a browser it does not know for a wide one, and refuses a member the users' pages there. A phone has pages of its own under some of these addresses: the document's first script, which knows the width, goes back to the address then. |
| browser storage: cookie `atomic_deals` | not set | the board's address | The board stays filtered behind an open deal, whose address does not say so. The original's browser knows; the port's server has to be told. |
| order of rows tied on a sort key (`/companies` by number of contacts) | Postgres's order for equal keys | equal keys by id | The original's PostgREST query has no tie-breaker, so its order for equal keys is whatever the plan gives; the port breaks ties by id so both of its databases agree. |
| network: every list and show page | supabase-js requests to PostgREST from the browser after load | the page arrives rendered; requests only for what the user does | The expected `network` difference of a server-rendered port (brief). |
| `behaviour (iphone)`: tap button "Search", and every other dialog in Safari | two more buttons without a name around the dialog | absent | Base UI puts an invisible `<span role="button" tabindex="0">` before and after a dialog, in Safari only, to catch the focus as it leaves. A screen reader reads them as "button". The port keeps the focus inside without them (`tools/dialog-keys.mjs`); the tap opens the same dialog with the same focus on both sides. |
| `assets` `/config.js` | 200 | 404 | The original's script that tells its browser code where Supabase is (address, publishable key). The port's browser code talks to its own origin and has nothing to read from it. |
| `load`, signed out: first painted frame on a slow line | a loading sign, after 0.77 s (3G, Chromium), 0.81 s (Firefox) | the sign-in form itself, after 1.45 s and 3.14 s | The port has no page with a sign to show first. To the form itself the port takes 1.8 and 3.4 s, the original 31 and 33 s from its uncompressed test server, and by the size of its script not less than 8 s compressed. Not the last word for Firefox: its 3.1 s would be shorter if the code were not preloaded beside the style sheet, which is Markless's to decide. |
| `responsiveness`: Refresh, pressed before the page has been idle once | no code fetched | the router's code, 38 kB | Markless fetches the router's code in the first idle time after loading. Any later press has it. |
| `responsiveness`: a link in the phone's bar, processor slowed four times, straight after loading | the page changes after 60 ms, before its data: it asks for its lines at about 150 ms, and for their names and companies until about 340, each 40 ms away | the whole next page after 225 ms (203 to 239 in the samples read) | The port changes pages in one step, and is complete sooner. To change as soon as the original it would have to show a page without its lines first. |
| `behaviour`: `/profile`, Edit again after Cancel | what was typed before Cancel is back, unsaved, with Save on | the fields as stored, Save off | Cancel is taken at its word. |
| `behaviour`: `/profile`, Save with an empty row among the secondary addresses | sends the empty address along | leaves it out | An empty address is none. |
| `motion`: `/profile`, the picture's dialog after "Update Image" | the picture shown anew at 102 px as the dialog fades, the dialog 26 px less high | both as they were | It is seen for 130 ms, half faded. |
| `responsiveness`: "Change" at a picture, pressed before the page has been idle once | no code fetched | the cropper's code, 41.5 kB | As with Refresh: it is fetched in the first idle time. |
| `motion`: the header's Refresh sign | does not turn in the check, whose copy answers in no time | turns while the page is on its way | Both turn it while they wait. |
| `behaviour`: `/contacts`, "Tag" for ticked contacts | the dialog asks for the tags as it opens; "Create new tag" is off until they are there, and the header's sign turns | the tags are in the dialog as it opens | The port has them with the page. |
| `motion`: `/contacts`, the tags of a contact that a filter brings in | drawn first in the order the browser's cache has them, sorted as the answer comes, so that two tags change places and their colours fade across | in their right order from the start | What the original shows for 40 to 80 ms is its cache, not its data. |
| browser storage: `RaStoreCRM.companies.list.scrollPosition`, and the same of every list left for another page | how far the list was scrolled | absent | ra-core's note for going back to the list. The port has no such note: the router brings a list back to its place (`tools/scroll-back.mjs` compares the lists). |
| `behaviour`: a user chosen in a form (`/companies/create`, "Account manager"); a company or a contact picked or taken away in a deal's | the record is asked for, and the header's Refresh sign turns for some 25 ms | nothing is asked for and nothing turns | The names came with the page, or with the list. |
| `behaviour`: `/sales/2`, Save | sends the user's picture and other addresses along, which the form does not show | sends what the form shows | What it does not show stays as it is, also if someone changed it meanwhile. |
| `behaviour`: Export (`/contacts`, `/companies`, `/deals`, `/sales`) | no request listed (it goes to the database's host, which the check does not list) | `GET /api/rest/...` | The same reading, from the port's own server. |
| `/companies` on a slow or busy machine | at times "Something went wrong" in place of the page (React error 185, see "Found by the check of `/companies`") | the page | A fault of the original's, not a behaviour to copy. |
| `behaviour`: "Delete note" with the pointer on it | the next note, now under the pointer, shows its Edit and Delete once the pointer has left it and come back | shows them at once | The browser says so as the note comes under the pointer; React does not pass it on. |
| `behaviour`: `/deals`, the last category taken out of the filter | the badge goes, the board stays filtered by it, also after a reload | all deals are shown again | A fault of the original's, not worth copying. |
| `behaviour`: a company searched for in a form, typed quickly | the letters after the first are not asked for: after "ab" the list still shows what "a" finds, until another key | shows what "ab" finds | A fault of the original's, not worth copying. |
| `a11y`: contacts searched for in a deal's form | at times none of the contacts found is chosen, and Enter does nothing until an arrow key was pressed | the first one is chosen, Enter takes it | As in its other pickers, and in the same one before anything is typed. |
| `/set-password`, saved with nothing typed (the check has no link's token, so it does not see it) | nothing is said at the fields, though the form calls both required | "Required" at both | A fault of the original's: its own rule for the form puts the fields' rules out of use. |
| `behaviour`: a note changed, and the server does not take it | nothing is said; the form stays | "Server communication error"; the form stays | One should know. |
| `behaviour`, `a11y`: "Load more activity"; "Create task" on the dashboard; a company's contacts sorted; "Export to vCard" and "Merge with another contact" on a contact | no request listed (it goes to the database's host, which the check does not list) | `GET /api/activity`; `GET /api/rest/contacts_summary`; `GET /api/company-contacts`; `GET /api/rest/companies_summary` | The same reading, from the port's own server. |
| `behaviour`, `a11y`: every save the check lists on both sides (tags, tasks) | `PATCH http://127.0.0.1:54321/rest/v1/contacts`, `/tasks` | `PATCH /api/rest/contacts`, `/tasks`, with the same content | The same writing, to the port's own server instead of Supabase's address. |

## Desktop and mobile

The original picks its whole admin by viewport (`hooks/use-mobile.ts`: under 768 px, `CRM.tsx` renders `MobileAdmin`
with `MobileLayout`, a bottom navigation and its own screens; otherwise `DesktopAdmin`). It decides in the browser
after load. The port renders on the server, so the server decides: the boot script in `document.tsrx` writes the
viewport to the cookie `atomic_mobile`, and the browser's time zone to `atomic_zone`, on every load; before the cookies
exist the user agent decides the layout. When the window crosses 768 px, or a page was drawn before the cookies were
right, the layout (`lib/layout-root.ts`) has the server draw the page again in place (`lib/again.ts`), with no
document reload, as the original swaps its admins. Checked on `/`, `/contacts` (plain and filtered),
`/contacts/17/show`, `/companies/52/show`, `/settings` and `/changelog`: the document stays, the address stays, the
text after the switch equals a fresh load at that width, and going back gives the desktop page again. (Two earlier
versions, a document reload and a cookie-only change, each failed the check's width states.)

Dates are written in the visitor's zone through `lib/zone.ts` (`wall`, `instant`); before 2026-12-21 14:30 the port used
the server's own zone, a real defect the check found. Checked with browsers in UTC, Pacific/Auckland and
America/Chicago against a server in Chicago. Each page that the mobile admin has reads `isMobile()`
(`lib/data.ts`) in its async computed and draws `MobileLayout` or `Layout` with an `@if` on it (Markless builds an
`@if` on a server value with a `MARKLESS_BRANCH_ARM_RENDERS_IN_BROWSER` warning only; the value never changes in the
browser). Mobile pages so far: `/` (MobileDashboard), `/contacts` (ContactListMobile with the "Add filter" sheet),
`/contacts/:id/show` (ContactShowContentMobile with Notes, tasks and Details tabs), `/contacts/:id/notes/:noteId`
(NoteShowPage; the desktop admin has no such route and shows NotFound), and the Create menu's contact, note and task
sheets.

Differences so far, to check and close or list for acceptance:
- the mobile filter sheet navigates on each toggle and stays open; the original changes the list behind it live
  (same result after Confirm);
- the mobile contact's Details tab shows the status and background as text; the original has the status selector,
  personal info and tag editor there;
- more rows come by growing `perPage` in the address and rendering the longer list on the server; the original
  fetches the next page and appends it.

## Markless limitations hit

Markless 0.25.0. Each one names the build or runtime message and what the port does instead.

| # | Message | Where | What the port does |
| --- | --- | --- | --- |
| M1 | `MARKLESS_BRANCH_ARM_UPDATE_UNSUPPORTED: this @if (themeOpen) cannot be rebuilt when themeOpen changes because it holds an attribute binding` (also for an arm holding a component, `<UsersIcon> has to run to produce its content`, or rows) | every menu, popover, dialog and empty state | On 0.25.0 this holds only where a prop decides the test (22 elements, listed under "What is still hidden instead of absent"); a test that reads the component's own state builds, and the browser draws the content. All popups are `@if`s since 1dd30319 |
| M2 | `MARKLESS_BEHAVIOR_SYMBOL_EMIT_UNSUPPORTED: Cannot emit lazy behavior symbol ... because it reads component-local "add", a local function value that cannot cross a resume boundary` | toasts | the toaster listens for a DOM event on its own element (`onAtomictoast`), dispatched by `notify()` |
| M3 | `MARKLESS_STYLE_OBJECT_UNSUPPORTED: style={FOCUS_GUARD} uses the import FOCUS_GUARD` | Base UI focus guards | the style string written on each element |
| M4 | `MARKLESS_KEYED_REPEAT_ROW_NOT_ONE_ELEMENT: Each row of this @for over line renders 2 nodes side by side, and this list has rows that hold an @if or @switch` | activity log (item + separator) | each row wrapped in `<div class="space-y-4">` with the separator first (same spacing, one more element per row) |
| M5 | `MARKLESS_REPEAT_ROW_HANDLERS_UNWIRED` for a nested `@for` over `group.tasks.slice(...)` | tasks by due date | the slice computed in the data (`group.visible`) |
| M6 | `MARKLESS_TEMPLATE_EXPRESSION_UNSUPPORTED: Attribute hidden is written as groups.some((g) => ...)` | anywhere an arrow function is called in markup | a module `function` called instead |
| M7 | `MARKLESS_TEMPLATE_EXPRESSION_STATIC: This text reads contacts, but only plain reads like {contacts} update the page today` (indexed read of a prop) | task contact names | the name joined into each row |
| M8 | Runtime `MARKLESS_COMPOSED_READ_UNMAPPED: c2:boundary:0` (page 500) for a sync `computed` that reads an async `computed`, read inside `@try` | tasks by due date | one async computed returns both |
| M9 | No message: a child component's value derived from a prop does not update when the parent's async value reloads after a save (the task stayed unchecked after its PATCH and the page's reload) | tasks | each list component loads its own data from fixed props |
| M10 | No message: a prop or a `computed` passed to a behaviour factory (`attach={loadImage(src)}`) is `undefined` in the browser after resume (a `state()` argument arrives) | avatars, search results | the value put on the element (`data-src`), or state passed |
| M11 | Warning `MARKLESS_KEYED_REPEAT_ROW_MINT_UNSUPPORTED: ... this list will render the rows the server sent, reorder them and remove them, and silently ignore every new one` for rows holding `@switch`, a nested `@for`, a component (`<Avatar>`, an icon) | every list a save adds to (notes, tasks, rows) | after a save that adds rows the page is read again from the server; see M14 and "The plain pattern after a save" |
| M12 | Warning `MARKLESS_TEMPLATE_EXPRESSION_STATIC: This data-checked attribute reads selected, but only plain reads like {selected} update the page today` for a row attribute reading the component's state | contacts list checkboxes | each row's checkbox is a component with its own state (`components/row-checkbox.tsrx`), reporting by event. On `main` since 2026-12-25 a row reads the page's state, and the rows are written plainly (iteration 46) |
| M13 | No message: a keyed `@for` over a state array does not update a row whose item object was replaced with the same key (search groups stayed hidden after their `count` changed) | search results, autocomplete options | the list is drawn as HTML by a behaviour taking the state as arguments (`lib/render.ts`), the pattern Markless gives for a library on an element |
| M14 | No message: `navigate()` to the address already shown does nothing ("at once for the page already shown"), so there is no way to ask the server for the page again | refresh after a save | was a document reload; since #1850 (ready-3 992655eec) `navigate()` to the page shown reads it again in place, and the port uses that (`lib/again.ts`) |
| M15 | `MARKLESS_SYNC_POLICY_UNEXTRACTABLE: Cannot extract a synchronous preventDefault policy for onSubmit because the guard is not limited to graph state, event fields, props, and constants` | form validation | every form handler calls preventDefault unconditionally and reports the record by a custom event |
| M16 | `MARKLESS_CAPTURE_OPAQUE_PROP: "SelectField" reads its prop "id" ... but this <SelectField> passes \`${formId}-email_jsonb-${i}\`: code that runs only while the page renders` | email and phone rows | the slot ids precomputed in a module constant |
| M17 | `MARKLESS_COMPONENT_PROP_EXPRESSION_UNSUPPORTED: Prop src on <Avatar> is written as page.view.contact.avatar?.src` (optional chaining) | everywhere | view models with flat fields |
| M18 | `MARKLESS_STATE_HELPER_RETURN_UNSUPPORTED: Cannot call imported helper "contactFromForm" from "../../../components/contact-form.tsrx"` | a helper exported beside a component | helpers in plain `.ts` modules |
| M19 | No build message. At run time, on every page using the component: `Error: Unknown async symbol symbol:22` (`MARKLESS_SYMBOL_UNKNOWN`, phase resume), and the component's handlers never run | `attach={drawCompanies(options, createText)}` where `drawCompanies` is a module `const` of the same `.tsrx`, made by calling a factory | the factory moved to a plain `.ts` module (`lib/company-render.ts`). A Markless defect: to report with a repro |
| M20 | (follows from M1: no conditional mount) | dialogs and popups stay in the page while closed, hidden; their text and placeholders were matched by the original's specs (`getByText("Tasks")` found the hidden search dialog's "...tasks and notes...", `getByPlaceholder("Search")` two inputs) | Gone since 1dd30319: a closed dialog or popup is not in the page |
| M23 | (no call for it) The 0.25.0 router cannot draw the page shown again: `navigate()` to its address does nothing and `navigation.reload()` is left to the browser | after a save that adds rows (M11); the layout switch at 768 px | Gone since #1850 (`integration/ready-3` 992655eec): `navigate()` to the page shown reads it again. Before, the port asked for the address with an empty parameter (`?&`) and put it back |
| M24 | No message. The first save after a page load: the async values reload, the answer has the change, but the page never shows it and three regions keep `aria-busy="true"`; the next save shows both | ticking a task on the dashboard (6 of 6 runs) | Not worked around: the box stays unticked until the next change. Resembles M9, not shown to be the same; owned by fleet task first-save-stale; one-command repro: `~/.mm-pg/atomic-crm/markless-repro-first-save-busy/repro.sh` |
| M25 | `MARKLESS_NODE_IN_BROWSER ... uses \`global\` ...: var globalScope = typeof window === "undefined" ? global : window;` for a guarded read that a browser never makes | `jsonexport` (Export); it reaches Node's `stream` too, so it could not have been used anyway | own formatter, checked against the library |
| M26 | No build message. At run time `Unknown async symbol c3:c0:c0:c1:symbol:9`, and the popups of the same form stop opening | an `@if` inside an `@if`'s `@else` in a component drawn by an arm that itself renders in the browser (`ImageEditor` in the New Contact drawer) | shown and hidden with `hidden`; to report, no minimal repro yet |
| M27 | Warning `MARKLESS_TEMPLATE_EXPRESSION_STATIC` for `hidden={slot.i >= emails}` in a row; no message for the handlers: in a row's `onClick`, the component's props (`name`) and state (`count`) were not there, `Cannot set properties of null` | add, remove and move in the contact form and the settings' lists | `lib/rows.ts`: a behaviour on the list shows its first rows; the handlers read the page. Company links and secondary emails, written the same way, worked |
| M28 | No message. In what the browser draws (an opened dialog, a field in it), a prop made of other values (`id={`${name}-x`}`, `initial={config.type}`) is `undefined`, and a row's own `onClick` does not get its item: a task was saved with the type `"undefined"` (caught before it was committed) | selects, pickers and lists inside dialogs | the prop is copied into `state(...)` at the start of the component; one handler on the list reads the choice from `data-value`. `tools/choices.mjs` chooses in every one and reads what was saved |
| M29 | No build message. At run time `Unknown async symbol symbol:1`; the content comes without its behaviour | an `@if` around an `attach={f(state)}`, in a component the browser draws, inside a component's children: the merge dialog's summary | that element is hidden, not absent. Repro 3 of `~/.mm-pg/atomic-crm/markless-repro-arms/repro.sh`. **Fix written** for M29 and M36 together (`fix/nested-arm-symbols`), draft #1816 |
| M30 | No message. The handlers of a `@for`'s rows get no item (`undefined undefined`) when something only the render can count (an `@if`, a component, another list) stands before the `@for` inside a component's children. "Nothing here yet" above a list, on any page with a layout, is this shape | the settings' tags: Edit opened an empty dialog | "No tags yet" is hidden, not absent. Repro 1 of the same script. **Fix written** (`fix/projected-list-after-if`), draft #1818 |
| M31 | Build clean; the server answers 500, `ReferenceError: page is not defined` | an `@if` test that is a bare read with `!`, `?.` or `as` in it (`@if (page.note!.status)`): the phone's note page. (First reported here as a matter of nesting, which it is not.) | the status dot is hidden, not absent. Repro 2 of the same script. **Fix written** (`fix/if-test-optional-chain`), draft #1819 |
| M32 | No message. A form the browser drew, submitted by a script (`form.requestSubmit()`) before anything in it was clicked, is sent by the browser and the page reloads; a click on Save and Enter in a field work | the Create task dialog, seen by a test only | none; no minimal repro |
| M33 | No message. A handler that is a function of the `.tsrx` module, passed by its name (`onClick={copy}`), never runs, in a list or not; imported, declared in the component or written as an arrow, it does | the copy button beside a contact's address; Close on the phone's drawers | written as an arrow. `/named-module` of `~/.mm-pg/atomic-crm/markless-repro-arms/repro.sh`. **Fix written** (`fix/module-function-as-handler`), draft #1817 |
| M34 | No portal. A popup an `@if` drew can be carried to the end of `body` by a behaviour if something is left in its place: Markless then takes that away as the `@if` closes, and the behaviour removes the popup (moved without it, it stayed: 47 of 47, 2026-12-22 morning). Two things are lost by the move: the handlers of an arm built from compiled markup, found by their place in the page (4 of 47 popups; an arm holding a component keeps them), and every `@if` inside a carried popup, which never opens | every menu, select, popover and dialog | `lib/popups.ts` (`carry`) puts menus, lists and popovers at the end of `body`, or of the dialog they were opened from, as React's portal does; `components/in-browser.tsrx`, which draws nothing, makes a compiled arm one the browser runs; `closestHome` and `TOLD` go on from a popup to the elements around its component. Dialogs hold `@if`s of their own and are drawn where their component is, the search dialog and the header's menus beside the page (2026-12-22 10:00) |
| M35 | `MARKLESS_CAPTURE_UNSUPPORTED_VALUE: Cannot capture "open" ...` at the parent's line: a child's own state is looked up in the parent, which has a function of that name | the board (`open`) and its manager filter | the parent's function renamed. Repro `~/.mm-pg/atomic-crm/markless-repro-name-clash/`, in `~/fleet/notes/port-markless-fix-branches.md` |
| M36 | `Unknown async symbol c1:symbol:2` when pressed: a handler on a button inside an `@if` of a component the browser draws | "Clear value" in the select of the task dialog | heard on the element around it; the kin of M29. Repro `~/.mm-pg/atomic-crm/markless-repro-nested-arm/`, in the same notes. **Fix written** for M29 and M36 together (`fix/nested-arm-symbols`), draft #1816 |
| M37 | No message. An attribute whose value is `undefined` for "not there" (`data-disabled={!dirty ? '' : undefined}`), on an element an `@if` draws in the browser, keeps its value the first time it should go: Save on the profile stayed `data-disabled`, and so unusable, after the first keystroke (seen by `tools/forms.mjs` before it was committed) | six buttons that start disabled in a dialog or an opened form | they have `disabled` only, without `data-disabled` (the same look and behaviour). Repro `~/.mm-pg/atomic-crm/markless-repro-arm-attribute/`. **Fix written** (`fix/first-change-to-nothing`), draft #1815; in `integration/ready-3`. It mended the first change only: after the form was closed once, or in a dialog of a component the browser drew, the mark stayed and Save could not be pressed (`tools/forms.mjs`, 2026-12-24, before it was committed). **Second fix written**: #2015 to `main` (in place of #1854), open on 25 December. In the port's local build with it (25 December) `data-disabled` is back on Save of `/profile`, of the tag dialog and of the new tag on `/contacts`, and on Merge; a build without the fix would have a Save that cannot be pressed |
| M38 | No message. In a row's `@if` on the component's prop, a handler ran only in the first row: "Move up" and "Move down" in the settings' lists did nothing from the second row on. Repro `~/.mm-pg/atomic-crm/markless-repro-row-if-handler/` | the settings' lists (`tools/row-moves.mjs`) | one handler on the list itself. `integration/ready` has mended it but for the first press after a load: draft #1823 |
| M39 | No message. A handler that returns `navigate()`'s promise (also by an arrow's implicit return; awaited in an `async` one it is fine) shows none of its state changes until the next page is there | closing every dialog that has an address: 113 to 184 ms late, and no fade | let go of the promise (`void navigate(...)`); the deal dialogs take their own element away. Repro `~/.mm-pg/atomic-crm/markless-repro-close-then-navigate/`, in `~/fleet/notes/port-markless-fix-branches.md` |
| M40 | At run time `Composed arm-scoped branch ... expected its own comment anchor pair inside this arm`, and the content never comes | a dialog drawn in the browser whose `@try` holds a list of components with `@if`s of their own: a deal with its notes | it opens with what the board knows, and the server's page brings the rest. No minimal repro yet |
| M41 | No message. What a layout's component changed in the browser (its own `state`) is put back to the server's markup by every page change | the header's avatar flashed on each | both forms in the page, shown by the document's own script (`lib/avatars.ts`). Same repro as M39 |
| M42 | No message. A prop written as an expression that never changes (`behind={path !== '/deals'}`), read by a `computed` that loads data: the browser runs the load again as the page wakes, though the server sent its result | every page of the board, seven requests each | the plain value as the prop, the comparison inside the component. Shown in the port with nothing else changed (`tools/asks.mjs`: 126 requests against 77); repro `~/.mm-pg/atomic-crm/markless-repro-prop-expression/`: it takes a second input to the load and any `attach` beside the component. Fixed in draft #1822 |
| M43 | `MARKLESS_PRERENDER_BRANCH_MISSING: branch-site:4`, uncaught; in the small example the dialog also stays open | saving a new tag for the ticked contacts: one handler closed the dialog's `@if` and put back the state a nested `@if` in it tests, whose arm holds a component | the dialog is made as new when it opens, not when it closes. Small example `~/.mm-pg/atomic-crm/markless-repro-close-and-reset/`, also on `integration/ready`. Fixed in draft #1836 |
| M45 | No message. A component opened by an `@if` whose `@try` loads something: the components in that `@try` keep their state from the last time it was open, while the opened component itself starts afresh | the phone's Create, Task: a task begun for a contact, closed, and opened again was offered for the same contact and type (the original: for nobody) | none: the port keeps the wrong start until the fix is released. Small example `~/.mm-pg/atomic-crm/markless-repro-dialog-list/`, also on `integration/ready`. Fixed in draft #1838 |
| M46 | No message. A list inside an `@if` of a component that a press opened: its rows are right as it opens and never change again | found with a small example while looking for M47; the phone's Tasks tab has this shape | none. **Fix written**, draft #1843 |
| M47 | No message at build; `Cannot read properties of undefined (reading 'read')` at run time, or no error and another use's value. A component exported from a file in which another component uses it too: a page in another file that passes constants gets the constants of that other use | the phone's contact, Tasks | none. **Fix written**, draft #1844 |
| M48 | `Cannot read properties of undefined (reading 'map')`: one press opens two `@if`s inside a `@try`, each with a component in it; the second does not come | the profile's Edit: the form came, Cancel and Save did not | none. **Fix written**, draft #1848 |
| M49 | No message. `<Picture src={me.picture?.src} />` in a component that has `me` from its caller does not follow the data; with `me.picture.src` it does | the picture in the header after a new one | none. **Fix written**, draft #1849 |
| M50 | `MARKLESS_STATE_UNRESOLVED_WRITE` for `[next[i], next[j]] = [next[j], next[i]]` on a plain local array in a handler; `MARKLESS_CAPTURE_UNSUPPORTED_VALUE` for a local function that has the name of a constant prop written on a component beside it | the settings' lists; the activity log | `splice`; the function renamed. Both with a small example, to no-silent-failures |
| M51 | No message at build; `Cannot read properties of undefined (reading 'sort')` in the page, or no error and rows that stay as they were. A row that shows a value loaded on the server (`page.params.sort === c.field` in a list of columns), on a page whose query changes in place | the users' list: a search or a sort threw, once per column and mark | `/sales` reads `url.search` in its handlers as before, so each change brings its whole page; two quick presses there still count from the address. Also on `integration/ready-4`. **Fix written**: #2014 to `main` (in place of #1944), in the merge queue on 25 December |
| M52 | None. In an app built from the published packages, a list inside a row the browser builds comes a frame after its row. `@markless/web`'s own dist holds a helper named as Rolldown's (`__exportAll`), so Rolldown numbers the build's (`__exportAll$1`), and the bundler's reader knew the exact name only: every load of a module in the shared part stayed a bare `import()` (283 of them here, 31 with the fix), which answers in a later task though the code is there | the contacts' tags after a filter | none. Also on `integration/ready-4`. **Fix written**: #2013 to `main` (in place of #1974), in the merge queue on 25 December |
| M53 | None. A value in a style element (`<style>{SONNER_CSS}</style>`) is written as text: every `>` arrives as `&gt;`, which a browser does not read back there, so it drops each rule that has one. In a script a value is written as it is. | the messages: 4 of their 97 rules were gone, among them the one that stops them from sliding where less motion is asked for | none. Still on `main` (25 December). **Fix written**: #2026 (`fix/style-value-as-written`) |
| M54 | None. A list inside an `@if` that opens with the write that brings its first row. What the row shows is remembered from a copy of its item until the code for rows is loaded, and `rows.indexOf(row)` finds no copy: the row is remembered as standing nowhere. An attribute like `data-front={rows.indexOf(row) === 0 ? 'yes' : 'no'}` then keeps its first value when another row comes before it. | the messages: with two on screen both said to be in front | none. Still on `main` (25 December). **Fix written**: `fix/first-row-by-place`, `0fe522269`; #2037 |
| M55 | None. A page changes in place for a new search only where its address stays out of its components: with `<DealsPage search={url.search} />` each search loads the whole page. | the board | `const search = computed(() => url.search)` in the page, and `search={search}`. By design, not a defect; written down because nothing says it |
| M56 | None. Two instances of one component in the row of another list, each with a `computed` list whose own rows hold a component: after a change the second list's rows are drawn with the first one's props (`trees.0` becomes `fruit.0`, what its `@if`s ask for goes). Up to 0.28.0; mended in 0.29.0 | the settings' lists inside a `@for` over a counter | The owner of the list is looked for by the start of its host id, which in a row carries the row's key. Fixed on `fix/repeated-component-props-in-row` in compiled-run/markless, pull request #2159; test `packages/vitest-browser/browser/two-lists-in-row.test.ts`. The port's form is not in a `@for`: it fills its fields again |
| M57 | None. A const of a component worked out from state and a constant of the file (`const errors = wrong ?? NONE`): attributes of the component's own elements follow it, an `@if` over it and what it gives to other components do not. In 0.28.0 and on `main` (d6a4543a) | the messages of a form | the state itself, `let errors = state({})`. Another session has a change for consts of a body in hand (`fix/body-const-follows-state`, not pushed) |
| M58 | None. `<Avatar src={src \|\| null}>` in an `@else` inside an `@else`, `src` a prop made of page data: as another state of the component changed ("Change" opens its dialog), the attribute was gone | a company's logo at "Change" | the component's own state for the picture, which it had for a changed one. Not yet seen outside the port: two small pages with the same shape keep the value |
| M59 | `Uncaught TypeError` from the row's own function. A list the browser draws (in a form an `@if` opens) whose rows hold a component and an `@if` that calls a function with a prop of the list (`@if (saidAt(wrong, row.value))`): when the prop changes the row is drawn again with that prop `undefined`, so the message never comes. In 0.28.0 the row's attributes do not follow either; on `main` (d6a4543a) they do | the email field of the phone's "New Contact" | none, not worked around: a wrong address there is refused without its words. Still in 0.29.0. **Mended on `main`** by pull request #2245 (2026-12-27), in the release after 0.29.0: the list's record says where its props are, and only the row's attributes asked it; test `packages/vitest-browser/browser/row-if-reads-list-prop.test.ts` |
| M60 | None, or `Cannot read properties of undefined`. A component exported from a file in which another component uses it once: on a page of another file, inside a layout, a button in one of its `@if`s acts on the states of the other's copy, so nothing happens. In 0.29.0 and on `main` (dc329b8fe7). Found as "Postpone" on a phone's contact read a second state | the tasks (`TaskRows` beside `TaskList`), the only pair of this kind in the port | the rows have a file of their own (`components/task-rows.tsui`). **Mended on `main`** by pull request #2292 (2026-12-27), in the release after 0.29.0 |
| M61 | None. A row that holds a component and reads a prop its list was given through two components (`hidden={byContact}`, `byContact` a const over `contactId`): drawn again by the browser, it finds the prop `undefined`. In 0.29.0; not yet tried on `main` with a small page | the contact's name beside a task went as the task was postponed (seen before it was committed) | the list's own data says it (`ofContact`) |
| M62 | `RuntimeResumeError: Resume locator c13:h3 expected <button> at DOM order index 343 but found <path>`, and from then on nothing on the page answers. A list's filter changes the page in place, and a link to the address now shown is pressed before the new rows are done: a list inside a row the browser has just built is drawn a moment after its row, and by then the next page stands in the same elements, so the page that was left adds its rows to it. In 0.29.0, 0.30.0 and on `main` (f4f315fa05) | every list: a filter, a sort or the next page, then the list's own link in the bar at once (4 of 40, 3 of 30 and 10 of 60 times). The original goes on | none. **Fixed in #2379**, merged on 28 December, not in a release yet (a list draws only while it is the one registered on its parent; two tests that fail without it). With it in the app's installed copy, for this one trial: 0 of 80 |
| M63 | None. A row the browser builds is placed, and a list inside it (a contact's tags) a task later, so a picture can show the row without it. Every such list asks for the row code again by an `import()` of its own, which answers in a task of its own even where the code has loaded. In 0.30.0 and on `main` (2c8cf17b9c) | `/contacts`: 23 of 36 filter presses, for about 16 ms; the rows below move by 9 px. The original: 0 of 36 | none. Fix on a branch of its own (`fix/list-in-new-row`: a list inside a row uses the row code its page has; a browser test that fails without it). With it in the app's installed copy, for this trial only: 0 of 72, page changes as before (nine runs a build in turn: 47 and 45 ms after a pause, 46 and 47 at once), `list-presses` 30 and `list-links` nothing apart |
| M21 | No message. In the browser the attribute bindings (`hidden`, `aria-expanded`, `placeholder`) of every component passed as `children` to `Layout` stop updating (handlers and behaviours still run): the deal dialog's company popup never opened, so `createContactFromDeal` failed | `Layout`'s header holds `GlobalSearch`, whose `@if (icon)` arms (condition: a prop) hold `<SearchIcon>`, whose `class` is `cls ? '...' + cls : '...'` | A Markless defect, not worked around: minimal repro in `~/.mm-pg/atomic-crm/markless-repro-children-bindings/` (a layout whose header holds such an `@if`; `<Toggle>` passed as children never shows its panel); fixed on branch `fix/arm-child-class-children-bindings` (891570a4e, pushed, no PR) in compiled-run/markless: in `packages/web/src/resume-branches.ts` a branch decided at render (here by an absent prop) kept its arm-component list without an owner, so its gate matched the layout children's paths (`c0:…`) and blocked their attribute writes; test `packages/vitest-browser/browser/arm-child-class-children.test.ts`. Desktop `createContactFromDeal`, `globalSearch` and `onboarding` are red until then (all three pass with that `@if` taken out; 2026-12-21). Since the header's title moved into its own component (`components/brand.tsrx`, for the configuration), `globalSearch` passes: which children lose their updates depends on the components' numbering, so that is chance, not a fix; `createContactFromDeal` and `onboarding` stay red. It also keeps other popups in pages' content shut on the released build: the deals board's "Add filter" menu does not open (with the fix applied for one run it opens, and the Company and Categories filters narrow the board and keep `displayedFilters` in the address, 2026-12-21). |

## Open question (2026-12-21)

`convert` writes each crawled path as a static page: the document the old page showed, with its data in the markup, and
one page per crawled id (`/contacts/101/show`, `/contacts/103/show`, ...). It has no data-bound page for a dynamic route
and no way to fill a list, a show page or a form from the port's server, beyond `lib/site/lists.json` (rows a part
dispatches with `mmlist`). Every Atomic CRM page is data: lists with filters, sort and paging, show and edit pages per id,
the board, the dashboard. The seven Playwright specs create rows and expect to see them. Two ways on:

- A. The pages written in Markless by hand (as the hn-graphql, tanstack-query and react-hn ports did), with convert's
  output as the reference for markup, classes, stylesheets, layers and parts, and `check` proving each route.
- B. Convert taught to write data-bound pages (a dynamic route as one page reading its record; lists, show pages and
  forms bound to server reads). A large migrator feature, built as its own branches with neutral fixtures.

Asked of the planner; the server half (schema, PostgREST-grammar translator, auth) is the same either way.
**Answer (2026-12-21): A.** The pages are written in Markless by hand; convert's output is the reference.

## Where convert could not write a data-bound page

Input for a later migrator feature (the planner's answer: record, do not build). `convert` writes the document each
crawled path showed, data included. Measured on `/login` and `/contacts` (the trial convert, 2026-12-20; the other
rows follow from the same capture model and the plan's 76 listed paths, and were not converted one by one).

| Route | What the page needs | What convert writes | Why it cannot bind |
| --- | --- | --- | --- |
| `/contacts` (and `?filter`, sort, page, perPage) | `contacts_summary` rows for the address, 25 a page; tags, companies, sales for the filters | the seed's first 25 rows written into the markup, twice (desktop and phone copies), 277 kB; no row, count or filter follows the data | the rows come from `dataProvider.getList` in the browser (supabase-js `fetch`); convert keeps the DOM it saw, not the read |
| `/contacts/:id/show`, `/contacts/:id` | one contact, its notes (25), tasks, tags, company; the form's initial values | one static page per crawled id (`/contacts/101/show`, ...), none for an id it did not crawl | a dynamic segment becomes crawled copies, not one page reading its record |
| `/contacts/create`, `/companies/create` | active sales, companies (autocomplete) | the empty form with the options as they were | autocomplete options are fetched as typed |
| `/companies`, `/companies/:id/show`, `/companies/:id` | `companies_summary` page; a company, its contacts and deals, its activity | as `/contacts` and `/contacts/:id/show` | as above |
| `/deals` and its dialogs (`create`, `:id`, `:id/show`) | deals by stage, companies; one deal with contacts and notes | the board as seen, with every card | as above; the board's order also changes by drag |
| `/` | totals, hot contacts, the chart's deals, activity log, my tasks | the dashboard as seen | each panel is its own browser read |
| `/sales`, `/sales/:id` | sales page; one sale | as `/contacts` | as above |
| `/settings`, `/profile` | the configuration row; my sale | the form with the seed's values | as above |
| header search | `global_search` RPC as typed | nothing (the dialog is closed when captured) | the results exist only after typing |
| `/login`, `/sign-up`, `/forgot-password`, `/set-password` | no data before submit (`init_state` aside) | a usable static form | (none: these converted) |

## markless-migrate problems found

Each is fixed on its own branch of this repository from `main` (or stacked where it needs the one before), with a
neutral fixture and a test that fails without the fix; the port branch carries them as cherry-picks. No pull request
opened.

| # | Problem | Branch, commit | Test |
| --- | --- | --- | --- |
| 1 | `plan --source` found 3 routes for Atomic CRM, all wrong: ra-core's `<Resource>` views are not `<Route>`s, `<CustomRoutes>` paths are `X.path` static properties set in another module, a `<Route>` inside a `<Resource>` lost its `/contacts` prefix, and routes came from `.stories.tsx` and `.test.tsx` files. ra-core's `<Admin>` with no router around it is hash-routed and was not seen as such, and `requireAuth` (passed through `{...props}`) gave no guard. Now: 28 routes, hash routing, one guard per admin. | `plan/ra-core-resource-routes`, `2f1c020c` | `test/source-ra-core.test.ts` (fixture `test/source-fixtures/ra-core`, a book catalogue) |
| 2 | Login steps ignored hash routing: `goto /login` loaded `/login#/login` (or a 404 on a host without a fallback), and `wait: "!/login"` read the path, which never leaves `/login`. In check, plan and convert. | `check/hash-routed-login`, `28178f9f` | `test/hash-routes.test.ts` "login steps" |
| 3 | `plan` on a hash-routed app loaded each route at its path (the shell with the front page in it), read no `#/` link, listed the source's static routes with no status (so convert skipped them), and its HTTP crawl of deep paths listed `/contacts/319/manifest.json` and the like from the shell's relative manifest link. | `plan/hash-routed-pages` (on 2), `adbf3308` | `test/plan-hash-routes.test.ts` (fixture `test/source-fixtures/hash-router`) |
| 4 | `convert` captured a hash-routed app's routes at their paths: no capture env carried the routing check uses. | `plan/hash-routed-pages`, `f6537794` | `test/record-key.test.ts` "hash-routed" |
| 5 | The login step read the form before the app rendered it, and only at the path: Atomic CRM's login page renders after a fetch, and its labels are "Email *" and "Password *" (with the required mark), so the auth file's labels found no input. | `plan/login-form-rendered-late` (on 2), `af57806b` | `test/login-form.test.ts` |
| 6 | The check launches WebKit (the taps on an iPhone) once for the whole run. When it died, every route after it would stop there: `/contacts` as admin came back with one failure, "it stopped: browser.newContext: Target page, context or browser has been closed". Chromium is launched again in that case. | `check/webkit-relaunch`, `5e088aa3` (pushed, not on the port's branch) | `test/check-browser-crash.test.ts` "WebKit dying under a route"; **not run yet**: WebKit does not start on this machine now |
| 7 | A click on the old page that read data showed "Failed to fetch", and the port was compared with that. After a page's first load the check answers another origin's data only when the load made the same request or the source's API client names the host; Atomic CRM takes its API's address from an environment variable, so none was named. Every comparison after such a click, in all runs up to iteration 12, is worthless. Now a host of this machine counts as the app's own | `check/loopback-data-host`, `9ad1c7cd` (pushed; on the port's branch as a commit of its own) | `test/journey-page-data.test.ts` "an API on this machine" (fails without it); 126 tests of the files that touch it pass |
| 8 | With both apps on this machine the check sends writes, but a journey aborts requests to other origins: Atomic CRM's writes to its API (another port) never arrived, the port's did, and every later look at the port showed what the check had saved. The branch adds `--hold-writes`, which holds them back on both sides; sending the old page's writes too, as the documentation says, is not done. | `check/hold-writes`, `b1603f74` (pushed) | `test/journey-page-data.test.ts` "--hold-writes" |
| 9 | The arrow's box in a select's trigger, which has no role and no name, was named by its place among all of the page's `span`s: "span #251 data-popup-open" on the original, "span #254" on a port with three more wrappers elsewhere, counted as a change missing (21 of the 360 failures of `/companies`). | `check/unnamed-part-state`, `53cbd042` | `test/reaction-unnamed-part.test.ts` |
| 10 | The box a control stands in was measured on a wrapper with `display: contents`, which has none, so the control was "not aligned" with nothing. | `check/contents-parent-box`, `79f7afcc` | `test/parity-contents-parent.test.ts` |
| 11 | A picture on a host `--block` names is missing on both sides, so both show what stands in its place and a cropped logo passed every check. | `check/stand-in-pictures`, `9cfcea74` (`--stand-in-pictures`; used by `local.sh check`) | `test/stand-in-pictures.test.ts`: the same crop passes without it, and with it is `object-fit: contain` against `cover` |
| 12 | A run signs a role in once. The original's session ends after an hour, and a page now takes longer than that on a busy machine: from then on its side showed "Something went wrong" or `/login`, and the port was compared with it (run 27: all of `/companies`' 300 failures and most of the 171 of `/companies/52/show`). | `check/session-renewed`, `c50c6696`: signed in again every 20 minutes | `test/session-renewed.test.ts` |
| 13 | An `<img>` given no address and no room on the page (a picture kept hidden until one is chosen) was counted as a broken image, and moved the number of every image after it. | `check/image-without-address`, `1d742578` | `test/collect-images.test.ts` |
| 14 | Chromium takes a picture of more than the window by making the window 1x1 for a moment, and tells the page. An app with a phone's layout of its own put that in and back, and was photographed half drawn. The page's scripts rest while it is taken. | `check/full-page-picture`, `2dde3da8` | `test/full-page-shot.test.ts` |
| 15 | Problem of `check/names-without-hidden-text` again, in the reader of what a press changes: the button that answered was `button "J"` on one side and `button #2` on the other. | same branch, `ed89759c` | `test/name-without-hidden-text.test.ts` "nor in the name a change is told by" |
| 16 | Problem 13 again, in the last look at every picture. | same branch, `90f09caa` | `test/collect-images.test.ts` "nor is it among the pictures read" |
| 17 | An animation cancelled before any frame painted it counted as one more motion, and the film was timed by it. (Transitions were seen to already.) | `check/unpainted-animation`, `26b687da` | `test/checker-noise.test.ts` "an animation cancelled before any frame" |
| 18 | Problem of `check/names-without-hidden-text` once more: a menu labelled by its button took the button's hidden initials into its name. | same branch, `9a8cf76e` | `test/name-without-hidden-text.test.ts` "nor in the name of what it labels" |
| 19 | The frames of a page change counted the first `<main>` in the document, shown or not. A page left, emptied and hidden beside the next one read as a blank region; one hidden with nothing in its place did not. | `check/blank-region-unseen`, `751836e4` | `test/blank-region-shown.test.ts` |
| 20 | A change in the width of an outline with `outline-style: none` counted as motion; it draws nothing. | `check/unseen-outline`, `7cfc2f51` (on `check/unpainted-animation`) | `test/checker-noise.test.ts` "an outline of no style" |
| 21 | The probes of a control named a part with no role or name by its place in the widget around it: "span #10" on the original, "span #1" on a port with fewer wrappers in the form. Problem 9 in another reader. | `check/probe-part-names`, `4c8de5b4` and `dedff425` | `test/probe-part-names.test.ts` |
| 22 | A drop zone's own file input, clipped to nothing by its own style, was taken for one that is covered: the check pressed Escape, which closed the dialog it was in, and then called it missing. It is hidden on both sides, which the check accepts by itself. | `check/clipped-by-itself`, `e8b6bff1` | `test/unreachable.test.ts` "clipped away by its own style" |
| 23 | A select whose list stays in the page, hidden, after its first use (Base UI) was compared with one that is drawn anew each time by what changes inside it as it opens and closes, which nobody sees apart from the list coming and going. | `check/kept-popup`, `dd79d91e` | `test/kept-popup.test.ts` |
| 24 | A page that stays as only its query changes asks for its values at `/_markless/values/<node>/<path>`. That was counted as a request the original does not make, on every press. | `check/page-values`, `1a587ab0` | `test/network.test.ts`, `test/journeys.test.ts` |
| 25 | The pass over every picture scrolled a screen each 50 ms through a list that grows as its end is reached: how many it met depended on which side answered faster. It waits at the end now, ten times at most. | `check/pictures-of-a-growing-list`, `fe9fd226` | `test/media.test.ts` "a list that grows ..." |
| 26 | While timing, each address is answered from a store. A page that notes the phone in a cookie and loads again got the desktop's page from it. A store a viewport now, and a document is kept by its cookies too. | `check/timed-phone-page`, `2d725bbc` | `test/timing-network.test.ts` |
| 27 | A page that asks before it is left (`beforeunload`, while a save can still be undone) could not be loaded again: eight steps dismiss every dialog of a page, and dismissing this one means staying. The probes press "Save", the page moves on with its Undo, the next load failed with `ERR_ABORTED` and the page's whole check stopped. Every edit form with an Undo is such a page. | `check/leave-a-guarded-page`, `2a7b9103` | `test/leave-guarded-page.test.ts` |
| 28 | Where no link of the page leads on, or its own is covered (a menu still open over it), the navigation check adds a link of its own and presses it, and left it there: a page that changes in place keeps it, and was read as different in its elements, its picture and every frame of the change (four findings on `/companies/create`, six in the test). The link now goes in the frame that has the new address. | in this branch | `test/nav-own-link.test.ts` |
| 29 | A Mac's scrollbars take no room: their thumb is drawn over the page for about 0.7 s after a scroll. Before a step the check scrolls its control into view, so the picture before it held the thumb and the one after it did not, whenever the answer took longer than that: "the view changes at (1264, 528) 16x272", mostly on the original. | in this branch | `test/reaction-scrollbar.test.ts` |
| 30 | The check's page clock stands still between timers. A search that measures on it how long ago the last key was (lodash's `debounce`, which the original uses) then reads its own wait as a pause, and answered in the middle of the word: "in 6 changes over 3364 ms". The clock now moves on by what lies between two keys. | in this branch | `test/typing-still-clock.test.ts` |
| 31 | The reading of what moves with the scroll went on with elements the page had taken out: they have no style, which counted as opacity 0. The end of the contacts' list on a phone, which the original draws anew as more rows come, had "faded out" there. Such an element keeps what it showed last. | in this branch | `test/scroll-motion-replaced.test.ts` |
| 32 | A page that loads itself again as it starts (the port corrects a cookie on a first visit) leaves requests behind that the browser drops without a word: it had only queued them. The check counted them as under way for good, so its waits ran to their limits of 3 and 15 s; on `/forgot-password` that was the largest single item. The requests of a document are now forgotten once the next one is there, by one counter in place of thirteen copies. | in this branch | `test/requests-in-flight.test.ts` |
| 33 | Taps on a phone compared the original's address `/#/sales` with the port's `/sales`, which the journeys read as one: no tap ever counted as equal, so each control was tapped four more rounds on both sides, and a tap that leads to another page of the original was not held against the port. A control the phone's page does not show was also waited for three times 3 s instead of once. On `/sales` the two took 11.8 of 70.6 minutes; with 32 and 33 the same check takes 52.4 (administrator, load stage included; the tap stage 15.6 before, 1.2 after), with the same findings but for three that the original itself shows only sometimes. The largest item left is waiting for a still page, about 30,000 times 150 ms: the probes and the recordings of movement now keep up to 6 and 8 pages at work instead of 2 and 4 (`pagesAtOnce`; probes 8.0 to 4.6 min, movement 12.8 to 7.2), and pages are compared without the load stage, which the full checks measure: 30.4 min. | in this branch | `test/touch-hash-routes.test.ts` |

## Markless problems found

Ownership (planner, 2026-12-21): fleet task port-behaviour-args turns M10, M19 and M21 into draft PRs; port-silent-updates (since ended) had M8, M9, M13; first-save-stale owns M22 and M24. Branches, commits and repro paths: `~/fleet/notes/port-markless-fix-branches.md`. The port stays on released Markless 0.25.0: reds from these defects are recorded, and the specs and checks are also run once with the M21 fix put into the installed package (not committed), both results side by side.

Each one is reported as its own fix in compiled-run/markless (a neutral repro, a failing test, the fix on its own
branch; no pull request opened), not worked around in the port.

| # | Problem | Status |
| --- | --- | --- |
| M21 | Attribute bindings of a layout's `children` stop updating when the layout, before `{children}`, holds a component whose `@if` is decided by an absent prop and whose arms hold a component with a conditional `class` (no build message). | Fixed on `fix/arm-child-class-children-bindings`, `891570a4e`: `packages/web/src/resume-branches.ts` gates an arm only for a branch that can switch; test `packages/vitest-browser/browser/arm-child-class-children.test.ts` fails without it in client and server render. `pnpm run typecheck` and `pnpm ci:local --fast` pass; the heavy CI jobs run only on a pull request. Checked on the port (2026-12-21, SQLite): with the same one-line change put into the installed `@markless/web` 0.25.0 for one run (then restored), the original's specs pass 9/9 on Desktop Chrome and 6/6 on Mobile Chrome (3 skipped by the specs); without it Desktop Chrome is 6/9. The port stays on the released 0.25.0 until a release carries the fix. |
| M19 | A behaviour defined as a module `const` of a `.tsrx` and used in `attach=` builds clean and fails at resume with `Unknown async symbol` (seen twice: a factory's result, `const drawCompanies = drawHtml(...)`, in a component; a plain arrow, `const go = (el) => {...}`, in a page, `pages/auth-callback.tsrx`, 2026-12-21). The port keeps behaviours in `lib/*.ts`. | Repro handed to fleet task port-behaviour-args (it owns M10, M19, M21 PRs); this port's work-in-progress branch `fix/module-const-attach-factory`. |
| M22 | Build passes; then server render of every page holding `ContactAside` fails: `ReferenceError: __marklessSsrComponent6 is not defined`. Cause found by the repro: the port's own slip, a `<MergeIcon>` tag left in the aside after its import was removed; Markless compiled the unbound tag as a same-file component instead of refusing it. The Markless part (no build message for a component tag that is neither imported nor declared) is fixed on `fix/undeclared-component-tag`, `6747567e5` (new error `MARKLESS_COMPONENT_TAG_UNRESOLVED`; test `packages/compiler/test/component-tag-unresolved.test.ts`). The port's aside now imports and renders `<MergeButton>`; the merge dialog is mounted. | Fixed on its branch; owned by first-save-stale; no PR opened. |

## On Cloudflare (2026-12-22, branch `port/atomic-crm-cloudflare`; nothing deployed)

The port runs as a Worker on D1. `deploy/atomic-crm/cloudflare-local.sh build|seed|start|stop` runs it here in the real Workers
runtime behind the guard's own gate; `deploy/atomic-crm/cloudflare.sh deploy|down [--dry-run]` is for the owner. The shared
`deploy/cloudflare.sh port` cannot take this app: its cache check wants prerendered pages, and this port has none.

### The database

`#db` is `server/db.ts` (node:sqlite, pg) on Node and `server/db-worker.ts` (D1, `server/db-d1.ts`) in a Cloudflare build. The SQL is
the same. D1 has no interactive transactions, only a batch, so every transaction now reads all it needs first and writes after,
on all three engines, and on D1 the writes go as one batch whose first statement fails when anything was written since the
transaction began (`d1_version`); then the work is done again, five times at most, then 503. A read after a write is refused by
the D1 layer, so a transaction written the old way fails loudly. On Postgres the rows to update are held (`for update`).

| Transaction | Reads first | Then, in one batch | What would go wrong without the check |
| --- | --- | --- | --- |
| `insertRows` (every create) | next ids, logo and avatar exclusions | the rows, their join rows, a note's contact's `last_seen` | two creates given one id |
| `updateRows` (every save) | the rows, a deal's categories | the rows with their search text, join rows | search text made from an older row |
| `deleteRows` | the rows | the deletes, cascades by foreign keys | an answer that is not what was deleted |
| `mergeContacts` | both contacts, the loser's deals | deals, winner, tasks, notes, the loser's delete | a deal added to the loser meanwhile lost |
| `patchSale` | the sale, addresses in use | sale, user, second addresses, sessions | one address on two users |
| `signUp` | whether a user exists | user, sale, session | two first administrators |
| `inviteUser` | whether the address is in use | user, sale, token, mail | half a user |
| `setPassword` | the token, the sale | hash, token used, session | a token used twice |

A save of one row alone conflicts only with that row and with writes that name no row: a dropped card saves a column of deals at once.
The rows answered are read after the commit, so they can already carry someone's later change. Tests: `TEST_D1=1 npx vp test run`.
Not transactions before and not now: the board's move is one save per card (as the original's), and sign-in's session and `last_sign_in_at`.

D1's other limits: 100 parameters (numbers in lists are written out), 50 bytes of LIKE pattern (a longer word uses `instr`), 2 MB a
row (a larger picture is refused with 413; 5 MB elsewhere). The guard's 50 calls a request count D1 too and local mode does not
check them: `/` made 54, and pages over the limit came back 200 with parts missing. The session and the configuration are now read once a request,
the activity log's records once a kind, and a count only when a page is full: 36 for `/`, 4 to 24 for the desktop's others.

Postgres through Hyperdrive: not built. It needs a Postgres reachable from Cloudflare (none is set up), a Hyperdrive configuration made
in the account, `nodejs_compat` (on), a client made and closed in each request in place of the pool shared by all (a Worker may not
use one request's connection in another), and `PgDb` in a file without `node:sqlite`.

### What else needed Node

| | Now |
| --- | --- |
| Password hashes | bcrypt cost 10 in JavaScript took 51 ms of processor here; on Workers PBKDF2-SHA256 by WebCrypto, 100,000 rounds (the most a Worker allows, under OWASP's advice of 600,000), 7 ms. Both are read everywhere |
| Sessions, undo cookie | in D1 and in cookies; nothing kept in memory between requests |
| Memory shared by requests | only a memo of time zone names and formats; the session and configuration are kept with their own request |
| Files | in D1, as in the port's other databases |
| Timers | none on the server |
| Outside requests | blocked (`ATOMIC_BLOCK_OUTSIDE=1`): no avatar or logo is looked up |
| Links in invitations | the Worker's own address (`TRUST_HOST=1`); mails are only stored, none is sent |

### Processor time (`deploy/atomic-crm/tools/cpu.mjs`)

Milliseconds of the app's workerd process on an Apple M5 Pro, the local D1's own share included. Cold: first page of a new process, median of 3.
Taken with 835d8a68 merged. Two runs before it, on the build without it, were higher all over (`/login`, hardly changed, 54 against 27), so most of the
difference is the machine: the slowest cold page took 290, 233 and 142 ms in the three.

```
page                     status     bytes  cold ms  (worst)  second    warm  of it D1
/contacts?perPage=100    200     1015414    141.6    145.7    92.2    48.4       0.7
/deals/30/show           200      618056    132.4    138.1    60.3    42.0       0.8
/contacts/319            200      531018    127.7    130.9    62.5    43.8       0.5
/                        200      529445    118.7    124.5    64.2    40.0       2.7
/deals/create            200      420450    114.0    115.1    48.1    34.3       0.6
/deals                   200      360596    106.0    122.0    53.4    32.7       0.6
/companies               200      476855    102.4    106.3    46.2    31.8       1.2
/contacts/319/show       200      397219    101.5    103.6    39.2    27.6       0.2
/companies/52/show       200      273804     96.4     96.6    39.3    27.3       0.1
/settings                200      614579     94.3     96.0    41.2    23.9       0.2
/contacts                200      420662     93.2    100.1    39.4    30.0       0.3
/contacts/create         200      402016     91.7     96.0    42.6    27.6       0.1
/companies/52            200      255521     82.0     87.8    32.1    18.9       0.0
/profile                 200      186113     57.7     58.0    19.7    14.3       0.1
/sales                   200      162886     55.3     55.6    19.5    12.8       0.1
/changelog               200      148388     53.4     55.2    21.4    12.6       0.1
/login                   200       63206     27.0     27.1    10.8     5.0       0.0
POST /api/auth/login     200        4956     20.6     25.5    14.5     8.8       0.1
```

No single cause. By the profiler, before that merge: cold, `/` and `/contacts/319`: the port's pages and components 34 %, Markless rendering and its router 35 to 46 %, the
port's queries and rows 8 to 11 %, garbage collection 4 to 7 %. Warm, Markless rendering and router are about half: documents of 0.4 to 1 MB, whose
data is written into them a second time as state. Each page view also makes the Worker draw about six more, for the links on it.

### Results in the Workers runtime

With 835d8a68 merged:

- The original's specs behind the gate: 15 passed, 3 skipped by the specs.
- The nine scenarios: 9 of 9, the guard's rate limit lifted. Before the merge, with its real limit (120 a minute a visitor), 3 and 7 failed: pages
  fetched ahead were refused.
- `click-all.mjs`: every page, 394 controls, the deal dialogs with `--dialog` (without it the board's covered cards each wait 4 s). It calls page links
  on `/contacts` and `/companies` and Save and Cancel on `/settings` blocked: it finds a control by its number, and that changes between two loads.
  Pressed by name, the next-page link, Save and Cancel answer. On `/settings` it says the same of the Node build.
- `speed.mjs`: no request refused with `RATE=600`. A page view asks the Worker about 7 times (6.6 over eight views); the board asks 7 times for records
  on each visit since 835d8a68, so its dialogs open in 30 to 200 ms.

With df6dd0b9 merged after that: server tests, specs (15 passed, 3 skipped) and scenarios (9 of 9) again the same; `board-moves.mjs` all well; 141 controls
clicked again (`/`, `/deals`, `/contacts/17/show`, the phone's pages). Processor time was not measured again.

Page changes on this machine, medians of five runs of `speed.mjs` this day: after a pause 88 ms before 835d8a68, then 211, 172, 169, and 282 with
df6dd0b9; at once 134, then 200, 152, 72, 245. Why they became slower after 835d8a68 was not looked into.

### Found on the way

After one card was moved no second one could be dragged, on Node as on Workers: `settle` in `lib/deal-drag.ts` waited for a promise that did not end.
Gone with df6dd0b9: three cards one after another, and `board-moves.mjs`. No Markless fault was proven.

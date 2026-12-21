# Migration log: Atomic CRM to Markless

Status: **plan only, nothing ported yet** (2026-12-20). This port is not publicly listed: it stays out of the README's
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

(Filled in by the port.)

## Iterations

| # | Time | Green (Postgres) | Green (SQLite) | What the check caught, and what changed |
| --- | --- | --- | --- | --- |

## Accepted differences

(Only the owner accepts.)

## Markless limitations hit

## markless-migrate problems found

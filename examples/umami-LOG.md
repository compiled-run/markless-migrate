# Migration log: Umami to Markless

Status: **complete for the task's scope; see "Where it stands"** (2026-12-24). Not publicly listed: it stays out of
the README's "Ports so far" table and every showcase until the owner says otherwise. Nothing is deployed.

## What is migrated

| Part | Upstream | Commit | Licence |
| --- | --- | --- | --- |
| Old app | [umami-software/umami](https://github.com/umami-software/umami) 3.5.1 (Next.js, Prisma, Postgres, React Query, chart.js, `@umami/react-zen`) | `71b7be542490e6b7b342e4cf6873af592fbc1833` | MIT |

New app: `examples/umami-markless`. Markless is packed from `origin/integration/ready` (9ed31dbe8), not the released 0.25.0.

## How it is built

- The API is the original's: `api/` files hand each request to the original's own route handler, kept unchanged under
  `src/`. Its rules, checks and answers are therefore the original's, and the tracker script is served unchanged.
- Pages do not ask that API over HTTP. A page's `computed` calls a server function (`server/pages/*.ts`) that runs the same
  route handlers for the visitor whose page is drawn (`server/ask.ts`) and returns only what the page shows.
- A sign-in also sets the token as an HttpOnly cookie, since the server draws the pages. The original keeps it in
  localStorage only; the port keeps it there too.
- Numbers arrive ready to show: the first HTML holds the final page. A changed range or filter is one request.
- chart.js is used as its own documentation has it, on a `<canvas attach={trafficChart(chart, hidden)}>`. Markless knows
  nothing of it.

## Running both beside each other

`deploy/umami/local.sh old|new [database]`; its head says what it needs. The traffic is made up by `deploy/umami` as well.

## Where it stands

Every section of the original is built, on Postgres and SQLite: sign-in with its second step and single sign-on; sites with
the overview, live view, events, sessions, compare, breakdown, goals, funnels, journeys, retention, UTM, revenue,
attribution, segments, cohorts, performance, errors, session replay and heatmaps; boards with their designer and the
dashboard; links and pixels; share links with the same sections; the settings of people, teams, sites and administrators;
every language.

Proof, on a shared and busy machine, so speeds only in turn with the original:

- The original's own tests: 1,262 unit tests; browser 39 of 39 and API 278 on Postgres and on SQLite. One API test fails, on
  the original as well (`event-data.spec.ts:253`).
- Range and filter: one request, every number and chart together, no jump, an older answer never over a newer one.
- The live page for an hour with an event every second: 15.7 MB at the end, no blank frame, no page load, no error.
- Collection with 32 writers and 4 readers, three rounds of 30 s in turn: 789, 786 and 483 writes a second, the original 614,
  616 and 448; everything accepted was stored, malformed input answered with 400 (a zero byte with 500, as in the original).
- Access: every address, page part and board tile asked as every kind of visitor; nothing shown that the original keeps back.
- Feel check beside the original: every page, nine runs, the findings read by hand, but not the
  second step of sign-in, nor the sections of a share link and of a team one by one: they are the same components. What is
  still called worse is a difference in a role's name, noise, or in the list below.
- chart.js is the only thing that knows charts; it is given its canvas through `attach`.

Worse than the original: Back asks the server again (64); choosing another site hides the filter and range for about 0.3 s;
a first visit loads 47 small scripts, felt over HTTP/1.1; Back then Forward at once can leave the wrong page (75); an unknown
address opened signed out leads to the sign-in page instead of a 404.

Left out on purpose: ClickHouse, Kafka, Redis and the cloud edition with Google Ads and Search Console (not in the task), the
"new version" notice (it asks a server of Umami's), a renamed base path, Vercel's flags address, the download of GeoLite2, white label (it
needs Redis), and the original's tests of its React components, hooks, stores and Next settings.

Other than the original on purpose:

- A UTM tile narrower than 900 px puts its ring under the list. The original means to as well, but watches the tile's
  width only when its numbers are already there, so on a first load the ring stays beside the list until the window is resized.
- Saving a board's name reads its tiles first, one request more, so that it cannot undo what someone laid out meanwhile.
- A press on a row of a shared overview keeps the place on the page, where the original jumps to the top.

## What it taught about Markless

Each was met writing ordinary code. "Repro" says whether a small neutral app shows it.

The small apps for 65, 68, 72 and 73 were also built with the released 0.25.0. 68, 72 and 73 are the same there. In 65 the
behaviour is lost altogether ("Unknown async symbol"). Released 0.25.0 also refuses a list whose rows arrive later and
hold an `@if` around a button (`MARKLESS_KEYED_REPEAT_ROW_MINT_UNSUPPORTED`); the packed version draws it, and its buttons
work. The port has such rows; the port itself was not tried on 0.25.0.

### On integration/ready-4

The small pages were built with `integration/ready-4` (6e1c09692, 2026-12-24, #1856) and run beside the version the port uses
(9ed31dbe8). The port itself was not moved.

| On ready-4 | Rows |
| --- | --- |
| Gone | 40, 68, 74 |
| Half gone | 66: right when the page loads, still `undefined` after a change of the address |
| Still there | 4, 5, 6, 7, 17, 25, 34, 35, 36, 52, 54, 62, 65, 72, 73, **76** |
| No small page shows it, on either version | 22, 23, 26, 30, 33, 37, 53, 75 |
| Not checked: seen in the port only, or its small page is gone | all others |

- 76 is the same as before, though ready-4 holds 7719ee8b5 (#1853): the component is `Field({ of = '' })` with
  `about = computed(() => ({ of }))`, `isWaiting = computed(() => !!of && !answered)`, and a handler that sets a state, reads
  `about.of` and sets `answered` half a second later. After the press `isWaiting` is false at once. With `{ of }` it is right.
- 35: with #1822 in ready-4, a page with a route parameter and `url.search` still asks once more when it wakes. 74 is gone all the same.

| # | What happens | Repro |
| --- | --- | --- |
| 1 | An `api/` file answers 403 to every write a browser sends from another site, with no way to allow one. A collector cannot be an `api/` file; the port answers in middleware. | the port |
| 2 | A values request that a newer one replaced keeps running on the server. | the port |
| 3 | An answer outside `/api/` that is not a page has no file of its own; only middleware can give it. | the port |
| 4 | The build stops when middleware reaches an `import()` of a module that shares a dependency. | yes |
| 5 | An imported function named `read`, used in an async `computed`, is silently replaced by something else. | yes |
| 6 | With whole-page navigation a second press 50 to 150 ms after the first cancels it and sends nothing itself. | yes |
| 7 | One read of the query outside a named `computed` turns a page from in-place changes to whole-page ones, without a word. | yes |
| 8 | A values request runs every async read of the page and answers when the slowest is done; a dialog kept in the address reruns them all. | the port |
| 9 | An async read in a child that depends on a computed prop is asked again when the page wakes. | the port |
| 10 | `@markless/ui` brings all of `@iconify/json`: 812 MB in `node_modules`. | the port |
| 11 | A style object handed through a component that spreads its props is written as `[object Object]`. | the port |
| 12 | The menu's placement rule does not reach items, so a submenu opens at the first trigger. | the port |
| 13 | A route file cannot re-export another page's component. The port copies files with a script. | the port |
| 14 | A `shared()` written from a handler has to live in a `.tsrx` file. | the port |
| 15 | Reading a prop's array by a changing index inside a `computed` is refused. | the port |
| 16 | An `attach` arrow written in place never hears of new data; that a behaviour may return `{ update, cleanup }` stands only in a type comment. | the port |
| 17 | A select first drawn in an `@if` arm after a change does not open. | yes |
| 18 | Fetching linked pages ahead runs the queries of every page the menu links to. See 31. | the port |
| 19 | `anything.delete(…)` in a handler is refused as a write to a collection. | the port |
| 20 | Props with a default, computed in the parent's markup, or handed through two components are lost in content drawn later. | yes |
| 21 | Async values used in what an `@if` draws are not found the second time. Probably 25. | the port |
| 22 | In a row inside a later-drawn row, a handler gets the inner row but not the outer. | met in the port; two small pages of that shape work, so the full shape is still unknown |
| 23 | `@empty` drawn in the browser stays beside rows that arrive later. | met in the port; two small pages of that shape work, so the full shape is still unknown |
| 24 | The select has no placement of its own and pushes the page down. | the port |
| 25 | A `select.root` in one's own wrapper does not follow a value from another component's state: "Unknown async symbol" on every press. | yes, 9 lines |
| 26 | Most pages ask for their values once more on waking: a `computed` the page did not carry counts as changed. | see 35 |
| 27 | A build now and then fails with `MARKLESS_SOURCE_SYMBOL_CLAIMS_UNSEALED` and passes unchanged on the next run. | no |
| 28 | Spreading an optional object prop in a handler is refused as if it could throw. | the port |
| 29 | A page with a `@for` whose rows hold an `@switch` over different components does not wake. | the port |
| 30 | An `element()` in a component used twice on a page is refused when its handler runs: "registered by 2 rendered widgets". | met in the port; two small pages of that shape work, so the full shape is still unknown |
| 31 | After a save, the linked pages are fetched ahead again and leave before the page's own values. A deleted row left after 320 and 504 ms; with those fetches blocked, 85 and 171 ms. | the port |
| 32 | `@markless/ui`'s modal closes itself on Escape before it tells the page, so a dialog that must be answered cannot use it. | the port |
| 33 | The second of two lists inside a row draws nothing when the row arrives later. | met in the port; two small pages of that shape work, so the full shape is still unknown |
| 34 | A child given a field of an awaited value (`<Switch on={view.on} onChange={…} />`) whose handler does `onChange(!on)`: after a save the page reads again and the switch shows the new value, but its next press still asks with the old one. A named `computed` for the field in the parent cures it; so does a handler that calls no callback prop. | made: one page, one button |
| 35 | An async read with two inputs or more (`loadPage(websiteId, search)`) is asked again each time a page wakes, though nothing changed: the key of several inputs is a new array and is compared as one. The explanation of 26. Listed only; the port keeps the ordinary form. Draft #1822 compares the parts, but its commit on top of `integration/ready` does not end it for this example: at the comparison the `computed` input is still `undefined` (`['7', '?a=1']` against `['7', undefined]`), so the keys differ. | made: a page with a route parameter and `url.search` |
| 36 | A list inside a row stays empty when the row arrives later and an inner row holds a component. The served page is right and there is no error. In the port every table page after the first was blank. | made: one page, one component |
| 37 | A `@try` whose async value is `null` at first, inside another component's `@try`, draws its list once more beside the old one with every answer: 20 rows, 40, 60. Moving the value up under the outer `@try` cures it. | not reproduced small: four tries |
| 38 | A component and a server module of the same file name (`zz.tsrx`, `zz.ts`) can stop the server build: `Duplicated export 'init_zz'`. | the port |
| 39 | A `computed` that only picks a field (`computed(() => view.chart)`) and is handed on as a prop is `undefined` while the page wakes; the field handed on directly is there. | the port |
| 40 | A handler that writes to two `shared()` states shows only one of them on the first press; the other appears with the second. No error: a dialog did not open, and a segment was posted to `/api/websites//segments`. The port keeps both in one shared state. | made: one page, one button |
| 41 | `@markless/ui`'s combobox: a `value` given to the root never shows in its input, nor does the input's `placeholder`; in rows drawn later its items throw ("reading 'includes'"). The port has its own small one, `components/combo.tsrx`. | the port |
| 42 | A field of an awaited value handed to a form inside a dialog is `undefined` in that form's submit handler, though the form shows it: a link was posted to `/api/undefined`. A named `computed` in the parent cures it. Close to 34. | tried small: see the port |
| 43 | An `@if` or `@switch` that draws components is refused (`MARKLESS_BRANCH_ARM_UPDATE_UNSUPPORTED`) once its test comes through props from an awaited value. The advice given, to hold the state in the component itself, leads to the same refusal with a `computed`. The same content in a `@for` over a list of none or one is accepted and works. A board of eleven kinds of tiles is therefore eleven small lists (`components/boards/tile.tsrx`). | the port |
| 44 | Two `@for` beside each other in one element are refused; each needs an element of its own. The error says so. | the port |
| 45 | A page's component and one it imports under another name, both called `Dashboard` in their own files, share one id: the page throws "reading 'read'" on waking. Renaming one cures it. | the port |
| 46 | `data.map(({ id, name }: { id: string; name: string }) => …)` in a function where `id` is also a `state` fails the build in the emitted code (`MARKLESS_TYPE_STRIP_FAILED`): the parameter is taken for the state. | the port |
| 47 | A `@try` inside a row that arrives later draws its content twice. | the port |
| 48 | A type cast in an attribute (`href={view.first as '/websites'}`, needed for typed links) is refused as an expression that cannot be kept current; the cast has to move into a `computed`. | the port |
| 49 | An item of `@markless/ui`'s menu carries about 14 records and 2 KB of what a page wakes with. The list of 54 languages in the user's menu, once in the side menu and once in the phone's, was 400 of the 550 KB on every page. Plain buttons with one handler replace it. | the port |
| 50 | A page with several `@try` parts that settle late sends the same state again with each of them: `renderArmAppend` (`packages/web/src/render-to-stream.ts`) leaves out only what the first piece held, not what earlier parts have sent. On the breakdown page a table's 514 KB went five times. | the port, cause read in the source |
| 51 | Only styles a page can use are worth sending: the document inlines its whole style sheet in every page. The kit's prebuilt sheet (405 KB) is therefore trimmed to 48 KB at build time (`scripts/trim-css.mjs`). | the port |
| 52 | A list inside a row is never let go when the row leaves. Ten rows with a small `@for` in each, replaced at the press of a button: 109 nodes held at first, 7,111 after 100 presses, 21,111 after 300, with ten rows on the page all along; the same rows without the inner list stay at 90. Every row that left also goes on listening to the outer list. The release is there (`packages/web/src/fns/nested-repeats.ts`, `wireRows`) but runs only when the same key is wired again or the page is left. The live view held 1,500 nodes more every minute. Its log now keys the rows by their place in the window, so that none leaves. | made: one page, one button |
| 53 | A `select` of `@markless/ui` inside a part that arrives late (`@try` with `@pending`, a slow read) keeps that part from ever arriving: "Cannot read properties of undefined (reading 'root')", and the waiting sign stays for good. The kit's unset `onOpenChange` is sent as a cell without a value (`"valueKind":"unknown"` and no `value`), and `fns/streamed-arms.ts` decodes every cell without looking. The port gives each select an empty `onOpenChange`. | the port, cause read in the source |
| 54 | Inside a part that arrives late, a second `@try` that shows `other ?? view.chart` (an async value, or a field of the outer one) hands `undefined` to a behaviour (`attach={draw(chart)}`), and the button that should change it does nothing. One async value for both, `computed(async () => (chosen ? load(chosen) : view.chart))`, works and reads better, so the port uses that. | made: one page, one button |
| 55 | An async value that reads another async value may not call a server function: `computed(async () => loadEvents(page.share.websiteId))` is refused (`MARKLESS_NODE_IN_BROWSER`), as it could run again in the browser when `page` changes. The docs' "an async computed can read another one" does not say so; the error does, clearly. The port asks for the first part again inside the second. | the port |
| 56 | Every link on the screen is fetched ahead with all its data. For pages that count millions of events that is sixteen long reads with each page, and the reader's own press waits behind them: nothing for up to 9 s on a year's range. `prefetch="intent"` on the menu's links cures it. Worth a sentence in the docs beside the default. See 18. | the port |
| 57 | Kit widgets cost processor time on the server as well as bytes: a menu of 54 languages, twice in a shared page, was about 70 of its 200 ms, much of it in `widgetRootPathFor` (`instance-scope.ts`), which walks the whole path for every value of every widget. See 49. | the port, measured |
| 58 | A browser library that carries Node code it never runs stops the build: `rrweb-player` holds a copy of postcss with `if (Buffer)` in it, and `MARKLESS_NODE_IN_BROWSER` refuses every page that can reach it, even by `import()`. The advice, to move the code to a module without Node, is of no use for somebody else's package, and there is no way to say "this one is fine". The port rewrites the name in its `vite.config.ts` for that package alone. | the port |
| 59 | A behaviour (`attach`) in a part that arrives late, inside a dialog, is started twice on the same element, and the first is never released: its `destroy` is not called and it goes on observing. The first replay opened was wiped a moment later by the forgotten copy, which still held an empty recording. Both starts come from the page's wake (`start`, then `activateBehaviors` in `packages/web/src/resume-behaviors.ts`), which clears the element's earlier run only within one runtime. The port lets go of an earlier copy itself (`lib/replay-player.ts`). | not reproduced small: six tries |
| 60 | A behaviour whose only input is a prop the page fills from its route's parameters (`attach={follow(session)}`) never starts: no error, and a visitor's own page waited for good. With the prop read through a `computed` first it starts. | the port |
| 61 | A behaviour on a row (`@for (const look of looks) { <iframe attach={awaitLook}> }`) in a component inside a part that arrives late never starts: "Unknown async symbol c10:symbol:32", three times with every change. The port puts it on the element around the list. | the port |
| 62 | A dialog of the kit in a component of one's own (`Box`: `<modal.root open={open} onChange={onChange}>`), used by a second component that is itself inside a third from another file: Escape and a press beside the dialog run the wrong function. The second component's first handler runs instead of the `onChange` it gave, and reads every prop as `undefined`; in the port that emptied the filter form and threw nine errors. With one component less between it and the page it works, and so does every button inside the dialog. The kit's `onChange` is resolved as `symbol:0` of the wrapping file but looked for in the component around it. The port's `Dialog` does without the kit's modal (67). | made: three short files, one button and Escape |
| 63 | While someone types in a search field that follows the address, every key asks for the page's values. Older answers are not called off and at most two run at a time, so the last one, the only one that matters, waits for those before it: 1 to 4 s later than the original on a slow line. The port sends the first key at once and the rest when the hand rests (`lib/address.ts`, `searchFor`). A field whose `value` follows the answer also loses the letters typed since: it has to keep what is typed itself. | the port, measured |
| 64 | Back to a page seen a moment ago asks the server for its values again and shows them one or more round trips later; the original has them in its query cache. The address changes only when the new page's values are there, so Back within that time leaves the app; the original does the same but its address changes sooner. | the port, measured |
| 65 | Two components in one file, each with a computed of the same name (`const asked = computed(…)`) and a behaviour that is given it (`attach={show(asked)}`): the first component's behaviour gets the second's, which is `undefined` where the second is not on the page, and is never told of a change. The text beside it is right. The plan of the behaviour names `computed:Second.asked`. It came and went between builds of the port and kept the visitor dialog from opening. The port gives them different names. Perhaps also the cause of 60. | made: one file of two components, one page |
| 66 | An object from a `computed` goes to a component as a prop (`<Grid grid={grid} />`), which hands one of its fields on (`<Field value={grid.search} />`). A field that reads it together with a state (`typed ?? value`, in the markup or in a computed) gets `undefined` after a change of the address, or from the start: the search field then says "undefined". `value` alone is right, and so is `<Grid grid={part.grid} />`. The port names the field in between: `const search = computed(() => grid.search)`. | made: three small components, one page |
| 67 | A kit dialog without `onChange` in a part that comes late: the server sends the place for `onChange` without a value, and when the page's scripts are there before the part, the browser fails on it (`Cannot read properties of undefined (reading 'root')`) and the page stays at its waiting frame. It depends on which comes first, so it shows on a quick line with many scripts (2 of 4 presses behind HTTP/2) and hardly ever on one's own machine. `null` for it is dropped too, and a function runs into 62. The port's `Dialog` is an element with `overlay` in place of the kit's modal. | the port, 3 of 4 presses before and 0 of 8 after; a small page sends the same hole but was not seen to fail |
| 68 | A function declared at the top of the same file and given to an element as its handler (`const mark = (event) => …`, `<button onClick={mark}>`) is left out of the page without a word: the press does nothing. The same function imported from another file works, and so does `onClick={(event) => mark(event)}`. | made: one page, five buttons |
| 69 | A `<title>` written in a page is sent inside the page's body and never becomes the tab's title; nothing says so, and the docs do not say where a title belongs. It belongs in `document.tsrx`, chosen by `url.pathname` (`server/titles.ts`); then it also follows moves inside the app. | the port: 38 of 41 titles were "Umami" |
| 70 | In a row over an awaited list (`@for (const view of page.sites)`), inside a component that shows the same dialog and date filter in its own menu, the filter button's handler gets some props as `undefined` and its dialog does not open. Without the frame, or with the button straight in the row, it works. `@if (page.sites.length > 0)` with a named `computed` for the first one works too, and is what the port has now. On boards an `@if` over `controls[0]` opened the dialog but still lost the values in it; one object from the server in place of a list of one cured that. The test console was the third case: two charts under an `@for` over none or one got `undefined` on waking, also with `@if` and a named `computed` for the first one; one object, always there, cured it. | the port, by leaving parts out; three small pages of the same shape work |
| 71 | The kit's popover is `position: absolute`. Under a button in a low sticky header there is no room for it inside the header, and the browser then lays it over its own button, where a second press cannot close it. `position: fixed` cures it. The browser's rule, not Markless's; a sentence in the kit's docs would help. | the port |
| 72 | A handler that calls a callback prop and also reads another prop (`onClick={() => onEdit(rows[0])}`) gets `undefined` for that prop when its parent only hands the prop on from its own props (`<List rows={rows} onEdit={…} />` in a component under the page). Showing the prop is right, a handler that reads it without calling a callback is right, and nothing is said at build. In the port: Edit and Delete on every list of share links did nothing, and four other controls had the hole without a symptom yet. The cause: `republishedClaimInputs` (`packages/compiler/src/passes/link/module-link.ts:424`) lets the page bind what a child could only forward, but skips a handler that also has a callback of the child's own; that handler keeps the child's binding, which reads `prop:props` of the page (`symbol-resolver-module.ts:228`), not of the child. A named `computed` for the prop, on either side, cures it, and the port has one in each such component. Very likely also 42 and 70. | made: two small components and a page |
| 73 | Two components in one file, one inside the other, on a page: the inner one's state goes to an imported component that hands it on to another (`<Ask open={second} />`, `Ask` has `<Box open={open} />`). The state is written, and neither is ever told: the dialog does not open. With the inner component in a file of its own, or straight on the page, or with one imported component in place of two, it works. In the port no dialog of a site's "Reset", "Delete" and "Transfer" opened (`components/settings/website-data.tsrx` is that file of its own now). | made: `ask-same` and four neighbours that work |
| 74 | A list the server drew stands on the page twice once it has woken: 500 rows sent, 1,000 on the page, header and all. Nothing says so. At the wake the page's own read of several inputs is asked again (35; #1822 does not stop it here). A value computed from it and from another read is held meanwhile: it "keeps its last value" (`packages/runtime/src/graph-computed.ts:56`, `shownRead` in `graph-held.ts`), but at the wake it has none yet, so it is `undefined`. The list reads that as no rows (`packages/web/src/resume-keyed-repeats.ts:225`), takes over none of the server's, and builds all of them once the value lands. It needs an async read whose inputs come from the page's data (`loadPart(…, { website, query: search }, …)`), `other ?? view.part`, the page's `@try` with `@pending`, and the `@for` in a component of another file. The port only works around it, by reading once: `computed(async () => (own ? view.part : loadPart(…)))`. First in 5ac3b1934 (#716), not in its parent cf835b01e; so in the releases from 0.15.0 to 0.25.0, not in 0.14.0. | made: one page, two small components, eight variants |
| 75 | Back, then Forward within about 0.15 s, while the page gone back to is still loading: the address moves on to the later page, the title and the page stay those of the earlier one, for good. After 0.4 s it goes well. | the port (journeys and events); two small pages, with and without `@pending`, do not show it |
| 76 | A prop with a default (`{ of = '' }`), given a fixed value by its parent (`<Field of="error" />`), is read by one computed directly (`!!of && !answered`) and by the button's handler through another (`about.of`). After the press the first one gets the default, not the value; the handler gets the right one. Nothing is said. Without the default, or with the first computed reading `about.of` too, it is right. In the port the filters of the errors page said "No results found." while their values were on the way. The cause was not looked for; close to 20. | made: one page, one component; the same in released 0.25.0 |

The callback props of a component take one parameter only (the error says so), and `navigate()` is done before the new
values show; both cost time but are clear once known.

# Checking a port

How `check` compares an old route with its port, in full. Back to the [overview](../README.md).

## The reuse rule

Never redo work whose inputs did not change. The original site is frozen: anything observed from it (convert's captures, check's recordings and explorations) is stored once and reused until the code that would produce that exact observation changes. A change that makes stored work stale must say so in its pull request: which kinds, how many routes, the minutes it costs to redo, and why it cannot be avoided. A whole-site convert or check that reuses less than it could is a defect to fix, not a cost to accept.

The rest of the repository's rules: [CLAUDE.md](../CLAUDE.md).

## What check compares

Every page loads frozen: `Date` and `Date.now` start at a fixed instant and move only when a timer
fires (to the time it was due), and timers run in the order they fall due on that clock, so a busy main thread does not
change what a page reads: when a timeout or interval fires, every timer then waiting that is due before it on the page's
clock runs first, in that order (a debounced save set after a longer timeout reads its own due time, not the longer one's,
however late the browser reaches it), `performance.timeOrigin` is that instant, `Math.random`,
`crypto.getRandomValues` and `crypto.randomUUID` are seeded (all but the names Playwright gives the sockets it routes,
which would otherwise be the same in two pages open at once and cross their traffic), the timezone and locale are fixed
(UTC and en-US unless `--timezone`/`--locale`), a capture first waits (at most 3 s) for what the page
load started to settle (a timeout due within that time, such as a loading bar's fade or a demo's fake
server answering after 2 s, and transitions running; a loop does not hold it up), then finishes or cancels CSS animations and transitions (the reduced-motion check
still sees every one that ran since the page started), loops (a live `setInterval`, or a
timeout or animation frame that schedules itself again: a fading demo box, a ticking clock, a
carousel) are held at their start for screenshots and styles on both sides, with what each loop
changed undone and infinite animations paused at time 0, and requests to known ad, analytics,
tag-manager, session-replay and client-side experiment hosts are blocked (`src/check/trackers.ts`;
`--block` adds a host, `--allow` lets one load). A blocked host gets no socket either: a WebSocket to it is closed before it
connects, as a request route never sees one. `--no-freeze` turns freezing off. With `--server-clock`, a
server started with the request recorder (below) renders each page load check makes at that same instant
(`Date` and `Date.now` read the frozen time while it handles that load; its other requests, and every write
the load sends such as a POST, keep the real clock, so a session or cache entry a write stores does not expire at once), so a server-rendered "posted 3 hours ago" reads the clock the page reads. It is off by default:
a cookie or token the server issues then expires by the frozen clock, so pair it with a `--time` near now.
Otherwise the server's own clock cannot be frozen from the browser, so the repeated old loads below still catch it, and the report
lists every element that still varied and why. With `--source`, the old app's code is scanned for
sources of variation, each reported as pinned, blocked or left to the noise baseline.

Each route is loaded twice on the old app and once on the new one, at a desktop (1280x800) and a
mobile (390x844) viewport. When the two old loads differ, a third old load is taken after the new one.
The second old load (and the second old run of each journey) uses another seed for `Math.random` and `crypto`:
the run's seed XOR `0x5bd1e995` (`drawnSeed` in `src/check/freeze.ts`); the first and third old loads and the new
load use the run's seed. See "Values drawn at random" below for why.
The old loads and the old page's journeys are kept in `.migrate/cache/` and reused by the next check
while nothing the old page loaded has changed: each response it loaded (the page, its scripts, styles,
fonts and images, on any origin) is asked for again, with its ETag or Last-Modified when it had one, and
must come back 304 or with the same status and content hash; the checker's own code and the options
that shape a capture must be the same too. Journeys are reused only when they made no request to an app
and wrote nothing. `--no-cache` loads every old page again.

### Reusing earlier checks (`--reuse <dir>`)

With `--reuse <dir>`, a check keeps what it found in `<dir>` and the next check takes back what nothing has changed under, at two levels.

A route's whole result is reused when its key is unchanged (`src/check/ship-key.ts`). The key is made of:
- what NEW serves for the route: its HTML byte for byte, read as a parsed document, but for two site-wide build facts every page carries: the import map keeps only the entries that map to files the build says the route can load (the rest are other routes' code, which the page never imports), and the router's link table (`/_markless/links/`, where each link leads, renamed whenever any route's code changes) is named alike, in the page's attributes and in its inline modules' imports, read with the analyzer; what NEW answers at each file OLD's page names (assets compares them); every file the build's manifest says it can load (its packs, first use and render, and its stylesheets, from `interaction-closures.json`); every other same-origin file its parsed HTML loads, by its bytes; the code hash of every module it can run; the responses it fetched at load, fetched again; and every GET its pages sent their own server from script during the check (a search a click asks for), by path and query, with the answer's status and hash as the browser read it, fetched again (`answered` in `src/check/browser.ts`);
- OLD's HTML for the route;
- the Markless packages the port names;
- the check engine's code: the declaration closure of `runCheck` (`src/declaration-closure.ts`), read from the files, so a converter, parts or other command's change leaves it alone, and no git or clean checkout is needed.
- the run's options: every check flag by its value, in any order, except where things are read and written, how many run at once and for how long, the route list and reuse itself (`UNKEYED` in `src/check/check-args.ts`); `--site-targets` counts by what the file holds. The pipeline's selection keys routes with the flags check.yml's shards will run with.

A route whose result is not reused is checked, and each stage of it (a row: the page load, the forced states, the journeys, the widget probes, the menus...) is answered from the row an earlier check observed while all of these are unchanged (`src/check/stage-reuse.ts`):
- the route's served state, both sides, as above but without the checker's code; and the server answers the rows' pages read (`answers-<route key>.json` beside them), each fetched again before any row is read;
- the run's flags for the route: every check option except the run's own bookkeeping (`NOT_FLAGS` in `run.ts`: the route list, concurrency, report folders...), the original's dataset by its ids, the route's role, whether it is a template group's lighter member, and the layout owners the run worked out;
- the code of that stage: its producer in `liveProducers` (`run.ts`), the local helpers it reaches, and the declaration closure of everything those reach, plus the harness every stage runs under (the browsers and side settings `runCheck` builds, the watched run `liveRouteCheck` hands the producers, `record-server.cjs`), read with the analyzer (`src/check/stage-code.ts`). A change to the menus producer changes the menus stage's key and no other;
- the request the judge made of the stage, which the judge works out from earlier rows;
- the page-load row: every stage after the load reads its captures, so a load observed again gives every later stage a new key.

Inside a route whose served state changed, the journeys are taken back control by control (`src/check/journey-reuse.ts`, kept in the route's `journeys/`). As each journey is replayed on the new page, the checker records what it used: the markup of each control its steps act on and the computed style of it and everything inside it, read once the page loaded, and every script the browser ran a function of between the first step and the last (V8's precise coverage), each as the pack the build's `interaction-closures.json` says that file holds, with a hash of the code of the pack's members that this route's handlers can run (the route's interaction closures): a member no handler of the route can reach, another route's code bundled in the same pack, is left out, and one that becomes reachable counts from then on; another same-origin file by its bytes; an inline script of the page by the text of all of them. The router's link table is left aside: it says where links lead, the other routes' code. The next check replays a journey again unless every control prints the same on a fresh load of the page, every pack it ran has its members' code unchanged, the files and inline scripts it ran are the same, and the route's server answers are as they were; then it takes the replay back. Anything unreadable is replayed: a step that acts on the whole page (a key where focus is, a click outside, a scroll, live updates, a cycle, a journey from another page, one that ends the session), a control not found, a pack with no code hash, a file that does not answer. On the 2 measured shadcn routes, 169 of 251 journeys (67%) act only on controls (measured); the rest are theme cycles (60), keys where focus is (17), typing (1) and races (4). Only the new page's replays of the route's own journeys are taken back; the old page's side comes from the original's dataset or the old-side cache, and arrivals, dark-mode replays and the session-ending journeys are replayed. Why that is sound: what a journey does on the new page is decided by the markup and styles of the controls it acts on, by the server's answers, and by code that runs; code runs only through the route's handlers, and the interaction closures list every module any of them can run, so a module outside them cannot change a journey, and one inside them that changed reruns every journey whose packs hold it. It fails where a module runs that no handler reaches: a pack's members run their top-level code when the pack loads, so another route's module with a load-time effect (a global listener, a patched built-in) bundled in a pack the journey ran can change it unseen; and where the closures are wrong (an import the build's analyzer could not follow, which leaves the route with no key and so checked in full). What this cannot see: a change elsewhere on the page that moves, covers or reorders a control (layout, stacking, focus order), a style that reaches it only through a pseudo-element or a sibling, and a page-wide listener added by code that did not run during the journey. The reuse audit below checks a seeded share of routes in full and fails on any difference those make.

The judge always runs again from the rows, so a change to judging (any `*-compare.ts`, `route-judge.ts`) observes nothing again. The bot-wall stages and `locate` (which reads the source folders) are observed every check. A stage whose producer threw keeps no row, and a route's rows are kept only when its check ran to its end (not cut short by the network or a bot wall, and not `--only`), or, for a route stopped at its time limit, the rows of the stages that finished before it: each was observed in full, and a stage that returns after the deadline closed the route's pages is never kept. Stage rows are not kept for a signed-in role, a sliced route or a check on recorded data (`--data`). Each route has a folder of its own in `<dir>` (`routeDir` in `ship-key.ts`): its kept results (`result-<key>.json`), its stage rows (`rows/`, their screenshots and bodies in `rows/blobs/` by content hash) and its run-level measurements (`run-stages/`). Reading an entry marks it used. Each route checked prints `--reuse: <route>: n stage rows reused, m observed (stages)`.

The run-level stages (Lighthouse, PageSpeed Insights, the slow network, navigation timing and first-click waste) are measured per route after the routes are checked; with `--reuse` each route's measurement is taken back (`src/check/run-stage-reuse.ts`, kept in `<dir>/run-stages/`) by this rule: **when what both sides serve for the route is byte-identical to when it was measured (its served state, as in the route key), the stage's own code is unchanged (the declaration closure of the functions it calls, `RUN_STAGES` in `src/check/stage-code.ts`) and the options it measures with are unchanged, its result is the one measured then.** Unchanged inputs give the same verdict: a timing measured again on them only adds the noise of another sample, and its verdict was already judged against the old page's own spread. Navigation timing moves between pages, so the served state of every route the run measures counts for it. A measurement that could not be taken (unavailable, skipped, failed) is never kept, and nothing is taken back when `--header` or `--cookie` route the bypass around the throttling proxy. Each stage prints `--reuse: <stage>: n of m routes taken back`.

Every check that reuses is audited (`src/check/reuse-audit.ts`): a seeded-random one in twenty of the routes reused whole (at least one in a run on one machine; in a shard, each route on its own by the run's seed, so the run audits one in twenty in all) is checked in full and compared with its kept result, and a seeded-random one in twenty of the routes checked is, when it took any stage row back, checked a second time with none and compared with itself. Findings are compared by dimension and check (numbers in their messages aside), leaving out the run-level dimensions (`load`, `navigation`), which a run either takes back by the rule above or measures afresh. A route whose full check differs is checked in full once more: a difference fails the run (exit code 7) only when the second full check agrees with the first and both differ from what was reused; a difference the two full checks do not share is the checker's own run-to-run noise, which reuse had no part in, and is listed as such per finding without failing the run. Both lists are printed and kept in the report's `audit`; the seed is printed (`--audit-seed` repeats it). In the pipeline, `check-select` picks the audit's share of the routes it reuses (seeded with the run's id) and names them in the targets as `audit`, so the shard that checks them compares them. The audit is what covers what no key holds: an answer the server gives a request that is not a plain GET (a POST, a GET whose answer could not be read), or a page-wide effect of code reached some other way.

Known widenings, each a rerun and never a wrong reuse: the widget probes read the parts' selectors from `parts/`, so a part change that changes a selector changes the probes stage's key; a pack shared by many routes changes every one of them when any member does (the page weighs it).

In CI every run reads and writes one store whatever its ref (`scripts/reuse-store.ts`): each route folder as two release assets, its results on the release `check-reuse-<site>-results` (what the pipeline's selection fetches for every route) and the rest on `check-reuse-<site>-rows` (what a shard fetches for its own routes). check.yml's merge sends back each route folder a shard changed, first dropping every entry no check used (read or wrote) in 30 days. Release assets, not the Actions cache: a cache saved by a pull request or a branch is visible to that ref alone, a branch cannot write what other refs read, and the cache is one 10 GB for the repository. Measured 2026-12-07 from a Mac: a 20.8 MB asset uploaded in 2.2 s and downloaded in 1.2 s, a 2 kB one in 1.4 s (upload, with the old one deleted) and 0.43 s (download); the store fetches 12 at once. The shadcn port's rows of 2 routes took 21 MB compressed, so its 612 routes take about 6.4 GB (estimated), about 10 MB a route. Two runs writing one route's folder at once: the last stays, and the other's entries are observed again.

Why reuse rarely hit before (measured 2026-12-06): the checker's part of the key was the git trees of all of `src/` and `scripts/`, and 41 of the 44 commits on `main` from 2026-11-22 to 2026-12-06 changed them (8 changed `src/check`); every reuse cache was saved from a pull request or a branch, which no other ref's run can read (none of the last 200 pipeline runs ran on `main`); and the first whole-site run kept nothing because every shard hit its time limit (fixed by keeping each route as it finishes). The old side's cache (`src/check/cache.ts`) is keyed by every file of `src/check`, so it too starts afresh after any checker change.

What reuse saves, and what it cannot (shadcn port, 612 routes; a full check is about 235 runner-hours, estimated):
- A change to one checker stage reruns that stage. Measured 2026-12-07 on 6 routes (run 47874504694, a change to the menus stage): 1 of 21 to 22 stage rows observed again on each route, the same findings as a full check, and a route's check step took 9 to 46 minutes instead of 68 to 116.
- A fix to one part reruns the routes whose served state it changes: about 96 routes on average, about 37 runner-hours (estimated from build c809812d's interaction closures). The median part module is on 2 routes and 147 of 213 are on 10 or fewer; the 21 part modules in the pack every route page loads (`shared`) reach 608 routes each, so a fix to one of them costs nearly a full check.
- A rebuild after broad fixes reruns nearly everything, and should. Measured 2026-12-08 on the two builds of that range (0f2fba84 and c809812d) converted again with stable names (#899) and built in one folder: 4 of 612 routes serve byte-identical state; 6308 of 37652 modules changed; and 0 of 516 route pages load packs whose runnable code is unchanged, so every journey reruns too. What changed is real: the `shared` pack holds parts fixed in that range (dialogs, popups, drawer swipe, choices), `body-after` data that every page carries changed, and every page's combined stylesheet changed. Before stable names, renumbered layers and shared components also renamed about 2195 converted files at every such rebuild; they no longer do. A build writes its own folder into its module code, so two builds compare only when built in the same place, as CI builds every port.
- Journeys are not keyed on the code they ran, only on the packs it sits in, and that is deliberate. The journeys stage is 30% to 34% of a route's check (measured on two routes: 457 of 1534 s, 499 of 1485 s), and the new page's replays, the part reuse can save, about 10%; every other stage of a changed route reruns anyway. So keying journeys on the modules they ran would save at most about 70 to 80 of the 233 runner-hours of that rebuild, and likely nearer 23 or less, since its changed shared code (dialogs, menus) runs on every page's header. It would also need each module's byte range in each built file (the build has no source maps, and `byte-attribution.json` gives sizes, not positions): matching the text of the functions a journey ran is not sound, as the minifier renames top-level names when a file changes.

A live embed (an iframe or plugin from another origin, or a video) is compared by what the page
controls of it: the element, its address (origin and path), its attributes (size, `loading`, `allow`,
`sandbox`, `title`, `autoplay`, `controls`...), its size and its place; what plays inside it is masked
in every screenshot on both sides (a video is also not painted while the screenshot is taken: a full-page
capture can draw its frame a few pixels off its box, outside the mask), and the requests, frames and scripts its own document makes are the
third party's, left out of `network` and `weight`. A port that drops, swaps, resizes or moves an embed
is red in `rendered` (`embed #1 <iframe>`). What a page's own code fetches from other origins with a GET (a widget's script and
the API it reads, such as the GitHub star button and api.github.com) is fetched once per run and every
load, old and new, gets that answer, so a rate limit that starts part way through a run cannot make one
side differ; an old side from the cache hands the new side the answers it read. Journeys and the timed loads fetch
nothing new from other origins, but a data call the page's load already made, or one to a host the old source's API clients
name (with `--source`), gets the run's one copy of that answer there too: a single-page app reading its own API on another
host is explored as the app, not as its error screen.
A text line that differed between old loads may vary only in the characters that varied there, and
only within the same kind of character (digits stay digits); everything else must match.

With `--reuse`, each route also appends its tally to `.migrate/stage-reuse.jsonl` (`src/check/stage-tally.ts`): the stages it took back from kept rows, the stages it observed, and whether its kept rows could be read at all (they cannot when the new app's server now answers one of their GETs differently). check.yml's merge job reads every shard's tally lines and the merged report (`check-shards.ts reuse-account`) and writes to the run summary how many routes were reused whole and, per stage, "reused N of M" (CLAUDE.md, rule 1).

#### Values drawn at random

Both sides get the same seed, but a port draws its random values at other points of the stream than the original
(one more or one fewer draw before it is enough), so a token the original makes with `nanoid()` or `crypto.randomUUID()`
(in a link, in local storage, in a request) would never match the port's literally. The second old load and the second
old run of each journey therefore use another seed. A word (letters, digits, `_` and `-`) that differs between the first
two old loads, sits alone between words they share, and is exactly the same in the third load (same seed as the first)
was drawn at random: it came from the seed, not from the server or the clock. Such a value is compared by its shape:

- where it is written: the rest of the line or field around it must match as before;
- its alphabet: the kinds of character the old draws held (digits, letters); draws that mix letters and digits are an
  id's alphabet, which may also hold `_` and `-`;
- its length: between the shortest and longest the old draws had. A draw of letters alone (no digits, `_` or `-`) is a
  word picked from a list (a name such as "Incredible Sparrow"): picks differ in length, so it may have any length of 1
  or more.

A word that sits alone between words every old load shares but differs in all of them, the third load too, was not
made by the seed (a key from the browser's crypto, or a value the page drew at another point of the stream than its
replays). When its values mix letters and digits (an id's alphabet, with `_` and `-`), it is compared whole: the same
place in the line, that alphabet, any length of 1 or more. It is not held to differing. Other values that differ in
every load (a time, a count) are compared piece by piece as before: digits stay digits and the words around them are
exact.

A port that writes no value there, or one of another length or alphabet, is red. A port that writes a fixed value of the
right shape is red too: where the old loads hold such a value of 4 characters or more, the port is loaded (or the
journey replayed on it) a second time with the other seed, and a value that is the same both times is reported as
changed. A shorter one (a die roll) is held to its shape only, since two seeds can roll the same number. This costs a
third old load or replay where the second one differed (as before for any noise) and one more new load or replay only
where the old side drew such a value. Screenshots and computed styles count as noise only between the loads with the
same seed (the first and third), so a canvas or a colour the page draws at random stays compared. A route's journeys
checked in slices across jobs replay with one seed and compare such values as before (literally), and so do old loads read
from the original's dataset (`--original`), which were all produced with the shared seed: all three count as noise.

| Dimension | Compared |
| --- | --- |
| `http` | status code, redirect chain, content type (an old single-page app that moves to another address in the browser as it loads, and a new server that redirects to that same address, give the same answer, on the route, its other trailing-slash form and in the route list); and that the new page carries none of the markers an old framework's runtime writes for itself (flags such as `data-has-hydrated`, `data-reactroot` or `data-server-rendered`, head-manager attributes such as `data-rh`, data scripts such as `__NEXT_DATA__`, Astro's component wrapper elements, a `<meta name="generator">` naming the old framework), in the served HTML or once loaded, unless the new page runs that framework itself (a rebuild, not a port); the old page carrying them is never a difference (the list is `RUNTIME_MARKERS` in `src/check/residue.ts`) |
| `auth` | with `--auth`: whether each role is let in or turned away, and where to; the cookies signing in sets, by name and attributes, and the local storage keys it leaves |
| `rendered` | accessibility tree and visible text |
| `visual` | full-page screenshots, outside the noise mask, and screenshots in every forced CSS state |
| `seo` | title, description, robots, canonical, Open Graph, Twitter, hreflang, JSON-LD (as data) |
| `assets` | public files still served at the same URL with the same type (a file counts as build output only if its name carries a content hash that the built HTML, JS or CSS refers to); images at each position decode to the same size, and again at each width once the page was scrolled through and every picture had loaded (a lazy one below the first screen included): a picture the new page fails to load or decodes to another size, one broken on both sides (its source failed for the old page too, and it is still a picture missing from the page), one drawn at another size, or another file of its srcset is red (`image #2 /below.png (every picture loaded)`); a video whose source never loaded, or whose poster never did, is not alike one that did, and one broken on both sides is red too; a picture or video reached in place that never loaded is a difference from a fresh load of the page in the navigation check (`--no-media` leaves out the second reading); the font file that renders each element's text, by content hash, so a renamed family is not a difference and a swapped file is |
| `css` | computed styles of every visible element, paired by accessibility role, name and landmark path, in the default state and in every state the old stylesheets style (`:hover`, `:focus-visible`, `:checked`, `[open]`, each viewport and container width edge, `prefers-color-scheme`, `prefers-reduced-motion`), each difference traced to the old rule's selector, file, line and column |
| `a11y` | axe-core violations (the new page may not add any), landmarks, focus order by Tab (a frame is one stop, however many stops its own document has), animations under reduced motion, and every keyboard path (Enter and Space on controls, Escape and ArrowDown in what they open). Each pop-up or composite widget (combobox and select, menu button, dialog and popover trigger, tooltip, disclosure, tabs, listbox, menu, menubar, radio group, slider, tree, grid) also runs its WAI-ARIA keyboard sequences: opened, moved through, chosen from, closed by Escape and by a click outside, and reopened, with the focused element, the value and the highlighted and selected items compared after every key (the first 2 widgets of each kind, at most 12 a route) |
| `i18n` | `lang`, `dir` and text direction, the formats of dates and numbers in the text, and the page each Accept-Language lands on |
| `behaviour` | interactions explored on the old page and replayed on the new one: the URL, what appears and disappears (a link naming the page's own origin, the one it was served from or the one its og:url or canonical names, read as a path), app requests (method, path, body shape; on a step that navigates in place, the reads one side made in the browser are left out when the other fetched the next page from its server, a router fragment or an RSC payload, as what that page reads is its own route's check), console errors, live-region announcements, focus and what the page keeps in the browser (localStorage, sessionStorage and IndexedDB keys, cookies with their attributes) after each step and after the page loads, how the page answered each step where a visitor sees it (the viewport's pixels before and after the step, outside the used control's own box and the scrollbars' strips (whose thumb follows the page's height, not what the step showed), and its widgets' state: ARIA values and selections such as `aria-valuenow`, `aria-expanded` and `aria-selected`, `open` (a state first given to an element the step put in, as it mounts, is part of it appearing, not a change), and a track or list that moved by its transform or position or scrolled), red when every old run answered and the new page did not (`answers with: region (carousel) "Gallery" moved | the view changes at (0, 96) 320x96`), where a change of the new page that reaches into a region the old page changed answers it only by covering at least half of it (a tab's underline sliding inside the region where the old page also swapped the panel below it does not), and a region every old run changed that the new page leaves as it was is red by name (`does not change tabpanel "Picture"`), red when the new page shows views no old run showed between the step and its result (the painted text read once a frame: a loading placeholder, a list emptied and filled again) for 100 ms or more, confirmed on fresh runs taken one side at a time, where a step several journeys share (the same steps from the same start) is one test judged once for all of them; how long a placeholder both show stays up is the server's speed, left to `responsiveness`, also red when the new page shifts its layout more during the step (its layout shift score as CLS counts it, without shifts within 500 ms of an input (`hadRecentInput`), or a large part of the page jumping further after any shift, Chromium run with scrollbars shown so scroll-lock padding counts) or shows its first change more than 100 ms and 1.5x later after the input; a page with a contents list (in-page links in a nav or aside) is scrolled to each linked section and what marks the current one is compared; a surface that answers the pointer moving over it (a chart) is pointed at across its width, and smaller parts that answer the pointer coming over them, click or no click (a feature label whose mouseenter switches a preview), no link or form field, are pointed at one after another, at most 12; up to 30 journeys run again after arriving at the route in place from another page (a sibling page first); and what each step changed on `<html>` and `<body>` (attributes, class names), in the page's background, text colour and colour scheme, and in stored values (`html data-theme: light → dark`, `localStorage theme: "light" → "dark"`); a control a click uses that stays on the page (one whose use only stored something too) is used three times in a row (a dialog it opened closed with Escape in between), and when the journey stored something (a key, cookie or value it changed, or any write the old page made through Web Storage, IndexedDB or `document.cookie` during a step, counted as it is made: a record put into a store that was already there, a long value changed past what the state lines show) the page is reloaded and the control used once more, every step compared, so a toggle whose second use differs is red at `(step 2 of 5: use 2)` with what each side changed step by step; what a control opens (a dialog, menu, listbox or popover) is also closed by Escape, by a click outside it and by Back when opening it added a history entry, then opened again, and what a close button closed is opened again; a control that stored something is used, then a link is followed (to a page the new app serves, else to this page again) and the page reloaded there, comparing only what the control changed (how the new page loads is the navigation check's); a cycle that changed how the page looks (its background, text colour or colour scheme: a theme or mode) is run again with the OS in dark mode, where a three-way light, dark, system toggle starts from dark, and is reported as `..., with the OS in dark mode`; what a step changed on `<html>` and `<body>` attributes and class names is shown but not compared, since a library's own markers are among them; a step that only reorders nodes (a sorted table) reports which nodes moved; and coverage: every interactive element of the old page, including what a click reveals, is used by at least one journey. Interactive means a native control, an ARIA widget (tab, option, menuitem, switch, checkbox, slider, treeitem; a column header that sorts or takes focus; a row or cell of a `grid` that takes focus or is selectable, the first two of each grid exercised and the rest counted as covered by them) or any element that listens for clicks or keys itself (Chromium's `DOMDebugger.getEventListeners`, or the handler props React, Vue, Svelte and Solid keep on the element when they delegate to the root), found again on the new page by its exact text or label, or, with neither (a chart's bar, a grid's icon button), by its structure and position: its tag, the roles and landmarks around it and its place among the shown elements of that tag there, which its name in the report says (`clickable <rect> #2 in main>figure>svg (no name: matched by structure and position)`). Headers are clicked and pressed Enter on, rows pressed Space, Enter and ArrowDown, cells arrowed through, sliders moved by key, and the first two links of a group to pages of the app race (the second clicked 60 ms after the first, before its page arrives, and the first followed by Back 60 ms later), where the page the race ends on must show what a fresh load of that address shows (`against a fresh load of where it ended: shows + heading "Ada Lovelace"`: an answer that came late and won), the first search box is typed into key by key 150 ms apart, filter boxes a click reveals are typed into (main content, tables and forms first, until `--journey-budget` runs out), and one that is not keeps the route red until a person accepts it; keyboard journeys and repeated-use or closing sequences the budget left out are red too (`not exercised: 3 keyboard journeys`), so a short budget never passes for a match. Past the first two, alike controls in one region (each demo's Copy, each row's menu) are used one after another in one journey; what one opens is closed before the next, by Escape where that closes it on the old page, else by a click outside after it, and both pages replay those steps. A control whose box centre is a gap between what it draws (an axis' tick labels) is clicked on the first part of it the pointer reaches. A control the pointer cannot reach is scrolled to the middle of the viewport, focused, its holder hovered (a menu that opens on hover, a button that takes the pointer only then) and what covers it dismissed (Escape, then the covering layer's Accept, Close or Dismiss button); one still unreachable is reported with why (`occluded: covered by div.banner "We use cookies"`, `hidden: inside ul.sub: display: none`, `offscreen`) and is accepted automatically when the new page refuses it for the same reason. A control the old page lists but check could not find again or that never settled is tried once more with more patience (6 s instead of 1.5 s per step, on both sides), and stays red when it still cannot be driven: what it does was compared nowhere. Every page gets these journeys, whatever its template group. Controls that end the session or delete (Sign out, Log out, Delete, Remove) are used too, after every other journey, each in a session of its own, and count as exercised: see Writes below; a shared header or sidebar control is exercised by the first route of the run that has it, and every route sharing it carries its result. On the new app a journey that reaches a page not switched yet (`.migrate/switched.json`) is sent to that page on the old app's own origin, as the front door would send it, and runs there exactly as on its own host (with the old side's sign-in), not as the new app's 404; what that page keeps in the browser is the old app's, on another origin, so it is not compared there, and a console error it logs that the old app also logs on a plain load of that page is the old page's own, not the port's. Every control a journey clicked on the desktop is also tapped with a finger on a freshly loaded page at phone width, on an iPhone in WebKit and an Android phone in Chromium (touch input, the phone's user agent), old and new, each tap read once the page is quiet as after a journey's step (no request in flight, no timer or animation of up to a second due, the DOM still), so an answer the page sets on a timer is read: a tap the old page answers that the new page answers with nothing, or with other content or another page, is red (`tap button "Menu" on an iPhone (WebKit)`: a handler that listens for a mouse pointer alone); what the old page varies between two taps is not compared; every tap keeps what happened inside the page (the element under the finger and whether it is the control, the listeners the page had attached for a tap's events on the way from it to the window, the events the tap dispatched with whether the page cancelled or stopped them, the page's listeners that ran, and when, from the navigation's start), shown on a red tap for both sides without its times; `--touch iphone` or `--touch android` keeps one phone, `--no-touch` leaves it out; with the original's dataset (`--original`), the old page's first tap of each control per phone comes from the dataset's `touch` table and only the new page is tapped for the first pass (the rounds of both pages in turn, where the first taps differ, are always tapped live; a control or phone the table lacks, a recording without the table, or a route whose loads or journeys are live, is tapped on the old page live) |
| `network` | every request the page makes, in the browser and, when the server runs the request recorder, while the server renders it: method, URL (the app's own origin, ids, timestamps and cache-busters normalised, query keys and values kept), body shape (a GraphQL query by its text, without the `__typename` fields Apollo Client adds below the root), how many times, and which response fields the page shows; a request an old single-page app makes in the browser that the new app's server makes while it renders the page (the recorder on the new server, a static host for the old) is the same request, moved, compared by count and fields there |
| `data` | non-page endpoints as data, with the same noise rules as pages: feeds item by item (keyed by guid, id or link), JSON field by field, `/.well-known` files, the manifest; robots.txt lines and sitemap entries count as `seo` |
| `weight` | JavaScript on the wire and run at load (Chromium coverage), not counting what a third-party embed's own document loads; red when the new route is heavier |
| `load` | page load as PageSpeed Insights measures it, after every other check, on one page per template group, as the anonymous visitor. **PageSpeed Insights** (mobile and desktop, `--psi-runs` a side, default 5, old and new in turn) on the deployed URLs, with the key from `PSI_API_KEY`, the project's `.env` or `setup --psi-key`: when it answers, its verdicts gate the route and real users' field data (Chrome UX Report p75) is shown. Without a key it runs on the shared keyless quota, best effort, retrying a 429 with backoff, and when Google still refuses it says `PSI unavailable (quota), using PageSpeed-equivalent (lab)`; it never fails silently and never blocks on a key. **PageSpeed-equivalent (lab)**: Lighthouse mobile here with PageSpeed's settings (Moto G Power emulation, 150 ms RTT and 1.6 Mbps, 4x CPU), applied for real rather than simulated: on a load over loopback the simulation adds to its predicted paint each font or image that happened to finish before the observed one, so one page's first paint landed at one of several moments run to run (`--load-cpu calibrated` simulates, at the slowdown this machine's benchmarkIndex calls for by Lighthouse's calculator; `--load-cpu <n>` fixes the slowdown), `--load-runs` a side (default 5, at least 4; as many again when a metric is worse than its floor but not yet beyond noise). It runs in the installed Chrome stable when there is one, else Playwright's Chromium (`MARKLESS_MIGRATE_CHROME` names another), and gates the route when PageSpeed Insights cannot. Each metric (FCP, LCP, Speed Index, TBT, CLS, score) is compared by its median: red when the new median is worse by more than its allowance (FCP and Speed Index: the old page's own spread between two halves of its runs, or one 60 Hz frame; LCP max(100 ms, 5%), TBT 50 ms, CLS 0.02, 3 score points) and a one-sided exact Mann-Whitney test puts the two sides' runs apart, the route's metrics sharing one significance by Holm's step-down (family-wise p < 0.05). A first paint or Speed Index whose runs on either side fall in separate clusters is red as inconclusive, the clusters named, unless the difference is wider than that side's whole spread. On the slow network (each browser and network profile, a cell) the first painted frame, the largest paint and the first click answer are compared the same way: a cell is red when the new median is later by at least max(33 ms (two 60 Hz frames), 5% of the old median, the old page's own spread between two halves of its runs, the instrument's step) and the Mann-Whitney test gives p < 0.05; with 4 runs a side two identical pages drew 20 ms gaps the test alone called significant. The failure names each side's LCP element, its breakdown, the requests that began before the LCP, the HTML size, render-blocking files and the scripts that ran longest; report.html shows the median run's filmstrip. Image loading is checked on every route, from where each image was drawn at each viewport once the page settled: an image no first screen (desktop or phone) shows that still loads with the page (not `loading="lazy"`, or preloaded in the head), a first-screen image held back by `loading="lazy"` (unless a head preload fetches it where it shows), and a phone first-screen image whose one file is more than twice the width a 2x phone needs for its box (no `w` srcset) are each red when the file is 10 kB or more and the old page does not load that image the same way (one it loads the same way is listed as an improvement, not red), with the fix: every request that starts before the largest paint shares the phone's bandwidth with it. A check with `--header` or `--cookie` reports page load as not measured, since Lighthouse would send them to every host it loads. `--no-load` leaves it out, `--no-psi` leaves PageSpeed Insights out; `--only load` (on `check` and `run`) measures it alone, a partial run where every other dimension is not compared |
| `responsiveness` | the first use of every control the journeys exercised, and every internal link they followed, timed on a fresh page load, old then new, at desktop speed and on a 412x823 touch page with the CPU slowed 4x (`--cpu-throttle`). 4x is a machine speed, not a factor: the stage reads the runner's benchmarkIndex as Lighthouse computes it (the middle of three readings, about 3 s) and applies 4 times that over 3,450, the middle of nine hosted runners on 2026-12-07 and 08 (2,541 to 4,155), so a runner 1.4 times slower is slowed 2.95x and a faster one up to 4.82x; rows keep the name `4x CPU`, and the report shows the slowdown applied. On one fixed 4x the slowest runner timed the label page's port alike where the others timed it slower by half. A first interaction that would pass whose old runs (four or more) scatter more than 14% about their middle run (twice their median distance from it) is `not measured on this runner`, a row like a failure that keeps the route from passing, never green: on those nine runs every control whose verdict held scattered at most 11% where it passed, and every pass that hid a port slower in other runs scattered 15% to 43%. See below |
| `motion` | the transitions and animations each interaction starts, old vs new, with motion allowed and the clock running in real time: the last step of every journey that stays on the page, hovering and keyboard-focusing each control a journey used, and scrolling down one screen. Each transition, CSS animation, Web Animation and style a script writes frame by frame is recorded with its element (paired as the other dimensions pair them), properties, duration, delay, easing and iterations, and media an interaction plays. A transition cancelled before the frame after it started painted (a router turning transitions off on the nodes it kept) never moved on screen and is not recorded, here or in the journeys' check that kept content does not morph while the page changes. Red when the old page animates and the new one jumps, when duration or delay differ by more than max(20 ms, 10%) or the easing differs, or when only the new page animates. Every animation an interaction starts is also held at the same moments on both sides (0, a quarter, half and three quarters into the old page's longest animation, and each old animation's last frame and the frame just after it ends, where each page's own end handlers have run), and each element that animates is compared there: shown or not (transparent counts as not shown), its opacity within 0.1, and how far it has moved or grown since the first moment within 2 px (`frame of generic (body/div)`: `old at 150 ms, just after animation exit of generic (body/div) ends: not shown`, `new: shown at opacity 1` is a dialog's backdrop that pops back after its own fade because the new page hides it only when the dialog's longer exit ends). After every journey that opened a dialog, menu or popup (once per alike opener), Escape is pressed and recorded too, so each one's exit is compared whatever the per-route cap leaves out (`maxDismissals`, 16). A canvas on the old page's first screen (a Rive or WebGL hero, which runs no CSS animation, writes nothing to the DOM and is masked as noise in screenshots) is recorded from the start of the document for 6 s, about 30 times a second, twice on the old side and once on the new, and each new frame is matched with the old frame it looks most like: the lag that lines them up is reported as the start-time gap, with how far it spreads, and the canvas is red (`canvas frames from load`) only when the best-matching frames differ by more than twice what the old page differs from a second load of itself (at least 0.5% of the canvas), so a drawing that only starts at another time is reported in `motion.canvases` and not flagged. An interaction that differs is recorded again on both sides, and stays red only if the new page's second recording differs too; every interaction that moved is replayed with `prefers-reduced-motion: reduce` too, where both must agree. report.html shows a filmstrip of each interaction that differs: five frames, old above new, at the same offsets into the old page's longest animation (held and stepped, so frames do not depend on timing). An interaction whose write the checker held back is left out (listed under skipped): what a page animates after a write follows the server's answer, and each app reacts to the checker's empty 204 in its own way (an optimistic toggle undone, a toggle that waits for success), so its motion is compared only when writes are sent; its hover and focus still are. Before an interaction is recorded the page settles (timers due within 3 s fire, finite animations end), then every loop, including one that has scheduled itself only once by then, is held with the timers it scheduled (a poll's fake server answer), and what those changed is undone with it, so both sides are held at the same phase whatever their load times; loops are held at their start while interactions are recorded, so what a loop keeps doing is not counted as an interaction's motion, and are compared on their own: each attribute, text or child list a loop kept changing, on the same element, at its period within max(20 ms, 10%) (`loop on generic "Toggle Demo"`), red when the new page lacks the loop or adds one. What moves with the scroll position is read at every width: the page is scrolled down in eight steps and back up, what each position starts is finished or waited out, and each element's own transform, scale and opacity is read there (a card that fades and slides in as its section enters the screen and out as it leaves, a framer useScroll mapping), on two fresh old loads and the new one, only where the first old load moved anything; an element the new page shows otherwise at a position where both old loads agree is red (`scroll-linked motion of div.card`, `scrolling up 25%: x,y,scale,opacity 0,40,1.00,0.00`). Each dialog a journey opened (at most 4) is opened again at every width with motion allowed and closed with Escape, its box and opacity read each frame: its box once open against the viewport (within max(4 px, 2%) of the old page's: a sheet that fills a phone where the old page keeps a margin is red), and whether its opening and its closing move and for how long (within max(60 ms, 30%); one that appears or goes at once where the old page animates it is red), held to every old run. `--no-motion` leaves the interactions out |
| `feel` | how each press feels beside the original with 0, 100 and 300 ms added to every request: later answers, waits for the network the original does not have, missing or cut fades, flashes, jumps, parts built again, lost focus. See [Feel](#feel-each-press-beside-the-original) |
| `navigation` | the new app alone: a page reached by an in-place navigation must be the page a fresh load of its URL shows. One page per page shape (its layout, external scripts and number of inline scripts, from the served HTML; at most `--nav-destinations`, 40, layouts taken in turn) is reached by clicking a real link (one the checker adds when no page links there) on `--nav-entries` (2) other pages, other layouts first, and once more after using the entry page's control that keeps its state in the browser (a theme switch: a button whose click changes localStorage or a cookie); then the destination's own controls are used (that switch twice, then one control in the content), then back and forward. Each moment is compared with a fresh load of the same URL with the same kept state: `<html>` and `<body>` attributes, the head, the stylesheets that apply, the DOM, key computed styles, a screenshot (canvases, videos and embeds masked; what changed on its own within a second of the fresh load left out), the script files that ran, the globals the page's scripts define, and console errors. A link that loads a whole new document is a fresh load already and is not compared, nor is a swap the page's own code (htmx's `hx-boost`) made instead of the router. A difference the old app shows too when reached the same way is its own and not reported; `<html>` class and data-* attributes are also compared with the old app's, fresh (`rendered`) and reached in place. Every frame of the swap is recorded too (the compositor's painted frames and, each animation frame, the theme, where each landmark sits, how much text each holds and the styles on <body> and the first heading), and a frame that shows neither the page before nor the page after is red: a theme flash, a layout of its own, a region both pages fill left next to empty (`blank region during the swap`), or text in styles neither page has (`styles during the swap`: the next page in before its stylesheet). The plain swap to each destination is recorded again at phone width (`in place from / at 390 px`), and a frame the old app's own swap also shows, recorded up to three times, is its own. Catches what Markless 25196c52 (a swapped-in page's scripts not run: `htmx is not defined`) and 8d7669f8 (the homepage's `data-theme` kept on the next page, so turning the theme back to light left it dark) fixed. `--no-navigation` leaves it out |

### Responsiveness: the first interaction and the next page

Owners feel a slow first click on a phone, not on a fast laptop, and in resumable frameworks the handler
runs after the event, so Event Timing alone under-reports. For each control, check loads the page fresh,
waits until it is quiet, watches 300 ms for nodes that change on their own (a clock, a carousel), then
uses the control with real input (Playwright mouse or touch, keystrokes for a text box) and times the
trusted `pointerdown` (or first `keydown`) to the next frame after the first DOM change it causes, or
Event Timing's `duration` when that is longer. It also records what the interaction fetched (code, data
and other files, with bytes; a fetch is code when it is a script or JavaScript or WebAssembly), scripts
first evaluated (a runtime starting) and long animation frames with their longest script, then uses the
control again on the same page for a warm figure. A link that navigates in the page is timed to the
frame after the main content changes; a link that loads a new document, to that document's first
contentful paint (both clocks are the documents' own `timeOrigin`), with the document's server time
(the checker's first fetch of it, the whole answer, network included), the same document fetched again
straight after (a cold server function shows as a big gap; an idle function cannot be forced cold from
here), its HTML bytes, what the host says about it
(`x-vercel-cache`, `age`, `cache-control`) and the prefetch hints the old and new page had when the
pointer went down.

The network is the same on both sides while timing, so an old app on this machine (a mirror answering in
1 ms) and a new one on a CDN (40 ms away) compare as apps, not as hosts: every GET a timed page makes is
fetched from its app once per route (`route.fetch`, cookies and all), and every load then gets that copy
`--network-latency` (40 ms) after asking, on both sides; other origins' files get the same delay. A run
whose interaction had to fetch a copy first waited on the real network, so the pair is measured again.
After a write reaches an app (writes are sent only to staging or this machine), its data GETs are fetched
again each time. Server time is reported beside the timings (`Network while timing: ...` under the
headline, and in each navigation's likely cause), not counted in them: a slow server alone does not make
a link red. Responses reach the page whole, so a streamed page gets no head start from streaming.

The new app is timed on its own, not through the front door; a link into a page it
answers with 404 is reported, not timed.

Every press is timed before the page's idle work, as a visitor who presses early meets it: from the
start of each timed load, idle callbacks (`requestIdleCallback`) and background tasks
(`scheduler.postTask` at `background` priority) are held on both sides, and they run only once the press
has been timed (the warm second press comes after them). So code a press needs that the page would
otherwise import only once idle (a deferred part, a router's idle prefetch) is code the press fetched,
on every run, whatever the machine's speed. Journey steps follow the opposite rule, for the opposite
purpose: they compare behaviour on a settled page, so before each step check waits for one background
task and one idle callback (at most about a second) and then for the network to go quiet.

A first interaction is red when it is slower than the old app's slower run by more than max(16 ms, 10%,
how much the old runs differed) at either
speed (with four old runs or more, than their middle run by more than max(16 ms, 10%, twice the runs' median
distance from it), which stalled runs do not move: on a shared runner one run in about thirty-five stalls for 2
to 7 times its length, and the slower run and the full range then held a page three times slower to green), over `--interaction-budget` (200 ms) at 4x, or fetches code (an interaction never fetches code in
Markless), unless the old app fetches code on the same interaction in every run and the new one fetches
no more (VitePress loads its search box and index when search opens). A control any run of which is
over three quarters of the budget at 4x, on either side, is timed in turn, old then new, to five runs a
side, and while its verdict sits near the budget (the new page's middle run within a quarter of it and
the old page's at most the budget) on until the budget is decided at 95% either way, at most fifteen
pairs; controls far from it (chain-of-thought's, 300 to 465 ms) stop at five, as before (timing them to
fifteen took that route's stage from 763 to 1,105 s to up to 1,557 s, and the route past its limit once): a pair counts against the
new app when its new run is over the budget and its old run is not, and the new app is over the budget
when most pairs count against it by a one-sided sign test (p < 0.025), so six of six, ten of twelve or
twelve of fifteen. One that fifteen pairs cannot put on either side of a half (the label page's "Month",
old about 200 ms, new about 230 ms) is not over it, as a slower-than difference that does not reach
significance is not slower; five runs left that verdict to chance from one check to the next. The budget holds wherever the old app meets it. Where most old runs of a control
are over the budget too, the new app is held to the old app alone: it passes when it is not slower than the old by the same margin and the same confirming runs,
and the report still shows both times (`/cli`'s "npm" tab: old 1,253 ms, new 1,248 ms, green). Code
counts when the interaction caused it or waited on it: what its handler imported, and the route's own
code it loads on the press. A `<link rel="modulepreload">`, `preload` or `prefetch` that was already in
the document when the pointer went down was started by something else (a router prefetching the links
in view while the page is idle) and is not counted, even when its download lands inside the timing;
if the handler then waits on it, that wait is in the time. A link is red when the next page shows later than on the old app by the same margin at 4x;
its desktop figure is reported. A control that exceeds once is measured again, old and new,
and is red only when both runs exceed (the slower is then kept). Being slower then stands only on five
fresh runs a side taken in turn, never the runs that picked the control (on identical pages those lean
slower by chance): the medians must lie apart by more than max(16 ms, 10%, the route's floor at that speed,
the 95th percentile of the old spreads read as above over its controls with four runs or more) and a one-sided
Mann-Whitney test must put the sides apart, the route's candidates sharing one significance (Holm). Five
runs a side whose medians lie apart but whose test does not reach 0.05 are taken to ten a side: one
stalled old run above every new run holds five a side at p = 0.075. In a seeded simulation with the
noise measured on hosted runs (`test/responsiveness-verdicts.test.ts`), identical routes of 10 controls
are red in 0 to 0.3% of routes and a control twice as slow in 99 to 100% (0.3 to 0.7% and 84 to 87%
before). The slowest control at each speed is
always measured twice so the report states how much runs vary. Up to `--interaction-controls` (16)
controls per route are timed, in-page ones first and at most 6 links; what was left out, and controls
reached only by keyboard or by choosing an option, are listed, and so is a control the phone layout
hides. Writes stay held back, so the time of an interaction that writes is reported but not judged (code
it fetches still counts). Whether a control's result is right is the `behaviour` dimension's business: a
text box whose typing changes no DOM on the new page is not red here. The summary, report.html and `status` lead with the slowest
figure on each side, `First interaction: old X ms → new Y ms (4x CPU)` and `Navigation: ...`, with each
route's slowest control and a table per route; `report.json` carries the same as `responsiveness`
(`interaction` and `navigation`, each `desktop` and `throttled` with `old`, `new`, `oldAt`, `newAt`, and
`routes`), and each route's full timings under its own `responsiveness`. `--no-responsiveness` leaves it out.

### Navigation timing: from the press on a link to the next page

Part of page load (`src/check/nav-timing.ts`, `src/check/nav-timing-verdicts.ts`). On the representatives of the
site's largest template groups (`--nav-timing-layouts`, default 3, chosen over every page of the site so each shard
times the same ones), a fresh visitor loads the page and follows two links of each shared navigation (the sidebar, a
nav, the header; at phone width a nav, the header and the content), each to a page not seen yet, then comes back to
the first of them by its link: first visits and a revisit. The links are chosen by walking them on the old app first,
as the cell's device presses: a link A on the page, a link B in the same region on A's page, and a link back to A on
B's page, the next region starting from A. The walk presses each link when a measured run would: once the page is loaded,
its network quiet and settled, and only where a press at the link's point reaches the link, not a layer over it (a dialog
a page opens on its own a moment after loading). So every step is one the old app can make when it is timed, and the
same links are kept on every run: walking at once, before such a layer opened, kept links the timed press could not
reach, which then waited 20 s on both sides in every run, and which links survived that race changed from run to run. Among candidates the order is a
hash of their address, and links are found by their resolved address, the same on every run. Each press is timed from the browser's own
`pointerdown` (or `touchstart`) to the frame after the address has changed and the page's own content differs from
the page pressed on: its main landmark, else the body without its header, navigation, sidebar and footer. The heading
alone is never the evidence (a site whose every page has its name in the `<h1>` is timed right). Both clocks are the
documents' `timeOrigin`, so a full page load is timed the same way. A press with no next page within 20 s says which
half was missing: the address never changed, or it changed and the content did not.

Every cell is measured the same way on both sides, old and new taken in turn, `--nav-timing-runs` a side (default 8,
from 7 to 16), after one unmeasured run a side that wakes both servers and fills their caches, so a fresh deploy is not
compared cold against one that has been up for months. Every check runs the six cells that answer whether the port
feels as fast as the original:

| Browser | Network | Press |
| --- | --- | --- |
| Chromium | fast line (50 Mbit/s, 40 ms) | rest 250 ms, instant |
| Chromium | slow 4G (1.6 Mbit/s, 150 ms) | rest 250 ms |
| WebKit on an iPhone | fast line, slow 4G | touch |
| Firefox | fast line | rest 250 ms |

`--nav-timing-cells full` runs every cell instead, a deliberate deep run before a port is presented (about four times
the cost):

| Browser | Network | Press |
| --- | --- | --- |
| Chromium | fast line, slow 4G | instant, rest 100, 250, 400 ms, touch |
| Chromium | fast line, CPU 4x slower | instant, rest 250 ms, touch |
| Firefox | fast line, slow 4G | instant, rest 250 ms |
| WebKit | fast line, slow 4G | rest 250 ms, touch on an iPhone |

The summary names which set ran, so a default run is never read as the full matrix.

The network is the throttling proxy every byte crosses, the same in every browser. `instant` moves the pointer and
presses in one instant (what a script's click does, the worst case); `rest <ms>` arrives and rests before pressing, as
a hand does (instant.page reports that half the links hovered for 65 ms are then clicked, and that fetching from that
moment leaves more than 300 ms before the click on average); `touch` holds a finger down 100 ms before lifting it in
Chromium, and taps in WebKit, which cannot hold a touch. The CPU is slowed in Chromium only. `--nav-timing-cell
<browser>/<network>/<press>` times named cells alone.

For each press check records what the visitor waited on: whether the page's data was fetched ahead and had arrived,
was still arriving, had been cancelled, or was never asked for; whether the press fetched it again; the page data
fetched before the press (requests matched to a link's page as convert matches them, and documents) and every byte from
the press to the paint; requests to other hosts in between, named because their data cannot be matched to a page; and
long animation frames in between (Chromium).

Verdict, per cell and for first visits and revisits apart. Each run counts as the median of its presses: presses in one
run share a browser and the machine's moment, so they are not independent samples. A press the new page never answers,
where the old page answered every one, is red at once (`did not arrive`): it is the slowest result a press can have. A
press the old page never answers leaves the row not checked, and a route with a not-checked row is never green.
Otherwise a row is red when the new median is later than the old one by more than the old page's own run-to-run spread
(the 90th percentile gap between the medians of two halves of its runs), two 60 Hz frames, or 5% of its median,
whichever is most, and a one-sided Mann-Whitney test on the runs puts the sides apart. The spread counts only up to a
quarter of the old median (at least 50 ms): an old page whose runs land in two clusters (fetched ahead or not) would
otherwise widen the band enough to hide a real slowdown. The rows that ran on the route share one significance by
Holm's step-down, at the route's share of 5% for the whole check (5% divided by the routes the check times), so
identical sites go red in at most 5% of whole checks. Fewer than 7 runs a side can then never tell a row apart, which
is why 7 is the least the flag takes. In a simulation (`test/nav-timing-verdicts.test.ts`: run-to-run machine noise
shared by a run's presses, an old page with two clusters, 600 routes over 3 seeds), 8 runs went red on identical sites
on 0.8 to 1.3% of routes with the default cells (2.5 to 3.9% of checks of 3 routes) and caught 100 ms added to one cell
on 96 to 97% of routes; with every cell, 0.8 to 1.2% of routes (2.5 to 3.5% of checks) and 88 to 91%. A faster
row passes the same correction the other way, so the summary does not overstate wins.

A red row names its cause, the first that explains it: `did not arrive`, `prefetch ruled out (<reason>)` and `budget
spent` (from the router's own marks on the page shown, `markless:prefetch-skipped` with Save-Data, a hidden tab or
the network as its reason, and `markless:prefetch-budget-spent`; their names are read from `PREFETCH_MARKS` in the
installed `@markless/router/vite`, and with a router that exports none the summary says these two cannot be told), `refetched on revisit` (the old page showed it
again with no fetch, the new one fetched), `prefetch cancelled`, `prefetched too late` (fetched ahead but still
arriving at the press), `not prefetched`, `main thread` (long frames account for half the gap or more), `larger
payload` (the new page's data over 1.25 times the old one's), else `unexplained`. Page data fetched ahead of the
presses is reported beside the times, with a note when it is over 1.5 times the old page's; it is not judged until it
has a noise bound of its own.

A run the machine stalled in (this process went a second without running a 100 ms timer) is taken again, twice at
most; a cell still stalled is not checked. A cell stops once one side has shown no next page in two runs. A row is not
checked once one run of the original misses one of its presses, whatever the other runs show, so a cell stops as soon as
every row of it is, and later runs leave out the presses after the last one a row still open reads (a press the original
cannot make waits the full 20 s on both sides). On 20 recorded routes this gives the same row verdicts as running every
run. The route stops at a 3 h deadline and reports what it has: cells it did not reach are not checked. With `--no-nav-timing` the
summary says `navigation timing: not measured (--no-nav-timing)`.

The summary leads with the resting mouse and touch rows, the instant press last, and counts per network the rows where
the new page is faster, level, slower and not checked, with the median gap. Where the new page is slower or only level,
it also estimates what fetching ahead as much as the old page would cost it before the presses, from the old page's
page data ahead and each side's page data size. `report.json` keeps every press under the route's `load.navTiming`.
On ui.shadcn.com (the original against a port on Cloudflare, a Mac mini) the default cells with 8 runs took 43 min a
layout, so the default 3 layouts are about 2.2 runner-hours a check, spread over the shards that hold them; every cell
is about four times that. The check budget (`scripts/check-budget.ts`) times
one cell, 7 runs a side, on its page, held to a bound of its own.

### Drawing: the same drag on the page's main canvas

A page whose content is a canvas the visitor draws on (a whiteboard, a diagram editor) does all its work in pixels: no
journey above sees a drawing. So when the old page's load shows a canvas over at least a quarter of the first screen,
check drags across it (`src/check/drawing.ts`). On one fresh old page it drags with the tool the page starts with, then,
when that draws nothing, chooses each other control of the group the page shows as chosen (pressed buttons or radios
under one holder, from the one after the chosen one, up to five) and drags again, until the canvas changes. The drag
runs over 12 pointer moves between two points the pointer reaches on the canvas (start, middle and end). A page whose
canvas no drag changes gets no drawing journey. The journey (the tool's control, found again by role, name and place as
journeys find controls, and the drag's points) then runs on two fresh old pages and a fresh new one, and every canvas
over the box is read, composited without what covers it, once 3 frames in a row show the same pixels (at most 3 s).
The page's randomness and clock are seeded and frozen as for every load, so the same drag draws the same pixels.

It is a `behaviour` row, `drawing: click button "Rectangle", then drag from (384, 240) to (624, 400) on the canvas at
(0, 0) 1280x800`, red when the new canvas did not change after the drag, could not be used (the tool's control or no
canvas where the drag starts), kept changing after it, or differs from the old drawing in any pixel, with the share of
the canvas that differs. report.html shows both canvases and where they differ, and `report.json` carries the verdict
under the route's `drawing`. When the two old runs do not hold still or draw different pixels, the row says `could not be
compared` with why, rather than reporting the new page. When the old page wrote while the drag ran (to Web Storage, IndexedDB or a cookie), each side's page is then reloaded with what it kept, and the lines that appear and disappear with the reload are compared with the two old runs' (`drawing: … , then reload`: a welcome panel or an empty-scene hint the new page shows again although the scene was kept).

When the drag leaves something selected, check does more with what was drawn. It reads what the old page painted for the selection, which is the pixels that Escape takes away. If Escape changes nothing, it uses the pixels that a press on an empty spot of the canvas takes away, as long as that press draws nothing anywhere the drag did not. From the drag and those pixels it derives up to 12 follow-up gestures:

- drag the drawn path's start, end and middle;
- double-click its middle;
- drag each corner and each side middle of the selection;
- drag a point above the selection's top 30 degrees round its centre, to turn it.

A point on the selection moves to the middle of the selection's pixels within 8 px (a handle), and each drag goes outward from the selection's centre. Each gesture runs after the same drag on two fresh old pages and a fresh new one, three gestures at a time. Check reads the canvases once they hold still and counts whether the page stored anything (Web Storage, IndexedDB or a cookie). A gesture is compared only when the old page answers it, meaning its canvas changed or it stored something, and its two old runs end alike. It is held to the new page only when the new page drew the same pixels as the old one; otherwise every gesture would differ anyway. The row is `drawing: … , then drag the drawn path's end: drag from (624, 400) to (652, 419)`. It is red when the new page does nothing (its canvas does not change and nothing is stored), when its canvas differs from the old page's after the gesture, when its canvas keeps changing, or when it stores nothing where the old page stores. `report.json` records, under the route's `drawing.followUps`, how the selection was read (or why none was), the number of gestures, how many were compared and how many differ, and why each of the others was not compared.

`check --only drawing` runs the drawing journey alone (a partial run, in seconds), for a fixer to loop on.

### Menus at every width

The journeys, probes and control parity run at the first viewport; a phone often shows controls of its own (a menu button where the desktop shows links). So, with taps on phones on (the default; `--no-touch` leaves it out), on the template group's representative, at every viewport check runs (a click at a desktop width, a tap with touch input at a phone width): each control the old page shows there that opens something (`aria-haspopup`, `aria-expanded`, `popovertarget`, a `<summary>`; at most 4 a width, found again by role, name and place) is used on a fresh page of each side, and what it opens (a menu, listbox, dialog, popover, or the element its `aria-controls` names, newly shown) is read. Two things are compared. Visible copies: each role and accessible name among landmarks, layers and controls, counted where it is shown inside the view, at load and once the control has opened what it opens; a side showing more copies than the original is red (`tap button "Menu" at mobile: visible copies`, `menu "Site" (2 copies, the original shows 1)`: a popover mounted twice). Its items: each item of what it opened (at most 6, those that would end the session or delete left alone) is pressed on a fresh page after the control opened it again, the same input on both sides; an item that answers on the original (it goes to another page, closes what was open, or changes the page) and on the new page does nothing or cannot be pressed (another element covers it) is red (`tap button "Menu" at mobile, then tap menuitem "Docs"`). `report.json` carries, per route and width, how many openers were found and opened, how many items were pressed and how many were left out (`menus`). With the original's dataset (`--original`), the old half of each width (the openers listed on the old page, and what each opened and its items did there) is read from the dataset's `menus` table and only the new page is opened; a dataset produced without that table, or a route whose loads or journeys are live, has the stage observed live as without a dataset.

### Shortcuts the page declares

Testing by hand finds a sample of what an app does. Where the original lists its own interactions in its page, check reads that list from the original's rendered page (`src/check/shortcuts.ts`) and presses each shortcut on both sides, at the first viewport. It is on by default from the command line (`--no-shortcuts` leaves it out); a library run turns it on with `shortcuts: true`. With the original's dataset (`--original`), the old half (what the old page declares, and its two presses of each shortcut) is read from the dataset's `shortcuts` table and only the new page is pressed; a dataset produced without that table, or a route whose loads are live, has the stage observed live as without a dataset. It reads:

- each `aria-keyshortcuts` value (its first alternative);
- the text of each `kbd`, with `kbd` elements next to each other joined into one shortcut (`<kbd>⌘</kbd><kbd>K</kbd>`, `Ctrl+Z`, `⇧ T`, a sequence such as `g h`).

It reads them from the page at load, from what each control that opens a menu or popover opens (as the menus stage finds them, up to 4), and from what each shortcut declared at load opens (up to 8): a command list or a shortcuts dialog. `⌘`, `Ctrl` and `Control` are pressed as Control or Meta, whichever the platform uses. A declaration whose text is not a key is listed as unread. Shortcuts next to a destructive control are left out.

Each shortcut, at most 16, is pressed on a fresh load with nothing focused, on two old pages and one new page. Check compares what the page shows before and after, as journeys do, and where it goes. A shortcut the old page does nothing with at load, or answers differently on its two runs, is not compared and is listed with why. The row is `press ControlOrMeta+d (aria-keyshortcuts="Control+D" on menuitem "Duplicate", in what clicking button "Edit" opens)`. It is red when the new page does nothing, goes elsewhere, or shows something else. `report.json` counts the declared, unread, pressed, compared and differing shortcuts under the route's `shortcuts`.

### A finger held where the original opens a context menu

A right-click menu on a desktop is a held finger on a phone, and iOS fires no `contextmenu` for a held touch: a library that opens its context menu for a finger times the pointerdown itself (Radix 700 ms, Base UI 500 ms). A port that answers only `contextmenu` opens nothing for a finger, and the menus and touch stages, which tap, never see it. So, on by default from the command line (`--no-long-press` leaves it out; a library run turns it on with `longPress: true`), check (`src/check/long-press.ts`) loads the old page once at a desktop width and dispatches a right-click event on its shown elements, outermost first; each element that cancels it (as a context menu's trigger does), at most 6, is right-clicked on a fresh page, and each that then opens something (a menu, listbox, dialog or popover newly shown, read as the menus stage reads it), at most 4, is a candidate, found again by its text and place. At a phone width with touch input in Chromium (a Pixel 7's viewport and user agent), on a fresh page of each side, a finger is held still on each candidate's middle for 800 ms through the DevTools protocol and lifted, with no `contextmenu` fired for it, and what opened is read. Where the old and new holds differ, the old page is held once more. A candidate the old page opens nothing for when held, or opens something for on one of its two holds only, is not compared and is listed with why. It is red when the old page opens something and the new page opens nothing (`hold a finger on clickable "Open actions" at android`, `new: nothing opens`), or opens it without an item the old one shows. Pressing the items is left to the menus stage. Its cost: a route whose original takes no right click costs one desktop page load; each candidate adds a right click on a fresh page and two or three phone page loads with an 800 ms hold, so at most about 6 + 12 page loads a route. `report.json` counts the elements found, held, compared and differing under the route's `longPress`, with what was not compared.

### Feel: each press beside the original

A port can pass every picture and still feel slower: a dialog that closes late or without its fade, an avatar that flashes on every page change. So check (`src/check/feel.ts`, judged in `src/check/feel-compare.ts`) uses each control on both apps at the same moment and reads the page once a frame, after it is painted (`src/check/feel-page.ts`). It is on by default from the command line. `--no-feel` leaves it out, `--only feel` runs it alone, and a library run turns it on with `feel: {}`.

**What it uses.** The original shows what each control is:

- One that opens a dialog, menu or list is opened, then closed by each way that closes it there: Escape, a press beside it, its X, Cancel, Save, choosing an item.
- A link is followed, then Back and Forward.
- A search field is typed in, and again with Enter after the last letter. A tab, filter or checkbox is pressed twice, one press after the other. The first thing that can be dragged is dragged to the next column. In a list of boxes the first is ticked, and the fourth with Shift held.
- A form is sent with its first field emptied, and what it says about it is compared. After a press that shows a message, another page is opened while the message shows.
- Fast hands: two presses 80 ms apart (five on a menu button), Escape, Back or another link 80 ms after the press, typing on in a search field while the first results load.

At most 12 controls a page and width are used (`--feel-controls`), one of each group of alike ones; a control of the header or sidebar once a run. Controls that delete or sign out are left out. Save is pressed only where writes are sent (an app on this machine); elsewhere they are held. `report.json` lists under `feel` what was left out and why.

A control the original has and the port cannot press (none there, another role or name, or something over it) is red. When that is at least half of a page's controls, the page is told once.

**The delay.** Every step runs with 0, 100 and 300 ms added to each request, from the press on; the page itself loads without it. The browser's cache stays on, as a person's is.

**What is red.**

| What | Limit |
| --- | --- |
| The first change comes later than the original's | over 50 ms |
| The finished change comes later | over 100 ms and over a fifth of the original's own time |
| The port waits for the network and the original does not | any: its time grows with the added delay by 0.6 round trips more than the original's |
| What the press opens fills in in more steps than the original's, or its last content comes later: each moment text, a picture, a field or a layer appears or changes size, more than 50 ms after the one before | one step more; over 100 ms and over a fifth of the original's own time |
| Something on the page before the press, anywhere on it, is gone after, and the original keeps it (a text whose number alone is another has changed, not gone) | any, in 3 runs of 5 |
| A fade or slide of the original's is missing, cut to under half, or starts late | drawn at once; 50 ms late |
| A picture or text goes away and comes back, jumps, or is first drawn elsewhere (further from its place than the original's own text slides); the page scrolls by itself; a spinner the original does not show | any, in 3 runs of 5, or in every run of one delay |
| A header, sidebar or picture the original keeps is built again; the page is loaded again; focus or a typed letter is lost; the press ends elsewhere, scrolled elsewhere, or is not answered in 1.5 s | any, in 3 runs of 5, or in every run of one delay |

People notice a delay on a mouse press from about 60 ms ([Forch and others, 2017](https://doi.org/10.1007/978-3-319-58475-1_4); 34 to 137 ms from person to person) and on a tap from 69 ms ([Deber and others, 2015](https://www.tactuallabs.com/papers/howMuchFasterIsFastEnoughCHI15.pdf)), so 50 ms is just below what most notice. The limit for the finished change is our own choice, not a measured one.

**Repeats.** Each delay is run once. A control with anything suspicious is run twice more, and what is still red twice more again without delay. The verdict takes medians. A lateness must also show in 4 pairs of 5, and is dropped when the original itself is that late in more than one run of five, so one slow moment of a busy machine is not red. Times are still best read on an idle machine.

**A finding** names the steps to repeat from a freshly loaded page, what a person sees, both times, the delay, the requests asked for after the press, and shows the frames of both sides under each other in `report.html`. Later steps of a control that show the same are listed with it.

**The quick look.** `--feel-quick` runs this stage alone on the first page named, at the first width, with 5 controls and two delays: about half a minute on a page that feels the same, up to a minute and a half on one with many faults, for each role.

```
migrate check --old http://localhost:4000 --new http://localhost:5000 --route /deals --feel-quick
```

**What it does not see.** Scrolling by wheel or finger, hover, a form filled in and sent, Safari and Firefox, a flash shorter than a frame, and a fault that shows only in some runs or after minutes of use.

### Tab re-entry: leaving a widget and coming back

A key that moves inside a widget or changes its view (another month, another page of rows) can leave its tab stop behind: Shift+Tab and Tab then lead somewhere else than on the original, while every journey and probe still matches. So check (`src/check/reentry.ts`, judged in `src/check/reentry-compare.ts`) drives each roving-tabindex widget the original renders, at the first viewport. It is on by default from the command line (`--no-reentry` leaves it out); like shortcuts it is observed live, so a library run turns it on with `reentry: true`.

A widget is an outermost element of a composite role (grid, listbox, menu, menubar, tablist, radiogroup, toolbar, tree, treegrid), shown at load, whose own items have one `tabindex="0"` and others `tabindex="-1"`, or that holds `aria-activedescendant` on a focusable element; at most 4 a route, in page order. On a fresh page check focuses its tab stop, presses a key, then Shift+Tab, then Tab, settling after each press as the probes do, and reads where focus is after each: the focused element's role and accessible name as the journeys read it (the first line of its ARIA snapshot, with the active descendant's role and name where there is one) and the widget or landmark it sits in. The keys are the arrow of its orientation, then PageUp, or End when the old page does not answer PageUp. A key is answered when it moves focus or changes the text around the widget.

Each key runs on one old page first. A key that page does not answer, a widget it cannot be driven in, or a key whose second old run ends differently is not compared and is listed with why under the route's `reentry.notCompared`. Otherwise the new page runs it too, and it is red (a11y) when focus after the Shift+Tab or after the Tab differs: `focus leaving and re-entering grid "June 2025" after PageUp`, old `after Shift+Tab, focus on button "Go to the Previous Month" (in main); after Tab, on button "Sunday, June 1st, 2025" (in grid "May 2025")`, new `... after Tab, on button "Next" (in main)`. The widget is found on the new page by its role and name, else by its place among the widgets of its role. `report.json` counts the widgets, runs, compared and differing keys under the route's `reentry`.

What it costs: nothing on a route whose old accessibility tree has no composite role (the page captures already hold it). Otherwise one old load to find the widgets, and per widget three fresh loads for each key the old page answers (two old, one new) plus one for each it does not: six to seven loads for a widget that answers its arrow and one view key, at most 28 a route, two widgets at a time.

### Dragging a dialog, drawer or sheet

A drawer or a sheet on a phone follows the finger that drags it and closes when it is pulled toward its edge; no click or tap sees that. With this stage on (the default from the command line; `--no-layer-drag` leaves it out; a library run turns it on with `layerDrag: true`), check finds the controls of the old page that open something, as the menus stage finds them (at most 4; those that say they open a menu, listbox, tree or grid are left out), at a phone width (the route's phone viewport, or `mobile`) with touch input, motion allowed and the clock ticking (`src/check/layer-drag.ts`). Each is tapped on a fresh old page. A dialog it opens (`role=dialog`, `role=alertdialog` or `<dialog>`, at most 3 a route) is read once its animations end: its box, the edge of the view it is attached to, and a point inside it to drag from, on no control and in nothing that scrolls. It is then dragged from that point down and up, and toward its edge when that is a side (at most 3 drags), each on a fresh page: 16 finger moves a frame apart over 40% of the layer along the drag (between 60 and 240 px). Check reads where the layer's box is after the first 8 moves, as an offset from where it started, and whether it is still shown once the finger lifts and its animations end.

A drag is compared only when the old layer moves more than 6 px midway. A layer the old page keeps still (a centred modal) is listed as not compared, with why, and costs nothing more. A drag that moves is run again on a fresh old page and a fresh new page, three drags at a time; when the two old runs disagree (one moves and one does not, or one closes and one stays open) it is not compared. The row is `drag dialog "Settings" down 128 px with a finger at mobile (opened by tapping button "Open drawer", attached to the bottom edge)`. It is red when the new layer does not move midway; when its offset differs from the old one's on either axis by more than 12 px, a quarter of the old offset, or 1.5 times the two old runs' spread, whichever is most; or when it closes where the old one stays open, or the other way round. `report.json` counts, under the route's `layerDrag`, the layers found, the drags made, how many were compared and differ, and why each other drag was not compared.

Cost per route, at one phone width: one old load to find the openers, one old load per opener tried (at most 4), one more old load per further drag of each dialog found (at most 6), and two loads (old and new) per drag the old layer follows (at most 18). A route whose original opens no dialog pays only the first five loads; a route whose dialogs do not move pays no new load.

### Widget probes: what a library's widgets do between the clicks

Journeys compare what one use of a control changes. A library's widget also has behaviour between and
around the uses, and a port can lose it while every journey still matches. So each page route also gets
widget probes: one control of each kind (its region and component slot, else its tag and role, and whether it sits in right-to-left text) is driven
through its class's sequence on the old and the new page at once, each from a fresh load, and after
every step check reads what a visitor meets: where focus is and whether its ring shows (`:focus-visible`
and `data-focus-visible`), the state attributes of the control and of its widget (`aria-expanded`,
`aria-selected`, `aria-valuenow`, `data-state`, `data-highlighted`, `data-pressed`, `data-hovered`,
`data-separator`...), what is open (with its highlighted and chosen items), the toasts shown (with
`data-front` and `data-expanded`), the widget's tab stops, whether scrolling is locked and the page
behind is hidden or inert, the offsets a drag moves, what the control's form would send (a hidden
input that follows a select's visible value), and how many lines each open pop-up shows (a layer
whose content is rendered twice shows twice as many).

| Class | Which controls | Sequence |
| --- | --- | --- |
| `modality` | every focusable control | a click, then Escape, Tab and Shift+Tab (in a text field: a click, typing, then the same keys); Tab to it, Escape, the pointer moving, Tab, Shift+Tab |
| `popup` | a button that says it opens something (`aria-haspopup`, or `aria-expanded` with `aria-controls`), a combobox, and a button whose click on the old page opened something (React Aria's dialog trigger says nothing) | open by a click, point at its first two items and away, a click outside, open again, choose its first item by pointer, open again, Escape, open again, its close button, Escape; then a list (menu, listbox) is opened by a click, moved in with ArrowDown twice, typed into with the first letter of each item, closed, opened again and left with Tab, and anything else (a dialog, a popover) is tabbed through both ways |
| `hover` | a button, tab, toggle or link that listens for the pointer passing over it (a link only when it also carries `data-state`, `aria-describedby`, `aria-haspopup` or `aria-expanded`: Next's links listen to prefetch) | point at it, move away, point again, click, move away; Tab to it, Escape, Tab. Each step waits out timeouts due within a second, so a hover card's open delay is seen |
| `drag` | a slider, a focusable separator (a resize handle), a carousel (`aria-roledescription="carousel"`) | dragged by the pointer one way and back |
| `repeat` | a button whose click showed a toast or announced something in a journey or a probe | three clicks in a row, then the pointer on the toasts and away |
| `tab stops` | a tablist, radiogroup, toolbar, menubar, grid, tree, or a group of toggle buttons | Tab in, each arrow, Space, Tab out and Shift+Tab back |
| `context menu` | an element with no role that answers a right click (a React or Vue `onContextMenu`, or its own `oncontextmenu`), counted among the innermost role-less elements of its text on both pages, so a port that answers it from a delegated handler still has it | right-click it, point at an item and away, Escape, right-click again, a click outside, right-click again, choose an item, right-click again and type the first letters of its items |
| `toggle` | a checkbox, a switch, a button with `aria-pressed` | Tab to it, Enter, Space, a click, Enter again, Tab; a click on its label (by `for`, by wrapping it, or by `aria-labelledby`), Space, Tab |

What a step paints on its way to the result is compared too, on every journey step (key presses and the keyboard paths included) and every probe step (right clicks included): from just before the input until the step has settled, every element the step inserts or changes (down to the first parts with a box of their own, at least half a percent of the view, inside the view and what clips them) is read once a frame, after that frame painted, and an element already shown before the input is left out. The step is red (`painted on the way`) when the new page shows, in between, an element that is gone at the result where no old run showed one (`region "Welcome" shown at (0, 0) 1280x720 and gone at the result`: a panel shown for a few frames, under the text check's 100 ms), or an element that sits elsewhere before it settles where the old element at its place went straight there (`menu "Copy Paste" painted at (0, 0) 180x120 before it settles at (412, 318) 180x120`). An element its own animation is moving (a menu sliding and zooming in) is read where it is laid out, without that transform: how it moves is the motion check's, where it is placed is this one's. An old page that paints the same on the way (a fade, a panel it shows for a moment too) is no difference, and the old side counts too what each element showed the moment it was put in or changed, so a frame the old run missed on a busy machine never makes the new page's own frame a difference; a view in between that the text check already judges (100 ms or more, timed again one side at a time) is left to it; a part put in again where it was, showing the same, never left the screen; a step that scrolled the window is compared for what shows and goes only. Declared states (`lib/site/states.json`) are replayed by convert only, not by check.

Every journey step is held to the same attributes: when each old run changes one of `data-state`,
`data-highlighted`, `data-pressed`, `data-hovered`, `data-selected`, `data-checked`, `data-open`,
`data-active`, `data-disabled`, `data-popup-open` or `data-focus-visible` and the new page does not, the
step is red, as it is for an `aria-*` value.

A step that differs is red (`a11y` for focus rings and tab stops, `behaviour` otherwise) with the
control, the class, the sequence, the step and what each side showed there, and the converter parts
whose selectors match the control or what it opened (`Likely part: parts/resizable.ts`). A difference
the two pages already had at load in a library's markup is the rendered check's, unless a step changes
it on one side only; when the first old and new runs differ, the old side runs again, and what differs
between its two runs is noise there (a line may then vary only in its digits); offsets a drag leaves
agree within 2 px or 2%, scroll positions within 40 px, and fractional values (a panel at 65.7%) are
read to the whole unit. A control a fresh page hides (behind a first-visit dialog that a step dismisses) is probed after the steps the journeys took to reach it, on both pages alike. A widget that several routes render alike (the same control markup, the four
elements around it, its label and what it opens, on both pages, with the ids and handler numbers a
page derives for itself numbered by first use) is probed once a run, on the first route that has it,
and its result counts for each of those routes: the report says where it was driven (`probed on
/docs, which renders the same widget`), and its failures are each route's, ending `(driven on /docs,
which renders the same widget)`. Where its markup differs on a route, it is probed there too; one the
first route could not drive is driven on the next. Up to 40 controls a route are probed, within max(60 s, 30 s a control
divided by the pairs probed at once, 2), at most 10 minutes, counted from the end of discovery; one left out, and one check could not
find again on the old page, is red as `not exercised`; the controls an alike one stood for are listed in the report (`widget probes: 13
controls driven (205 alike stood for by one of their kind)`). On 20 routes of ui.shadcn.com's docs the
probes add 37 s a route on average (6 to 148 s; 85 s before a widget was probed once a run), with the
default two pairs at once. Each sequence starts on a fresh page of each side (its own browser context), so what one
sequence left in a page's storage is never what the next starts from.

With the original's dataset (`--original`), the probes' old half is read from its `probes` table and only the new page
is driven: the old scan (the controls found, what clicking each unlabelled button opened, each widget's print), and for
the first control of each kind every sequence of its class run twice on one fresh old page. The producer records every
such sequence whatever a check's budget, cap on controls or another route's widgets would leave out, and the second run
always; a check uses the second run exactly where it would have run the old side again. The rows are keyed by what the
journeys gave the probes (the buttons that announced something, the steps that reach a hidden control) and the loops
held on the old side; a check asked otherwise (`--only probes`, journeys observed live), a route whose loads or journeys
are live, a route the old site could not be probed on when the dataset was produced, and a dataset produced without the
table have the stage observed live, as without a dataset.

The route is also loaded with the frozen clock moved 40 days and 7 hours on, in `Pacific/Auckland`:
text the old page changes with the clock (a date, a relative time, a chart axis) must change on the new
page too, and a new page still showing what the old page shows at the usual frozen instant is red in
`rendered` (`new still shows "January 17, 2026", what the old page shows at 2026-01-15 12:00 UTC, the
instant check freezes the clock to`): the converter wrote check's clock into the page. The old page is loaded at the
usual instant, then with the clock moved, then at the usual instant again, one after another, so text the server
takes from the real time (a "rendered at" stamp) is never mistaken for text that follows the clock. With `--server-clock`, a role
signed in by a saved session takes this look signed out: a session store reading the session 40 days on would expire
it and sign the role out for the rest of the run.

`--no-probes` leaves both out; `--only probes` runs them alone (a partial run).

### Which routes, and where a failure comes from

`check --all` needs `plan --source`. It checks every crawled path, and every route only the source knows:
a dynamic segment takes a value seen in a crawled path for a segment of the same name, or one from
`.migrate/samples.json` (`{ "slug": "first-post" }` by name, or `{ "/blog/:slug": "/blog/hello" }` by
pattern, or a list of paths for a pattern, which `plan` also loads and so lists to port); a route nothing
gives a value is reported as "needs a sample". It also checks the source's GET
route handlers, `robots.txt`, sitemaps (including those robots.txt names), feeds and the manifest the
pages link to, and common `/.well-known` files, whenever the old app serves them as something other than
HTML. Any `--route` whose old response is not HTML is compared the same way.

A route the plan does not list is never skipped in silence. Each checked page's links to the old app's own
paths, the pages it shows in a frame, object or embed (query aside), and the pages its journeys reached or
switched a frame to, are held against `.migrate/inventory.json` (its routes and the
source's route patterns, `/blog/:slug`); each one it does not list (a file such as a PDF aside) is asked of
the original, up to 40 a route, and one the original serves as a page on its own origin is red under
`coverage` on the route that links to it (`a page the inventory does not list: /careers`), as are any left
unasked past that limit. Run `plan` again so it is listed, give its dynamic segment a sample, or accept it
with the reason it needs no port.

`plan`'s link crawl follows pagination until nothing new turns up. Pagination that runs on past its last
page (a "More" link on an empty list, `/news/18` linking to `/news/19` forever) ends where a page shows
what an earlier page of the same route shows apart from its numbers and links on to the next one: that
page is listed, its links are not followed, and plan says so.

A hash-routed old app (its router keeps the route after `#`: React Router's `hashHistory`, `createHashRouter` or
`<HashRouter>`, Vue Router's hash history, Angular's `useHash`) has one page on the server and its routes at
`/#/<route>`. `plan --source` records it (`source.routing: "hash"` in the inventory) and `check` then loads each old
route at `/#<route>`, served by the old app's shell at `/`, and compares it with the new app at `<route>`: the
addresses the old pages show and their links (`#/item/7`) are read as the routes they name (`/item/7`).
`--old-hash-routes` says the same without a plan. Each such route is also opened on the new app by its old address,
which must land on the route (`http` `old hash link`), so every link saved from the old app keeps working.

With `--source` (old) and `--new-source` (the Markless app), each failure about an element carries a
`where` line, for example `old app/[lang]/tip.tsx:10 renders paragraph "Barista’s tip:"; new
pages/index.tsrx:12 renders paragraph "Baristas’ tip:"`, and report.html links both to the editor
(`vscode://file/...`). The old side is found, in order, from data attributes (`data-source`,
`data-inspector-*`, `data-sentry-source-file`), Svelte's `__svelte_meta`, Vue's `__file`, React's
`_debugSource` or owner stack in development builds, and in production builds the React component
function behind the element, located through the debugger and the build's source maps, then the element
inside it; failing that, the element is found in the source by tag, written text and accessible name, and
text that comes from a dictionary or constant is named too. A CSS failure names the source rule, through
the stylesheet's source map or, without one, by selector in the source stylesheets. Markless builds carry
no source locations yet, so the new side is found in the `.tsrx` source the same way, preferring the
page file Markless names for the route and what it imports; when the new page lacks the element the
failure names that page file.

### Logged-in pages and bot protection

`plan --source` reads the old app's auth guards and writes a starter `.migrate/auth.json`: the roles they
check and the login route, with login steps read from the login form. Put each role's credentials in the
environment it names, then pass the file to `check --auth` (or `auth` to `check_route`):

```json
{
	"loginRoute": "/login",
	"roles": {
		"member": { "login": [{ "goto": "/login" }, { "fill": { "label": "Email" }, "value": "${MEMBER_EMAIL}" }, { "fill": { "label": "Password" }, "value": "${MEMBER_PASSWORD}" }, { "click": { "role": "button", "name": "Sign in" } }, { "wait": "/account" }] },
		"admin": { "storageState": "admin.json" }
	}
}
```

A role signs in by its login steps (`goto`, `fill`, `click`, `press`, `wait` for a path or a selector)
once per app per run (on a hash-routed old app a `goto` path loads from its shell at `/#<path>`, and a `wait` path is
the route its hash names), or uses a Playwright storage state file (`{ "old": ..., "new": ... }` when the apps
are on different hosts). Every route is then checked anonymous and once per role, and the report, the
summary and report.html group the routes by role. `auth` goes red when the new app lets a role see a page
the old app kept from it (or the reverse), sends a turned-away visitor somewhere else, or sets the
session cookie with different attributes. When the two apps let a role in differently, that page is not
compared further for that role. With `--source`, a 404 or a page titled "Access denied" (or forbidden,
not authorised, members only, sign in required) on a route behind an auth guard counts as turned away.

When a route is answered by a bot wall (Cloudflare, Akamai, DataDome, PerimeterX, Imperva, AWS WAF,
Vercel, hCaptcha, reCAPTCHA or Turnstile challenge pages, or a 403/429 that asks if you are a robot) on
either app, check stops that route as blocked, with the vendor and what gave it away, instead of
reporting every check red; a wall that only answers the assets, a journey's form post or a forced state
part way through stops it the same way. `plan` takes the same `--header`, `--cookie` and `--user-agent`. Point check at a staging URL, or pass the bypass token: `--header
'x-bypass-token: ...'` (sent only to the apps' own origins), `--cookie name=value`, and `--user-agent`
when the wall allows a known agent.

### Server requests, recorded data and writes

`markless-migrate recorder` prints the `NODE_OPTIONS` that load the request recorder into a Node server
(Next.js, Nuxt, Remix, Express, Nitro...), on any Node from 16 (it loads with `--require`, which older Node
accepts in `NODE_OPTIONS` where it refuses `--import`, and gives a server without `fetch` none). Start both apps with it. While `check` loads a page, the
recorder renders it at the page's frozen time (with `--server-clock`) and files every request the server makes for it: `fetch` with method, URL, body and response,
and `node:http`/`node:https` (axios, got, node-fetch, most SDKs) with method, URL, request body and status (not the response, which is the app's to read). Requests from
other runtimes (Python, Ruby, PHP, Go, edge workers) are not recorded; for those, only browser requests
are compared. The recorder answers the checker on the app's own origin under `/__markless-migrate/`,
to loopback callers only, or to callers sending `MARKLESS_MIGRATE_TOKEN` when it is set. With
`MARKLESS_MIGRATE_RECORDER=clock` in the server's environment it only renders tagged loads at their frozen time:
it records nothing and does not answer, so check compares no server requests. The shadcn-ui CI serves both apps
this way and checks with `--server-clock`, so a date a server renders ("in 2 days") reads the page's frozen clock.

`--data record` saves what the old app fetched for each route (server and browser responses) in
`.migrate/data/<route>.json`. `--data replay` serves those responses to both apps: in the browser
for requests to other origins, and on the server through the recorder, so both render the same data
even when they are pointed at different backends. A request is answered from the recording by its
exact URL, or else by the same path and query on any host; the app's own API routes still run. A
request the route's own recording lacks is answered from the other routes' recordings (newest first), so
the other pages a journey passes through, such as the page it arrives from, show recorded data too.
With `--data`, every page is rendered on demand rather than from the server's page cache, so what it
fetches is seen: a Next.js build answers a prerendered or revalidated page (`x-nextjs-cache: HIT` or
`STALE`) and a cached `fetch` without running them, so the recorder adds the build's own draft-mode
cookie (from `.next/prerender-manifest.json` in the server's working directory) to each tagged request.
The old app's page loads are then as slow as an uncached render.

Live data from a Firebase Realtime Database (`*.firebaseio.com`, `*.firebasedatabase.app`), which a page reads over a
WebSocket rather than by request, is recorded and replayed too. While recording, every frame of the old page's
database sockets is kept: the first value the server sent for each path the page listened to is the snapshot, and
every value it pushed after that is an update, in order. `--live-window <seconds>` keeps a page of each such route open
that long while recording, so the updates of a busy page (new comments on a story) are heard too. On replay a fake
database answers every socket of both apps from the snapshot (the handshake, each listen with its value, ok to the
rest; writes change nothing), REST reads of the same database (`<path>.json`) get the same values in the browser and,
through the recorder, on the server, and a journey `receive the N updates the old page heard ..., then reload` sends
the recorded updates in at most six steps to whatever each page is listening to, compares each step like any other,
and reloads the page with the updated data still served: how a page shows a live update while it is open, and what it
remembers about it on the next visit, are compared old against new.

Writes are classified before they are sent: form posts, non-GET requests, Next.js server actions,
and any request a handler the source scan marks as writing. They are sent only when both origins are
on this machine or `--staging` marks them as staging apps with test data. Otherwise each write is
answered by the checker without reaching the app, and compared old vs new as `would POST /path {shape}`.
Server-side writes the app makes while handling a request cannot be held back.

Controls that end the session or delete (by name or address: sign out, log out, delete, remove, destroy,
unsubscribe, deactivate) run after every other journey of the route, each in a fresh browser session, and
their dialogs (`confirm: Delete this note?`) are accepted and compared. Where writes are sent, a signed-in
role signs in again from its login steps for each of them, so ending that session spends no other
journey's; a role that has only a saved storage state has their requests held back instead. Where writes
are held back, every request such a control makes to the app is held back too, page loads and GETs
included (`would GET /logout`). Either way the control counts as exercised, with what it sent or would
have sent. The login steps of the `--auth` file are the person's own sign-in for this check: they are
always sent, on any origin, and a login the network fails (a deployment's cold start) is run again once.

A page load that times out or cannot connect is tried again once, 2 s later; when it fails again, and
when one route's check passes `--timeout` (default 1800 s, or five journey budgets when that is more),
the route is reported as not checked for an infrastructure failure, naming DNS (`ERR_NAME_NOT_RESOLVED`),
connection (`ECONNREFUSED`) or the timeout (and the request that waited), rather than as red. A route
whose check passes `--timeout` while both apps were still answering, with no request waiting, is not a
network failure: it is red, "ran out of time", and a bigger `--timeout` or `--journey-budget` is the fix
(a page with hundreds of controls, such as a long comment thread). The checker's own requests are retried
the same way. `check` exits 3 when nothing is red but such a route was not checked.

### The behaviour inventory

Every old page's behaviours are listed and each must be on the new page, or accepted with a reason; anything
else is red. The handlers are the controls the journeys found on the old page (an element that listens for
clicks or keys, or a hover-only part): one a journey used is ported unless that journey failed, one none used
is already red as not exercised. The rest are read live, on two old loads and the new one, after the page has
loaded and been scrolled through with motion allowed: each element the page animates (a Web Animation, a CSS
animation or transition, a style a script writes frame after frame), each scroll or wheel listener and each
IntersectionObserver (not the listeners a UI library's root, or a container it portals into, registers for every type of
event it routes, 30 types or more in one task: React's 80 and more include scroll and wheel, and a component's own `onScroll`
is a listener on its own element), each `:hover` and `:focus` rule of its same-origin stylesheets, and each picture, video
and audio by its file. One both old loads show that the new page lacks is red (`behaviour inventory: :hover
rule .card:hover`); each route's report lists every behaviour with `ported` or `missing`.

`plan --source` and `check --source` also read every behaviour the old app's source holds: its handlers, the
components and calls of animation libraries (framer-motion and motion, react-spring, GSAP, AOS, auto-animate),
its scroll hooks and listeners (`useScroll`, `useInView`, `new IntersectionObserver`, `addEventListener('scroll')`,
`onScroll`, `whileInView`), the `:hover` and `:focus` rules of its CSS files and its media elements, each with its
file and line (`.migrate/inventory.json` lists them before anything is converted). A full run (`--all`)
accounts for each: one the source keys (a handler by its text, a rule by its selector, a picture by its file, an
animated component by its text) is the live behaviour of that key on any checked page, ported where one page
has it on the port; one with nothing to key it by (a scroll hook, a CSS module's rule) is ported when a checked
page showed its kind and the port has every one of it. One no checked page showed is red, as nothing proves
the port has it: check a route that renders it, port it, or accept it (`report.inventory`). `--no-behaviours`
leaves the inventory out.

## Intended differences

Every failure carries an id (in `[brackets]` in the summary, `id` in report.json) that stays the same
across runs while the same difference is seen on the same route, role and viewport (the two origins are
replaced by `OLD` and `NEW` before hashing, so other ports do not change it). `accept <id> --reason ...`
adds it to `.migrate/accepted.json`:

```json
{ "accepted": [{ "route": "/about/", "dimension": "seo", "check": "title", "match": { "expected": "\"About | Lighthouse Walks\"", "actual": "\"About us | Lighthouse Walks\"" }, "reason": "Marketing renamed the page", "by": "Jack", "date": "2026-10-16", "id": "3f2a9c01de" }] }
```

Entries may be edited by hand: `route` is a glob (`*` within a segment, `**` across), `role` and
`viewport` narrow it, `dimension` may be `*`, `check` is a glob, and `match` takes `expected`/`actual`
(exact, or `/regex/flags`) or `element: { role, name }` (a failure about that element). A failure an
entry matches is shown as accepted, with the reason, in the summary, report.html and `status`, and does
not turn its route red; a route that was not fully compared (blocked, or let in differently) stays red.
An entry for a route checked in this run that matched nothing is listed as stale. `accept` is an
expert's tool, never needed to finish a migration: the skill tells agents never to write the file or
run `accept`, and to list a difference they believe is intended in their final report instead; the MCP
server has no accept tool, and an agent `run` drives is refused.

Some differences are accepted automatically, because the check has evidence that no visitor can see
them. Each is labelled `accepted automatically: <rule>` with its evidence in the summary, report.html
and `status`, and carries `accepted.automatic` (the rule) and `by: "markless-migrate"` in report.json and
results.json, apart from differences a person accepted:

| Rule | Accepted when |
| --- | --- |
| the old framework's own code, which the new page no longer loads | an `assets` failure for a script the old page loaded and the new page does not request, whose code carries a UI framework's runtime (React, Next.js, Vue, Svelte, Angular, Solid, Preact, Qwik, htmx, Alpine.js, by markers only that runtime has). A script the new page requests and does not get is still red, and so is one without a runtime, which another site may embed |
| markup the old framework adds for itself, with the accessibility tree and announcements otherwise the same | a missing accessibility tree line that is exactly the role and text of a framework's own markup the old page has and the new page lacks (Next.js's `next-route-announcer`, Gatsby's, SvelteKit's and Nuxt's announcers), and only while no other line of that route's tree and no announcement after an interaction differs |
| live content inside a third-party embed that both pages show | screenshot differences that all lie inside iframes or images from another origin that both pages load from the same address at the same place, or a third-party image at the same address that came back a different size |
| the same image at another resolution, which the new page lists in a srcset | an `assets` image-size failure or screenshot differences that all lie inside images the new page draws from another width of the old page's file (the same image optimizer source, such as next/image's `url`, or the same path), with the same aspect ratio and at least as many pixels as the box it fills, whose 8 px blocks average to nearly the same colour on both screenshots (resampling moves single pixels, another picture moves the blocks), in the page's screenshots and in every state's; `convert` writes these srcsets so each device downloads the width its box needs |
| an image the page does not draw at this viewport, which the new page loads only once it is drawn | an `assets` image-size failure for an image neither page draws at that viewport (a dark-mode twin, a banner a phone hides) that the old page fetched anyway and the new page marks `loading="lazy"`, so it was never fetched |
| an element neither page lets a visitor use, for the same reason | a "not exercised" control the old page would not let the pointer reach even after the remedies above, which the new page refuses for the same reason (covered, hidden or outside the page); a control missing from the new page, or one the new page lets a visitor use, is still red |
| framework internal: browser storage only the old framework's own code writes | storage keys, after the page loads or after a step, that the old page keeps and the new page does not, each written by the old framework: htmx's `htmx-history-cache` and `htmx-current-path-for-history` when the old page loads htmx's runtime and the new page does not, or a cookie whose value is in a server framework's own sealed format (Laravel's encrypted `XSRF-TOKEN` and session cookie) that the new page does not set; a key the app writes (a theme, a cart, a preference) among them keeps them all red |

Anything else stays red until it is fixed or a person accepts it. An expert may turn a rule off in
`.migrate/overrides.json` (`{ "automatic": { "live-embed": false } }`); the file is optional.

## Observations, and judging a check again

Everything a check observes in a browser or over HTTP is kept as data, apart from what it decides: each
route's page loads, journey replays, forced states, widget probe and control parity readings, motion
recordings and timings, as rows in `.migrate/observations/` (`--observations <dir>` puts them elsewhere).
`run.ndjson` holds the run's settings and its own observations (its routes' kinds and template groups,
sign-ins, coverage, navigation, endpoints and page loads), `routes.ndjson` one line per checked route
with every row its check made, and `blobs/` each screenshot and frame once, named by the SHA-256 of its
bytes.

`markless-migrate check judge [<dir>]` judges those rows again with the checker as it is now, with no
browser: it answers each observation the check asks for from the rows, in the order the check made them,
and stops with an error when the check asks for one the rows do not hold. A change to how check decides
(a tolerance, a new reading of the rows, a finding's wording) is scored on an earlier run's rows in
minutes, and the result is the report a fresh check would give on the same pages. `--report
.migrate/report.json` compares the two route by route and exits 6 on any difference; `--out <dir>` writes
the judged report.json and report.html.

The check workflow uploads each shard's observations as `check-observations-<shard>`: one
`observations.tar.zst`, kept for 3 days. Unpack it into a folder and judge that folder:
`mkdir obs && zstd -d --long=27 -c observations.tar.zst | tar -xf - -C obs`.

## The original's recording, table by table

`check --original <dir>` (check.yml with `dataset=true`) reads the old side of a route from the original's recording instead of observing it: tables of rows produced once by `original.yml` (`src/data/original/`), published as release assets beside the original's build. Each table has a producer version in `datasets.lock`; a checker change that changes a table's rows moves its version.

The recording is read table by table, never as one block:

- A table is read only at the version `datasets.lock` names. A table of another version is not read, and its stage is observed live; the other tables of the route are still read.
- Tables one observation produces together are a group (`GROUPS` in `dataset.ts`): the loads and their third-party answers; the controls, journeys and replays of one exploration; each other table alone. A route's group is read from one production, never mixed.
- Each table declares the tables its producer reads of the same route (`INPUTS`): the journeys, forced states and shortcuts read the loads (their timers and stylesheets), and the routes row reads the loads (sockets) and the replays (whether a journey made a request). A production records, per route, the digest of every table's rows it wrote and of every input it read, and the layout owners the journeys were explored under. A group is read only beside input rows with those digests, and the journeys only when the check's own layout owners are the recorded ones (`compose.ts`). So a row is never read beside other inputs than the ones it was produced from.
- A route's table the recording lacks, or holds only beside other inputs, is observed live, and the route is listed in `.migrate/dataset-missed.json` for a later production.

A production runs against the recording so far (`original produce --from`): for each route it produces only the tables the recording lacks at today's versions, with every table produced from them (`producedWith`), reading the other inputs from the recording, and only the producer's declared inputs (`upstreamOf`). The result is a dataset of those tables alone, published beside the others; `scripts/original-dataset.ts download` reads all of them as one, each route's table from the newest dataset that holds it as above. A dataset published before table productions records no digests: its groups are read only beside its own rows, and its journeys only while the layout survey's version is the one it was produced at.

When a change moves a version in `datasets.lock`, a dispatched `recording-refresh.yml` brings the recording up to it (it never runs on a push: a journeys bump costs about 210 runner-hours on shadcn-ui, so one refresh follows several bumps): `original.yml` finds the routes the recording lacks a table of (`original-dataset.ts stale`) and produces just that, so a bump of the forced states costs a production of the forced states, not of the whole site. Every table the producers read moves the tables read from it: a bump of the loads produces everything but the served pages again. `original.yml` with `whole=true` produces everything again.

## A whole-site check in waves, and its report so far

A check of every route takes hours on the hosted runners: a route took 2000 to 3300 s on one (measured 2026-12-06), and
612 routes on about 30 runners is many hours of wall time. Defects repeat across the routes one template builds, so
check.yml takes a site's routes in waves, and every finished route can be read at once.

**The first wave.** The layout survey's slices group every page of the site by template as each shard does (URL pattern,
the old page's layout and the kinds of control it renders, `src/check/templates.ts`); `scripts/check-shards.ts groups`
joins the groups from the slices' reports. `dealWaves` then orders the routes: one route of each template group, biggest
group first (its representative, or in a run of some routes its first member among them), then every other route, the
bigger groups' routes first. The first wave is those leading routes packed into at most as many shards as run at once
(24 for a whole site), the routes that exercise the leads' shared layout controls first (from the layout survey: on ui.shadcn.com
/blocks owns the header of 22 of 26 leads, which a wave without it reported as never exercised), each shard's routes estimated within `FIRST_WAVE_SECONDS` (2400 s, an hour less the 20 minutes a
run spends before its first Check step begins), from each route's newest time in earlier runs (a route stopped at its
deadline scaled up to the steps it had left, a route nobody timed counted as the median). A lead estimated past that on
its own goes first among the later shards. The later shards are dealt as before (`split`, to fit the Check step), each
holding its routes in wave order, and the matrix lists the first wave first, so it starts first. Every route is still
checked; only the order changes. The waves are `waves.json` in the run's `check-shards` artifact. ui.shadcn.com has 242
template groups over its 612 pages, 55 of them of more than one page (the largest 66 and 59 pages) and 187 of one page
(pipeline run 47436495221). Its first wave is estimated at 24 shards holding 26 routes, whose groups hold 300 of the 612
pages. `waves`: empty takes a first wave for a check of 50 routes or more, `on` for any check, `first` checks the first
wave alone (each engine's own passes too: they take the pages Chromium's shards were dealt, `pages.json` beside them), `off` deals the routes as they come.

**Each verdict as it finishes.** Beside each shard's Check step, `.github/actions/route-stream` runs
`scripts/route-stream.ts`, which uploads each route's result as its own artifact, `check-route-<shard>-<n>`, the moment
the check writes it to `.migrate/check-progress` (as the report would mark it, when the check keeps that). When the shard
ends, however it ends, `check-verdicts-<shard>` holds its routes as the merge reads them (its report, or its progress
files when it stopped before one), and each route without a result with the stages its check finished (its profile lines).
A route's own verdict comes before its shard's page load, navigation and shared-layout rows, which come with the shard's
final verdicts.

**A route stopped at its time limit continues.** A route may take `--timeout` (3600 s in CI) and no more, so one route
cannot starve its shard. Each shard checks with `--continue-dir` (`src/check/continuation.ts`): a route's finished work is
kept as it finishes, each stage's row (keyed by the stage, the request the judge made of it and the page-load row, as reuse
keys them), and inside the journeys stage, which alone can take longer than the limit, its own units: the exploration of the
original one journey at a time (each control's journey with what it revealed), and every replay of a journey on each side and
pass (second old, new, third old) as it finishes, inside the same pool, so nothing runs fewer at once; the later parts
(session-ending, unreachable, dark-mode replays) each whole; and the touch stage, which on a page of 500 journeys alone took
longer than the limit (/colors and /create?base=aria, run 48099220291, measured), each control's taps on each phone as they finish. A route stopped at its limit that kept anything is reported with
cause `check continues` and the steps it finished, and is not passed. The stages it finished also go to the reuse store as any
finished stage does. When the shards end, `continue-plan` gives each such route a later shard of its own (2001, 2002, ...,
`check-continued`), and the `continue` job takes the kept work back (`check-continue-<shard>`) and checks only what is left:
the judge asks for the same stages with the same requests, and the first one with no kept row is where the last part stopped.
It runs part after part, each under the same limit, until the route has a verdict, a part keeps nothing (what it was running
does not fit the limit even alone, and the route stays not finished with that said), or the job has no room for another
part; a route still continuing then goes on in a second round (`continue-plan-2`, `continue-2`, shards 2101 and up). The verdict says how many parts it took and each one's seconds (`continued`), and the merge and the report so far take
it in place of the part that stopped. The kept work belongs to one run: its key holds the route, its role and the run's flags,
and it travels only in this run's artifacts. A route earlier runs timed past three quarters of its limit is still checked in slices across jobs as
before; check.yml's `slicing: off` checks every route whole instead, so a long route continues rather than being sliced.

**Each engine's own passes.** The behaviour stages in Firefox and WebKit (journeys, the drawing gesture, menus, shortcuts,
each engine's port against the same engine's original) run as shards of their own after Chromium's, one engine per shard
(`check --engine-pass <engine>`): the page is loaded as the route's full check loads it, then only those stages run in that
engine, each route within its own `--timeout`. A route's Chromium verdict never waits for them. Their verdicts stream as
`check-<engine>-route-<shard>-<n>`, and the merge folds each finished pass into its route (`foldEngine`): every row names its
engine, and a row Chromium's own check reports word for word is reported once, by Chromium. A pass that did not finish adds
no rows and is listed under the route's `enginePasses` with why; it fails the run's gate as a route not checked to the end does.

**The report so far.** `node scripts/check-report.ts <run id>` reads those artifacts and the jobs' states while the run
runs, and after it ends, was cancelled or timed out, with no merge: routes done, red rows grouped by cause across routes,
the groups holding most routes first, routes continuing (a route stopped at its time limit that a later part checks, with the stages it
finished and where its next part stands, never as passed), routes not finished, shards still running and shards waiting for a runner, then each engine's own passes apart:
routes done, red in that engine and not finished, and its shards running and waiting. `check-report.yml` prints it every 15
minutes for every check or pipeline run in progress, and once more for a run that ended in the last 30 minutes. A route
sharing its layout waits for its owner's verdict before taking the owner's rows, as the merge does. At the end it groups
exactly as the merged report: the merge job checks that (`check-report.ts compare`) on every run.

## Command-line tools

When the product includes a command-line tool (a scaffolder, a code generator, shadcn's `shadcn add`),
`markless-migrate cli` checks the new tool against the old one the way `check` checks pages. Cases live in
`.migrate/cli.json`:

```json
{
	"old": { "command": ["node", "../old-app/packages/cli/dist/index.js"] },
	"new": { "command": ["node", "./bin/cli.js"] },
	"ignore": ["node_modules/", "pnpm-lock.yaml"],
	"replace": [{ "pattern": "id-[a-f0-9]{8}", "with": "id-<hex>" }],
	"cases": [
		{ "name": "init with answers", "args": ["init"], "env": { "REGISTRY_URL": "https://registry.example" },
		  "files": { "package.json": "{\"name\":\"app\"}" },
		  "stdin": [{ "expect": "Which style", "send": "\r" }, { "expect": "Base colour", "send": "\u001b[B\r" }] },
		{ "name": "add a component", "args": ["add", "button", "--yes"], "files": { "components.json": "{}" } }
	]
}
```

Each case runs the old tool twice and the new tool once, each in its own temporary working directory with
the case's `files` written first, a temporary HOME, a clean environment (PATH, TZ=UTC, LANG=en_US.UTF-8,
NO_COLOR=1, then the case's `env` and the side's own `env`) and the case's stdin: plain text, or answers
each sent once its `expect` pattern shows in the output since the last answer (a prompt that never shows
is reported). Compared, with the run's directories, colours, durations, versions and ISO timestamps
normalised in output and file contents (and `replace` applied after), and with whatever differed between
the two old runs allowed to vary: the exit code, stdout and stderr line by line, every file the run left in
the working directory and in `~/` (text contents line by line, binary and large files by hash; `ignore`
leaves paths out), and every request made (method, URL and text body, as a set). A Node tool is started
with `--import` of a network shim that logs `fetch`, `node:http` and `node:https` requests and, by default,
answers `fetch` from `.migrate/cli-network/<case>.json` and refuses the rest, so both tools see the same
registry; `--record` first runs the old tool against the real network and writes that file, and
`"network": "live"` lets every request through. The report is `.migrate/cli-report.json`; `cli` exits 1
when a case differs. Limits: requests a non-Node tool makes are not seen; `node:http` responses are not
replayed (only logged, and refused under replay); prompts read stdin as a pipe, so a tool that needs a TTY
(raw-mode key handling) has to be driven with its own non-interactive flags for now.


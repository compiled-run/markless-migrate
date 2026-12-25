# Migration log: vite.dev homepage to Markless

The real Vite homepage (https://vite.dev/, VitePress with the `@voidzero-dev/vitepress-theme`), ported to a
Markless app in `examples/vite-dev-markless` by Claude Code (Opus, on the owner's subscription) with
`markless-migrate` checking every step. Only `/` moves to Markless; every other route stays on the old app.

## Set-up

| What | How |
| --- | --- |
| Old app | `git clone --depth 1 https://github.com/vitejs/vite` at `df7503c` into `~/dev/scratch/vite`; `pnpm install`; `pnpm --filter vite run build` (the docs import the local `vite` package); `DEPLOY_PRIME_URL=https://vite.dev COMMIT_REF=b6c20f6a pnpm docs-build`; `vitepress serve --port 4710` |
| Matches production? | Yes. The `/` HTML's visible text and `<head>` are identical to https://vite.dev/ (asset hashes aside) once the build gets production's two Netlify variables: without them the footer reads `(dev)` instead of `(b6c20f6a)` and adds a "Vite 8 Docs (release)" link |
| New app | `npm create markless@latest -- vite-dev-markless --yes --starter app --no-git --no-workspace` (published 0.4.0), served from its production build (`npm run build`, `node .output/server/index.mjs`) |
| Inventory | `plan --old http://localhost:4710 --source ~/dev/scratch/vite/docs --limit 30` |

The repo pins `pnpm@12.11.2`, whose native binary fails to start on this machine (`ENOEXEC`); `npx pnpm@12.11.2` works.

## How the homepage was ported

- Markup: each section of the old page's rendered DOM was drafted into `.tsrx` by `.port/to-tsrx.mjs` (it walks the
  live DOM, so SVG attribute case and the Iconify icons the old page fetches at runtime come out as inline SVG),
  then split into one component per Vue component (`components/*.tsrx`) and the repeated parts rewritten as data
  plus `@for` (testimonials, sponsor tiers). Vue's scoped-style attributes (`data-v-*`) stay, because the ported
  stylesheet selects on them.
- Styles: the old build's stylesheet (Tailwind 4 output plus VitePress and the theme's scoped styles), with every
  `url()` pointed back at the theme's source file by byte comparison (`.port/port-css.mjs`) so Vite re-hashes them
  (`styles/vite.css`). `styles/home.css` holds what the Vue components decided in JavaScript and Markless 0.4.0 can
  only do in CSS (see "Markless 0.4.0 findings").
- Assets: images and fonts imported from the theme's sources; `public/trusted-by/`, the favicon and the OG image
  copied from `docs/public` so they keep their URLs.
- Interactions in Markless: the four header flyouts (hover, click, focus leaving), the mobile menu (accordions,
  Escape, focus trap, scroll lock), the install tabs and their copy buttons, the banner's close button.
- Load-time JavaScript in `page-scripts/page.ts`, a plain module script bundled by `page-scripts.config.ts`: the three Rive
  animations, the search shortcuts (`/`, Ctrl/Cmd+K) and the search buttons, which load `page-scripts/search.ts` on first
  use (a port of VPLocalSearchBox on the same MiniSearch index, copied from the old build by
  `scripts/search-index.mjs`).
- Sponsors: rendered on the server from the same live `https://sponsors.vite.dev/sponsors.json` the old page fetches
  in the browser after load.

## Deployed

| What | URL |
| --- | --- |
| Front door (project `migrate-demo`) | https://markless-migrate-demo.vercel.app, index at `/_migrate/`, report at `/_migrate/report.html` |
| Markless app (project `vite-dev-markless`) | https://vite-dev-markless.vercel.app |
| Old app (project `vite-dev-old`) | https://vite-dev-old.vercel.app |
| The port on Cloudflare (Worker `mm-vite-dev-new`, files alone; from 2026-12-22) | https://mm-vite-dev-new.long-wildflower-ecf7.workers.dev |

`deploy/vite-dev/deploy.sh old|new|front` builds and deploys each. `/` is not switched yet (it is not green;
see "What is left"), so the front door serves the old app everywhere until the owner switches it; the Markless
homepage is live at its own URL, where every other path is forwarded to the old app.

## Iterations

| # | Started | Took | What check caught | Fix |
| --- | --- | --- | --- | --- |
| 0 | 18:32 | did not finish | Baseline against the untouched starter hung (see tool finding 1); a second agent's migration was also serving on the starter's port 4411 | Moved to dedicated ports (old 4710, new 4712 frozen snapshot, 4713 for development) |
| 1 | 23:52 | 158 s | 262 failures, red on visual, assets, css, a11y, i18n, behaviour, network, weight. `lang` was `en` and `data-theme`/`data-variant` missing on `<html>` (so every element's `-webkit-locale` and the dark theme's link colours differed); two hidden logo images in the always-present mobile menu shifted every image position; the Rive files and search index came from different URLs or as a `fetch`; the Iconify and sponsors requests were gone; 680 kB of JavaScript on the wire against 140 kB | `<html>` attributes through a Nitro middleware; the menu logos rendered only while it is open; Rive files emitted at the old `/assets/name.hash.ext` URLs; search index loaded as a module chunk; same-page links scroll instead of reloading; Brotli on public assets |
| 2 | 00:08 | 149 s | 190 failures. My CSS-only logo strip kept 12 hidden images in the DOM (every later image position shifted); my `#app` div plus the router's `data-async-container` paired generic elements wrongly; Rive canvases sized differently after breakpoint crossings; links to other pages log the old app's FloatingVue error; JavaScript on the wire 148.5 kB | Logo strip as Markless state with two static `@if` arms, set by a `logofit` event the page script dispatches from LogoGrid.vue's overflow check (DOM swaps outside Markless broke its DOM-order resume locators); dropped `#app`; Rive recreated before the size attributes are patched, and only the attributes whose bound value changed, as Vue does; the docs pages' CSS, images and fonts forwarded too; 29 handlers folded into 9 delegated ones |
| 3 | 00:22 | 150 s | 20 failures: canvas sizes and hero pixels in forced widths, a footer margin, the three missing requests, weight, ten FloatingVue steps | Rive bundled into the page script (one request fewer, starts sooner); new tool fix 2 |
| 4 | 00:28 | 139 s | 36 failures: the canvases now raced the two-frame sample the other way | Tool fix 2 (`fbd8778`): forced states wait for the network to go quiet |
| 5 | 00:39 | 148 s | 19: no canvas-size failures left; remaining state screenshots differ only on the Rive canvas | Preloaded the banner image the footer shares |
| 6 | 00:46 | about 180 s | 20, same kinds | Pruned the copied theme assets to the 43 files used (8.5 MB to 3.3 MB) |
| 7 | 00:52 | 183 s | **21, all in five kinds the owner has to rule on** (below); http, auth, rendered, seo, assets, css, i18n and data green | none: these are not fixable in the app without making it worse, see "What is left" |

The machine slept between 19:07 and 23:35; that gap is not part of any timing above. Hands-on time from the first
`plan` to the deployed apps was about five hours, of which roughly 1.5 went to the two tool bugs that made `check`
hang or flap, and most of the rest to Markless 0.4.0 limitations (findings below).

## What is left on `/` (iteration 7)

Each needs the owner's ruling; the tool lets only a human accept a difference. The scratch copy in `/tmp/vd/acc`
was used to confirm the entries below parse and match; `.migrate/accepted.json` was not written.

1. **Iconify icons** (`network`, 2 failures): the old page fetches 10 icon definitions from `api.iconify.design` in
   the browser after load; the Markless page has the same SVGs inline. Recommend accepting.
2. **Sponsors** (`network`, 1): the old page fetches `sponsors.vite.dev/sponsors.json` in the browser and fills the
   sponsor grid after load; the Markless page fetches the same live file on the server, so the grid is in the HTML.
   Recommend accepting (porting the browser fetch is possible, but would mean a client-rendered grid and a layout
   shift, for no visible difference).
3. **JavaScript downloaded** (`weight`, 1): 146.7 kB against 140.1 kB locally (old gzip, new Brotli); on Vercel,
   192 kB in 155 requests against 147 kB in 7. JavaScript **run** at load drops from 210 kB to 63 kB (-70%). The
   extra bytes are Markless 0.4.0's own runtime chunks and the route's render data, which it modulepreloads and
   which the app cannot opt out of (finding 14). Recommend accepting as a known Markless issue, not as intended.
4. **Hero animation frame in forced-state screenshots** (`visual`, 6 to 8 per run, ids vary): every differing
   region lies on one of the three Rive canvases. Rive advances on `requestAnimationFrame` time, which `check` does
   not freeze, and the Markless page starts the animation at a different moment (its `load` event fires at about
   600 ms locally against 100 ms). The default-state screenshots pass. Recommend accepting, matched by check
   `screenshot in *` (broad: it would also hide a real visual change in a forced state, so re-check by eye).
5. **FloatingVue error after following a link to another page** (`behaviour`/`a11y`, 10): every full load of an
   old docs page logs `Failed to patch FloatingVue ... reading 'Popper'` (seen on a direct load of
   http://localhost:4710/guide/ too). The old homepage navigates with VitePress's client router and never reloads,
   so its journeys do not see it; from the Markless page the same link is a normal page load of the old app.
   Recommend accepting.

Commands, run in `examples/vite-dev-markless` (the ids are stable; 4 and 5 need hand-written entries because
their ids vary or there are ten of them):

```sh
# the two apps, if they are not still running:
#   (cd ~/dev/scratch/vite/docs && npx vitepress serve --port 4710)
#   npm run build && PORT=4712 HOST=127.0.0.1 node .output/server/index.mjs
M="node ../../src/cli.ts"
$M accept 6ffc3c1414 --reason "Icons are inlined as SVG at build time instead of fetched from the Iconify API"
$M accept 63c8009f1d --reason "Icons are inlined as SVG at build time instead of fetched from the Iconify API"
$M accept 2a17311a61 --reason "Sponsors are fetched on the server and rendered into the HTML"
$M accept 0611c0f315 --reason "Markless 0.4.0 modulepreloads its runtime chunks; JavaScript run at load is 70% lower"
# then add to .migrate/accepted.json:
#  { "route": "/", "dimension": "visual", "check": "screenshot in *", "reason": "Rive canvas animations run on the real clock", "by": "<you>", "date": "2026-10-17" }
#  { "route": "/", "dimension": "*", "check": "* link *", "match": { "actual": "/FloatingVue/" }, "reason": "The old app logs this on every full page load", "by": "<you>", "date": "2026-10-17" }
$M check --old http://localhost:4710 --new http://127.0.0.1:4712 --route / --source ~/dev/scratch/vite/docs --new-source .
$M switch /
../../deploy/vite-dev/deploy.sh front
```

## Weight of `/`

| | JS downloaded | requests | JS run at load |
| --- | --- | --- | --- |
| vite.dev (production) | 136 kB | 7 | 210 kB |
| Old build on Vercel | 147 kB | 7 | 210 kB |
| Markless on Vercel | 192 kB | 155 | 63 kB |
| Old, local (`check`) | 140 kB (gzip) | 7 | 205 kB |
| Markless, local (`check`) | 147 kB (Brotli) | 155 | 62 kB |

## Markless 0.4.0 findings

Each is worked around in the app; the workaround is named.

1. `onVisible` never fires until a user interaction wakes the page: the inline resumer skips `visible`, and the
   visibility observer is installed only by the full runtime (the visible primer that fixes this is in v0.5.0,
   unpublished). Its handler also receives `undefined` instead of the element. `attach` behaviours wait for the
   same trigger. Workaround: the Rive canvases start from a plain module script (`page-scripts/page.ts`).
2. `<Html lang="...">` attributes are read only from `document.tsx`/`.jsx`, but the starter scaffolds
   `document.tsrx`, which the router renders with a hard-coded `<html lang="en">`; a `document.tsx` is ignored, a
   plain `<html>` in `document.tsrx` is nested inside the router's, and a hand-exported
   `__marklessRouterHtmlAttributes` is dropped by the tsrx compiler. Workaround: `server/html-attributes.ts`
   rewrites the opening tag.
3. Text inside `<script>` is HTML-escaped (`&&` becomes `&amp;&amp;`, `=>` becomes `=&gt;`), which breaks inline
   scripts. Workaround: the three head scripts are written without `&`, `<` or `>`.
4. Attribute values are not entity-decoded (`href="...&amp;v=4"` is sent with `&amp;`), and in text only `&amp;`
   is (`&copy;` renders literally). Workaround: raw characters.
5. `@` in markup text is a parse error (`npm create vite@latest`). Workaround: a string expression.
6. A component `<style>` block is compiled to `.output/public/assets/*.css` but never linked into the page.
   Workaround: `styles/home.css`, linked from the document.
7. `aria-expanded={String(open)}` renders once and never updates; `open ? 'true' : 'false'` updates.
8. Inside a nested `@for`, attributes that read the outer row (`class={tier.linkClass}`) are dropped from the
   output. Workaround: the classes are copied onto each inner row.
9. An `@if` arm cannot hold an attribute binding, a component, or an `src={importedUrl}`
   (`MARKLESS_BRANCH_ARM_UPDATE_UNSUPPORTED`), so content with any dynamic attribute cannot be added and removed.
   Workaround: the mobile menu stays in the DOM behind `hidden`, with only its two logo images in an `@if` arm,
   using the old app's public `/vite-dark.svg` and `/vite-light.svg`.
10. An element handle used with optional chaining in a handler (`root?.contains(...)`) is not lowered
    (`MARKLESS_SYMBOL_MODULE_UNRESOLVED_GRAPH_REFERENCE`). Workaround: the handlers read `event.target`.
11. Props passed to a component whose handler captures them must be literals: an imported asset URL is
    "opaque" (`MARKLESS_CAPTURE_OPAQUE_PROP`), and so is an optional prop the parent leaves out; a destructuring
    default is rejected in markup (`MARKLESS_STATE_DESTRUCTURE_DEFAULT_UNSUPPORTED`).
12. A fragment root cannot contain a `<style>`, and two sibling roots separated by `;` pass the parser but fail
    type stripping with an unrelated message.
13. Void elements are serialised with closing tags (`<meta ...></meta>`, `<img ...></img>`).
14. The router modulepreloads 179 chunks (155 after folding handlers, since every event handler is its own
    chunk) for this page, including a 346 kB chunk holding the render code of the
    whole page (static sections included), and the Nitro server sends public files uncompressed by default.
    Workaround: `compressPublicAssets` (346 kB becomes 22.5 kB with Brotli).

## markless-migrate findings

1. **`check` hung forever on this page** (fixed, `cb2a909`, with `test/settle.test.ts`). `settle()` waited for
   each unfinished image's `loadend` event, which `<img>` never fires, and the homepage has eleven lazy images
   still loading after the scroll to the bottom, one of them inside `display:none` so it never loads. Now it
   waits for `load` or `error`, scrolls each pending lazy image into view first, and gives each image at most
   five seconds. 160 unit tests pass.
2. `plan --source` does not recognise VitePress (`framework not recognised`), so every route is "only in the
   crawl" and failures carry no old-side source line.
3. `config --nitro` writes a snippet for `markless({ nitro: { routeRules } })` from `@markless/router/vite`, an
   option the published 0.4.0 router does not have (it exports `router()`, which takes no Nitro options). What
   works is a top-level `nitro.routeRules` in `vite.config.ts`, which Nitro's Vite plugin reads. It also lists only
   crawled paths and the assets the crawled pages load, not the old build's lazily loaded chunks or root files;
   `scripts/old-routes.mjs` adds those.
4. A check whose origin drops a connection mid-load waits forever (seen when another process restarted the
   server under it); there is no overall timeout.
5. The weight dimension compares bytes on the wire, so an old server that compresses and a new one that does not
   look 5x apart for the same code.
6. **Forced CSS states were sampled two frames after the change** (fixed, `fbd8778`, with
   `test/states-settle.test.ts`): work a state starts, such as a canvas refetching its animation when the width
   crosses a breakpoint, landed in some runs and not others, so old and new raced. States now wait for the page's
   requests to go quiet (150 ms, at most 3 s) before freezing animations and sampling. 163 unit tests pass.
7. `requestAnimationFrame` time is not frozen (documented), so canvas animations differ in forced-state
   screenshots whenever the two pages start them at different moments; the old runs agree with each other, so
   the noise mask does not cover it.
8. A hand-written `accepted.json` entry without `date` makes `check` crash with
   `Cannot read properties of undefined (reading 'replace')`, though the README says entries may be edited by hand.
9. `check` once reported `margin-inline: 0` on the footer's first `section` (old: 16px) in four runs in a row with
   the element at the same position (x 16, width 1248); it reproduced in about 1 load in 6 outside `check` and not
   at all in iteration 7. Unexplained; it coincided with the footer's lazy image finishing after first layout.
10. Journeys abort third-party requests, so the old page logs `TypeError: Failed to fetch` for its own sponsors and
    Iconify fetches; only differences the new page adds are reported, so this showed up as noise in the expected
    side of every navigation step rather than as a failure.
11. Several other agents ran migrations in this worktree at the same time; one served on port 4411, which my
    first baseline used, and its server restarts made that check hang (finding 4). Dedicated ports fixed it.

## Markless 0.5.0 (2026-10-17)

Rebuilt on the published 0.5.0 packages (`@markless/*` 0.5.0, `vite-plus` 0.3.1). The page-scripts build runs through `vp build -c page-scripts.config.ts`: the starters alias `vite` to `@voidzero-dev/vite-plus-core`, which has no `vite` binary.

### Workarounds removed

| Workaround (0.4.0 finding) | Now |
| --- | --- |
| 2: `server/html-attributes.ts` rewrote `<html lang="en">` in every response, and `document.tsrx` exported `__marklessRouterHtmlAttributes` by hand | `<Html lang="en-US" dir="ltr" data-variant="vite" data-theme="dark">`; the middleware and the hook are gone |
| 3: the three head scripts written without `&`, `<`, `>` or quotes (script text was escaped) | the scripts use their quotes again |
| 8: sponsor classes copied onto every inner row (a nested `@for` dropped attributes reading the outer row) | the inner rows read `tier.linkClass`, `tier.logoClass` and `tier.emptyClass` from the outer row |
| 13: void elements closed (`</meta>`, `</img>`) | 0.5.0 writes them without a closing tag (no workaround was needed in the app) |

Kept: the Rive canvases, search shortcuts and logo strip in `page-scripts/page.ts`, a plain module script (`onVisible`/`attach` still do not run at load; `onIdle` would start them later than VitePress does).

New: the homepage is the same for every visitor, so it is kept on Vercel's CDN for an hour (`isr: 3600`; the sponsors it renders come from a live file). The search box's code loads at idle, and the appearance and search choices are written to storage as VitePress writes them.

### Check (against the deployments)

`check --concurrency 1 --route /`, old https://vite-dev-old.vercel.app, new https://vite-dev-markless.vercel.app.

`/`: red on a11y, behaviour, network, weight and responsiveness; 71 of 76 interactions exercised. JavaScript on the wire 143.3 → 145.6 kB (0.4.0: 192 kB in 155 requests), run at load 205.2 → 67.7 kB.

Responsiveness (slowest each side): first interaction old 56 ms → new 67 ms at 4x CPU (desktop 60 → 49 ms); navigation old 351 ms → new 424 ms at 4x CPU (desktop 137 → 291 ms).

What keeps it red:

1. The five owner rulings from 0.4.0 (Iconify and sponsors fetched on the server, the FloatingVue error the old docs pages log, Rive frames in forced-state screenshots), still unruled.
2. Weight: 1.2 kB over the old page (149.1 kB against an allowance of 147.9 kB).
3. Opening search fetches its 145 kB index, as VitePress does; the check counts any code a Markless interaction fetches. Loading the index on hover was tried and dropped: the pointer rests over the nav when the page loads, so the index counted in the page's weight.
4. Links from the homepage into the docs: the new app proxies those routes to the old one, so following one is a page load where VitePress navigates in place (205-271 ms → 277-424 ms at 4x CPU).
5. The install tabs' radios could not be clicked on the old page within the step's 3 s, so their coverage needs a person's accept.

Routes switched: none (as before). The front door (https://markless-migrate-demo.vercel.app) serves the old site everywhere.

## Every route, and the network contract of the old page (2026-10-18)

The route coverage check (`check --only coverage`) found 35 of the old site's 115 routes missing on the new app:
the Markdown copies of the docs pages (`/guide/why.md` and so on). What changed:

- **Markdown copies and llms files.** `scripts/llms.mjs <vite-docs-dir>` loads the docs' own VitePress config and runs
  the site's own `vitepress-plugin-llms`, with its settings, over the same Markdown the pages come from, and writes
  the 42 `.md` copies plus `llms.txt` and `llms-full.txt` into `public/`. All 44 files are byte for byte the old
  build's. The root ones were proxied to the old app before; they are now the new app's own files
  (`old-routes.json` no longer lists them). Routes on the new app: 115 of 115.
- **Iconify and sponsors in the browser, as the old page does.** The server now sends the 18 icons the old page
  fills at runtime as the same empty 16x16 placeholders, and `page-scripts/icons.ts` fetches the same two
  `api.iconify.design` URLs and fills them as `@iconify/vue` does. The sponsor grid is no longer rendered on the
  server: `page-scripts/sponsor-tiers.ts` fetches `sponsors.vite.dev/sponsors.json` after load and inserts the grid
  where the old page does (a sponsor without a name gets no alt text, as Vue leaves a null attribute out).
- **Weight.** Moving the sponsor grid out of Markless also stopped the router from preloading the page's render data
  (it was there for the async list). JavaScript downloaded on Vercel: 146.8 kB old → 110.7 kB new (was 149.1 kB,
  against an allowance of 147.8 kB); run at load 210.1 kB → 71.7 kB. The allowance was not touched.
- **Console errors after a link into the docs.** The old docs pages log FloatingVue's patch error on every full
  load (vite.dev does too). The check now compares such an error against what that unswitched page logs on a plain
  load from the old app, so the old page's own error is not counted against the port (tool change, with a test).
- **Copy button.** Without clipboard access VitePress copies through a hidden textarea and gives focus back, which
  fades the copied icon in and the language label out; the port does the same now (the new motion check caught it).
- **Rive.** No change to the animation code was needed: with the render data gone the page starts the canvases at
  the same moment as the old one on Vercel (first frame about 450-550 ms after navigation on both), and `/`'s
  motion check is green. A forced-width screenshot still caught a different canvas frame in one of two runs.
- **Front door.** The stale `/islands/:path*` rewrite is gone from `deploy/vite-dev/front/vercel.json` (not
  redeployed; no route is switched, and `deploy.sh front` regenerates the new app's rewrites when one is).

### Check against the deployments

`plan --old https://vite-dev-old.vercel.app --source ~/dev/scratch/vite/docs`, then the full check of every route
and dimension against https://vite-dev-markless.vercel.app. The first run left 22 routes unchecked for network
timeouts (the machine was running several other checks); those and the 11 red ones were checked again.

Routes on the new app: **115 of 115**. Route checks green: **101 of 115**, 10 red, 4 not checked (connection
timeouts to Vercel in both runs).

| Dimension | Result |
| --- | --- |
| coverage, http, auth, rendered, seo, css, i18n, data, weight | green on every route checked |
| motion | green on every route where it ran, `/` included |
| visual | red on `/` in one of two runs (a forced 640 px width caught a different Rive canvas frame) and on `/acknowledgements` |
| responsiveness | red on `/`: opening search fetches its 145 kB index as code (VitePress loads its index on open too), the language button answers in 51 ms against 32 ms, and links into the docs are full page loads where VitePress navigates in place (319-386 ms against 264-284 ms at 4x CPU) |
| behaviour, a11y, network, assets, responsiveness on docs pages | red on 9 docs pages, a different set in each run. Those pages are the old app's own, forwarded by the new app; the differences are click timeouts under load and Iconify picking a fallback host at random |

Routes switched: none. The front door still serves the old site everywhere.

## Every docs page on Markless (2026-10-20)

The docs pages are no longer forwarded to the old app. `scripts/import-docs.ts <vite-docs-dir>` writes each one from the vite repo's
own Markdown through the docs' own VitePress pipeline. A rerun from a clean checkout reproduces every file it writes, including the
blog feed, which now uses the docs' commit time as its clock. Caching comes from `cache plan` and `cache apply`.

### What fixed what

| Fix | Came from |
| --- | --- |
| Assets keep VitePress's `name.hash.ext` URLs; `.html` links open their clean page in place; `.html` addresses move to the clean URL before the docs' redirect rules; sponsor grids mounted together each fetch `sponsors.json`; translation links carry the query and hash; the not-found page fetches `hashmap.json` | `run --agent claude` from the check's reports (commit "fixes written by markless-migrate run") |
| The feed is reproducible; every layout keeps VitePress's `<div id="app">` (Markless 0.7.0 marks `<body>` as the router's container) | the import step |
| Weight red on 28 docs pages (113 kB against 105 kB) | Markless 0.7.0: 0.5.0 preloaded the 30 kB resume runtime on static pages, plus a 3.6 kB resolver per visible link (repro below; fixed upstream) |
| `/` never finished checking | checker: holding a loop swallowed the checker's own frame waits (#12) |
| VitePress page chunks with `-` in the hash; label-drawn radios | checker (#2) |
| 0.7 fragment fetches counted as new requests; fragment URLs not cached | checker and cache (#13) |

The search experiments the agent tried were reverted: loading the index at idle, a JSON index, and replacing focus-trap and mark.js.
None of them made a route green, and focus-trap and mark.js are kept libraries.

### Check against the deployments

`check --all --concurrency 2`, old https://vite-dev-old.vercel.app, new https://vite-dev-markless.vercel.app (Markless 0.7.0):
**166 of 184 routes green**, 18 red. Weight is green everywhere: the docs pages download about 71 kB of JavaScript, against
102-117 kB on the old app. `cache check` finds no problems: 57 pages prerendered, 100% CDN hits on the second pass.

What keeps the 18 red:

1. **Links to another page's section lose the hash** (`/guide/` "Hot Module Replacement (HMR)" lands on `/guide/features`, not
   `#hot-module-replacement`; also on `/config/build-options`, `/blog/announcing-vite3`). This is a Markless 0.7.0 router bug: an in-place
   navigation goes to the URL of whichever link to that page was prefetched (here the sidebar's `/guide/features`), not the link that
   was clicked. Minimal repro in `~/dev/scratch/markless-repros/static-page-preloads` (`nav-repro.mjs`): from a page linking `/b` and
   `/b#second`, following `/b` ends at `/b#second`.
2. **`MARKLESS_EVENT_DISPATCH_UNMATCHED` on `focusout`** of the search box's input (built by a page script) when a link is followed
   with search open: 17 routes through the shared layout.
3. **Theme switch, then reload** (14 routes): on the old page the switch reads "Switch to light theme" after the reload; on the new
   page it does not change. Another worker owns the theme toggle.
4. **`/live` countdown**: the old page's 1 s timers tick during the "Close banner" step and the new page's do not. That is a live
   clock compared step by step: a checker nondeterminism, not a port difference.
5. **Search on `/`**: opening search fetches its index (VitePress does too); the checker requires that no code be fetched.
6. `/blog.rss` `lastBuildDate`: the deployed old feed carries the old build's time, the port the docs' commit time.
7. `/changes/hotupdate-hook` copy-button motion, `/blog/announcing-vite6` one computed style, and the not-found page's
   `hashmap.json` content (VitePress's hashes of its own chunks).

## Markless 0.8.0, and the follow-ups (2026-10-21)

The app is on Markless 0.8.0 from npm (core, router, analyzer, typescript-plugin; Node 24.15 here, 0.8.0 needs 22.18+).

### What fixed what

| Red before | Fix | Came from |
| --- | --- | --- |
| The 0.8.0 build: 25 docs pages failed to parse, and the header and document | TSRX now reads `//` and `/*` in template text as comments, so the importer writes the `/` that starts one as `&#47;` (pages regenerated by import-docs; a second clean rerun reproduces every file); a code block or `@if` arm renders one node, so the hand-ported header's and document's multi-node arms are wrapped in a fragment `<>...</>` | the import step, and the 0.8.0 language change |
| Links to another page's section lost the `#section` | none in the port: the router fix in 0.8.0 | Markless |
| `MARKLESS_EVENT_DISPATCH_UNMATCHED` on the search input's `focusout` (17 routes) | none in the port: fa58a8f8, in 0.8.0 | Markless |
| Theme switch, then reload (14 routes) | the switches keep the served `aria-checked` until the theme first changes, as VitePress's hydrated switch does (after a reload in dark both sites read "Switch to light theme" with `aria-checked="false"`). A port difference, not a Markless bug | `run --agent claude` |
| `/live` countdown during a step, and in the page's tree, text and screenshot | the checker compares a clock by being there, not by its reading (#17, #20), and now in the screenshot at each forced viewport width too | checker, with tests |
| Search fetching its index on open | allowed when the old app fetches code on the same interaction in every run and the new one fetches no more (#17) | checker, with a test |
| `/blog.rss` `lastBuildDate` | a feed's build date compares as a date (#17) | checker, with a test |
| Not-found page: `hashmap.json` fields "no longer shown" | the fields were only in VitePress's `<link rel="prefetch">` chunk URLs; a script's `src` and a resource hint's `href` load code and show nothing | checker, with a test |
| Page guard on `/live`: the default primary-button image not loaded | `<html>` is served without `data-variant`, which the first page script sets, as the theme's `enhanceApp` does; the appearance is written once at load, as `useColorMode`'s immediate watch does; Iconify falls back to its two other hosts after 750 ms, as `@iconify/vue` does | `run --agent claude` |
| `/live` weight on Vercel: 111.3 kB against an allowance of 109.9 kB | `home.js` (the homepage's Rive code, 36.7 kB) is preloaded on `/` only: now 74.6 kB against the old 108.9 kB | `run --agent claude` against the deployment |

### Check against the deployments

`check --all --concurrency 2 --timeout 1800`, old https://vite-dev-old.vercel.app, new https://vite-dev-markless.vercel.app
(Markless 0.8.0): **177 of 184 routes green**, 6 red, 1 not checked (`/blog`: the old app timed out twice). The
timeout was raised from 600 s because the machine was shared with other agents' builds and checks (load average 15-25):
in the three runs before at 600 s, `/` never finished, and every page sharing its header stayed red as "not exercised".

What keeps the 6 red:

1. **`/`**, as before: the logo strip's and hero's computed styles, a forced-width screenshot near the Rive canvas, the
   banner button's hover fade, the Rive frames, and opening search at 4x CPU (101 ms against 56 ms: it now fetches its
   box and index on open as VitePress does, so only the time is red).
2. **Copy buttons** (`/blog/announcing-vite3`, `/config/build-options`; other pages in other runs): "old does not
   animate" on one run, "new does not animate" on another, on a different button each time. Both run VitePress's
   `useCopyCode`: clipboard access is denied, the copy goes through a hidden textarea, and a 2 s timer clears "Copied"
   and blurs the button. Under this load the checker's observation can land on either side of that timer: a checker
   nondeterminism, not fixed here.
3. **`/acknowledgements`**: three forced-width screenshots where the new page's sponsor grids are one column. The run
   agent saw the new page's window report 1x1 px for a moment while the checker took its three screenshots at once,
   and the grids' resize code (VitePress's, unchanged) read it. I could not reproduce a 1x1 resize with plain
   Playwright; the route was green on its own rerun.
4. **`/changes/`** ("Close banner" click timed out) and **`/guide/api-environment`** (first copy click 72 ms against 48 ms):
   load: neither failed on its own in the three runs before.

Routes switched: none (the run agent's `switch /live` was undone; switching is the owner's call).

## Page load against vite.dev (2026-10-21)

PageSpeed Insights (mobile, one run each) scored the port 69 (FCP 2.6 s, LCP 7.8 s) against vite.dev's 77 (FCP 2.4 s, LCP 5.1 s).
`check` had no page-load dimension; it has one now (`load`, Lighthouse mobile, median of runs, red only beyond the noise between them).

What Lighthouse measured (`npx lighthouse@12 --form-factor=mobile --only-categories=performance`, Chrome 155, runs interleaved, medians):

| | Performance | FCP | LCP | Speed Index | LCP breakdown (TTFB, render delay) |
| --- | --- | --- | --- | --- | --- |
| port before (5 runs) | 72 | 1.69 s | 4.61 s | 2.48 s | 632 ms, 3975 ms |
| port after (11 runs) | 92 | 1.70 s | 3.27 s | 2.40 s | 648 ms, 2625 ms |
| vite.dev (11 runs) | 78 | 1.74 s | 5.68 s | 2.16 s | 1534 ms, 4143 ms |
| vite-dev-old (11 runs) | 80 | 1.83 s | 5.11 s | 2.14 s | 614 ms, 4500 ms |

The LCP element is the hero heading on all three: text, so the load delay and load time are zero and the time is render delay.
Lighthouse simulates a slow phone from one fast load: its LCP is as late as the slowest request that began before the heading
painted. Rive's wasm and `.riv` files started before it, and a Rive task (the `.riv` decoding its embedded image) held the load
event back and ended in a layout, which the Speed Index estimate counts at its simulated end, after those downloads.

| Red before | Fix | Came from |
| --- | --- | --- |
| `load` FCP and Speed Index against vite.dev | the homepage's Rive canvases start in a task of their own once the page has loaded | `run --agent claude --only load` against the deployment |
| The router's landing modulepreloads at High priority, which Lighthouse counts as render-blocking for FCP | `fetchpriority="low"` (Markless #66, merged; reaches the port with the next Markless release) | Markless |

Still open: the HTML is 21.7 kB compressed against vite.dev's 10.1 kB, over the 14.6 kB that fits in the first round trip
of Lighthouse's simulated connection (one 150 ms round trip on FCP); 3 kB of it is the import map of every chunk on the site.
The heading's font (APK Protocol, no `font-display`) is fetched only after the stylesheet is parsed, on vite.dev as here, so
the heading shows a frame after the first paint; preloading it moved LCP from 4.24 s to 2.24 s on a local copy.

## Embeds: the Vite 6 keynote video as a Markless component (2026-10-22)

`run --agent claude` on `/blog/announcing-vite6` turned the theme's YouTube frame into `components/embeds/youtube-embed.tsrx`
(poster and channel picture from YouTube's own addresses, the title and channel from oEmbed, Roboto served by the app),
placed by the docs importer for every `full-width-youtube-video` frame; a click or Enter loads the same frame, playing.
It was promoted to markless-migrate's `youtube` adapter. The embed step against https://vite-dev-old.vercel.app (live):
the same at desktop in light and dark and at mobile in dark; at mobile in light 22 pixels of 66,000 differ (12 at the
rounded corners, where the old page clips a frame and the component a box, and 10 inside the poster), over the
checker's limit of 20, so that row is red; locally the agent measured 9. Activation is the same by a click and by
Enter at both viewports (the video plays). PageSpeed Insights (mobile, median of 5), this port without and with the
change: 3,103 -> 2,314 kB, 69 -> 60 requests, FCP 7.86 -> 2.25 s, LCP 18.2 -> 10.5 s, TBT 229 -> 0 ms, score 52 -> 68
(the page's other weight, its Rive canvases and images, is unchanged). https://mm-embeds-evidence.vercel.app.

## Markless 0.9.0 (2026-10-22)

The app is on Markless 0.9.0 from npm (core, router, analyzer, typescript-plugin). Nothing else changed: the pages,
the importer and the toolchain build as they did on 0.8.0, and no workaround was added or removed.

### Check against the deployments, before and after

`check` on the ecosystem suite's sample (`/`, `/guide/`, `/guide/features`, `/config/build-options`, `/live`),
`--concurrency 2 --timeout 1800`, old https://vite-dev-old.vercel.app, new https://vite-dev-markless.vercel.app on
0.8.0, then the same on 0.9.0 once deployed:

| | 0.8.0 | 0.9.0 |
| --- | --- | --- |
| Routes green | 1 of 5 (`/live`) | 1 of 5 (`/live`) |
| Failures, not counting "not exercised" | 16 | 24 |
| "Not exercised" | 172 | 150 |
| Page load (lab, mobile, median of 10 or 5) | score 84, 92, 92, 92, 53 | score 82, 92, 92, 92, 53 |

No failure is new in kind. What the counts move on:

- `/config/build-options`: 6 more rows on the copy buttons' motion (the 2 s "Copied" timer under load, the checker
  nondeterminism the 0.8.0 section describes; a different button each run).
- `/`: two forced-width screenshots near the Rive canvases instead of one (quarantined in the ecosystem suite for the
  same reason), and the first search open (52 ms and 99 ms against 24 and 56 ms), which 0.8.0 also had red: the
  0.8.0 run could not click the control at all this time, so it was not measured there.
- `/guide/`: PageSpeed Insights' Speed Index (5.07 s against the old site's 3.43 s), the one PageSpeed row either run
  produced; the lab Speed Index of the same page is the same on both versions (1.54 s and 1.57 s).

### Again, with the checker's noise settled (2026-10-23)

Two of the differences above were the checker's, not the port's, and markless-migrate now settles both: a recording
holds the copy buttons' 2 s reset until it has filmed the click and then waits it out on both sides (#46), and a
canvas an animation draws (the Rive hero) is masked in screenshots and left to the motion check's frame-by-frame
comparison (#47). The same sample against the same 0.9.0 deployment, `--no-psi`: 18 failures, not counting "not
exercised" (24 before), with motion 8 to 0 and visual 3 to 1. What is left: the same 8 computed-style rows on `/` as on
0.8.0; one mobile screenshot band at the logo strip; `/`'s first search open (189 and 64 ms against 24 ms, fetching the
search code); the announcing-vite6 stylesheet still applied after an in-place navigation to `/` (as on 0.8.0); a lab
score on `/guide/` (92 against 99) and `/live`'s lab LCP (one run of ten at 14 s); and on `/live` four icon requests to
Iconify's two fallback hosts, which `@iconify/vue` and the port both make when the first host answers after 750 ms.
That last one also turned `/live` red this run, so no route is green in it.

## Interactions witnessed side by side, and Markless main with #140 and #149 (2026-10-23)

Every control on 20 routes, desktop and mobile, was used on the original (the VitePress build, served locally) and
on the port (served locally from its Vercel output), and what a person could see change was compared: attributes,
text, layers, scroll, frames, the clipboard and where links lead (`/tmp/port-audit/chrome-witness/witness.mjs`).

The app links Markless main at `ba8e52901` with #140 (an in-place navigation keeps the nodes both pages share) and #149
(the idle tier fetches each page once a session), packed into `.markless-local/` (gitignored) with npm overrides, until
a release carries them. What changed in the app:

- `pages/index.tsrx` (the homepage, ported by hand; `scripts/import-docs.ts` does not write it) is wrapped in
  `<div id="app">` as VitePress mounts it. Without it the checker compared the old `#app` with `.marketing-layout`
  and reported eight computed-style differences on `/`.
- Search: the search box's module and its index load when a pointer or focus reaches the search button, or a ⌘ or
  Ctrl key goes down (`page-scripts/site.ts`), so the click that opens search fetches nothing. The old site fetches
  VPLocalSearchBox and its 577 kB index on that click.
- `/live`: in fullscreen the player shows the site header and the exit icon, as VideoIframe.vue renders them
  (`page-scripts/live.ts`); before, only the button's label changed.
- The mobile menu's logo link leaves the menu open when it points at the page already shown, as Header.vue's does (it
  has no close handler); every other link still closes it (`components/header.tsrx`, `page-scripts/docs-header.ts`).
- With #140 the Resources and version flyouts stay open under the pointer after a click inside them, as on the old
  site (the swap used to replace the header, which dropped `:hover`).

Client navigation, local, median of 5 (start `/guide/`): Features 38 ms against the old 42, CLI 4 against 14, Using
Plugins 3 against 14, Features again 3 against 15, Guide 5 against 9. On Markless 0.9.0 the port was slower on four of
the five.

Checker reds from the Ports check run (39994152841) that do not reproduce here, with the same build and the checker at
the same commit, on this Mac: the code-group radios (a click on a label switches the tab, before and after boot), Copy
code's "Copied" name and the "Get Started" link. The radio, label and copy markup and CSS are the old site's byte for
byte. Others were the checker's: `/vite.mp3`'s content type (the old side's static server has no MIME type for it),
the 767 px screenshot (only the Rive canvas differs, 3,060 pixels here), Iconify's fallback host (both sides use the
same icon loader), the Close banner motion (same transitions on both sides; the old banner is gone in the same frame),
the logo strip's mobile styles (taken while one side was still switching to the marquee; the port switches at 61 ms,
the old site at 81 to 88 ms), and the first Close banner click (24 ms on the port, 48 ms on the old site at 4x CPU).

### What is generic and what is this site's own

- `<div id="app">`: generated pages already get it from `scripts/import/layouts.ts`, the importer's VitePress layout
  shell. Only the homepage lacked it, because it is not generated: `index.md` is `<Home />` from
  `.vitepress/theme/landing/Layout.vue`, vite.dev's own Vue landing page (Rive canvases, the sponsor fetch, the logo
  marquee), which the importer, rendering Markdown pages and the components they use, does not port. So the fix is in
  the hand port, and the importer's layout is unchanged.
- The logo strip's mobile marquee needed no change: both pages switch to it at load (the port first).
- Search on intent, the drawer logo link and `/live`'s fullscreen header are VitePress default-theme behaviours
  (VPLocalSearchBox, oss/Header.vue, live/VideoIframe.vue) that this app re-implements in `page-scripts/`. Any VitePress
  site with the same theme needs them; they live here because markless-migrate has no VitePress client parts yet (its
  VitePress knowledge is detection in `src/usage/themes.ts` and the checker). Moving `page-scripts/site.ts`,
  `docs-header.ts` and `search.ts` into a shared VitePress part is the step that makes them generic.

Deployed to production as `vite-dev-markless-ap0dlcyfe` (https://vite-dev-markless.vercel.app), built from this
commit's tree with `.markless-local/` linked; the one stray preview deployment was removed.

## Markless with the navigation reland, and search on the first click (2026-10-23)

**Markless build.** The app now links Markless main with #185 (the in-place navigation reland), #186 (prefetch once) and
#188 (the idle byte budget), packed locally into `.markless-local/`. The earlier link was `ba8e52901`, which carried the
first #140, since reverted on main.

**Check on this build.** Every control was used side by side with the original, both served locally, on 20 views
(16 desktop, 4 mobile):

- Controls: 542 of 542 work as on the original.
- Client navigation from `/guide/`, median of 5, original vs port: 47 vs 40 ms, 14 vs 4, 15 vs 3, 15 vs 3, 9 vs 5.

**Search on the first click.** On a slow phone the port lost early clicks on the search button. Measured with the
showcase harness's profile (4x CPU, Lighthouse Slow 4G, a click every 100 ms from when the button shows, local
servers): the earlier port lost 35 clicks and the original loses 38. The port now loses 0: the box shows 25 ms after
the first click.

How: `page-scripts/search-shell.ts` holds the box's first state, the "Loading search index..." shell, as the
markup `search.ts` writes.

- The document's inline click script draws that shell in the click's own frame, then imports the search box.
- `search.ts` builds its box from the same markup and puts it in the shell's place in one task, so nothing flickers.
- A close or backdrop click on the shell before the code arrives closes it.

After an early click and after a normal one alike, the box opens, finds 16 results for "config", and page scrolling
comes back after Escape.

**Production URL.** The project also answers at https://mm-vite-dev-new.vercel.app, a project domain, so every
production deploy gets it. The old hostname still works.

**Search click INP.** Measured after load as the showcase does (4x CPU, Slow 4G): the click took 40 ms on the port
against 24 ms on the original. The early click script drew the box and locked scrolling inside the click's own task, so
the click's next paint carried the overlay and a relayout without the scrollbar. It now draws them right after that
paint, as VitePress opens its box on a later frame. The port measures 24 ms on `/`, as the original does, and on
`/guide/` both stay under the 16 ms reporting threshold. The box still opens on the first click: 0 clicks lost, against
the original's 37–38.

## Markless 0.25.0, on Cloudflare (2026-12-22)

The app is on Markless 0.25.0 from npm, from 0.9.0, with the toolchain its starter writes: TypeScript 7.1.1-rc, Vite+ 1.3.0, `@tsrx/content-mapper` and `@tsrx/oxc`. The doctor script is gone, as from the starter; `typecheck` covers the app's own code and its generated pages but two (finding 5).

**The original stays pinned** at vitejs/vite `df7503c` (2026-10-16). vite.dev has changed since: 41 commits touched `docs/` up to 2026-12-22, and its footer now names `e6dcf986` where the pinned build names `b6c20f6a`. The checks compare with the pinned build; the numbers below are taken beside the live site.

The port goes to Cloudflare Workers as files alone. `deploy/static-port.mjs` takes the `cloudflare-module` build, asks its Worker once, on the build machine, for the not-found page, writes that and the redirects as files, and removes the code. The docs' `/*.txt` rule becomes one redirect for each Markdown file, 52 redirects in all. There is no function for a request to run, so none can be billed: Cloudflare serves static files free and without a limit ([billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), read 2026-12-22). A push to `preview/vite-dev` builds and deploys it on GitHub (`.github/workflows/preview-static-ports.yml`).

### What changed in the port

| Before | Now |
| --- | --- |
| On a slow phone (4x slower processor, 1.6 Mbit/s) the homepage's menu button, tapped as soon as it is painted, opened the menu 2.1 s later: the header's code waits behind the fonts and pictures | the menu opens in the tap's own frame, through an inline script (`page-scripts/early-menu.ts`), and the header's code takes over when it arrives |
| A press on a link waited for its page to be fetched; vite.dev fetches the page of every link in view | `router({ prefetch: { viewport: 'all' } })` does the same |
| The aside's 18 sponsor pictures were made anew on each page | they are the same elements from page to page, as Vue keeps them (`page-scripts/docs.ts`) |
| The search field showed once the 139 kB index had been read | it shows at once and the index follows, as VitePress's does |
| Focus on the search button fetched the index | focus fetches the 20 kB search box only; a pointer on it, a touch or a held shortcut key fetches the index too |
| The phone menu's logo was a second copy of the file, fetched when the menu opened, and showed 190 ms after it on a slow network | it is the header's file (`page-scripts/docs-header.ts`); a `<template>` takes fixed addresses only, so the script sets it |
| Typing a version on /releases changed nothing: `SupportedVersions.vue` had never been ported | it answers as the original does, for 14 versions tried on both (`page-scripts/releases.ts`) |

### The check (2026-12-22 and 23)

`check.yml` compared the files of the Cloudflare build with the pinned original in Chromium, Firefox and WebKit: [the full run](https://github.com/compiled-run/markless-migrate/actions/runs/51203757428) on build `72c70e94`. The build now deployed, `144218d3`, differs in the phone menu's logo and in what focus on the search button fetches; [a shorter run](https://github.com/compiled-run/markless-migrate/actions/runs/51218542694) covers it on eight routes and found the same kinds of red, no new one.

- "All 116 routes and 70 redirects and old addresses of vite.dev moved."
- "44 of the 116 routes pass every check in Chromium: every Markdown and text file. None of the 72 HTML pages does."

Firefox and WebKit repeat the behaviour part only: 52 of 116 routes pass in Firefox and 52 in WebKit. The 44 pass everything in all three.

An HTML page fails when one row of the hundreds it is compared on is red. No row about text, headings or search-engine tags is red on any of them, and pixels differ on 3: `/`, `/acknowledgements` (one width of the check, 1024 px, 262,261 pixels; the same comparison repeated by hand gives 20) and `/blog/announcing-vite6`. What is red, and why:

| Red | Where | Why |
| --- | --- | --- |
| JavaScript downloaded is over the original's | 72 pages | The checker leaves out what the original fetches ahead with `<link rel="prefetch">`, and counts what the port fetches ahead. Counting both, the port downloads less (Numbers). What runs is 24 kB on a guide page |
| An animation of the original is missing | 69 pages | The original's stylesheet comes after its first paint, so its links fade from the browser's blue to their colour. The port's first paint has the colour |
| A second press, or Back, "before the page has arrived" | 60 pages | The port's page has arrived already: it was fetched when its link came into view. The checker then finds the second link gone, or the page shown sooner. Where it has not arrived, Back leaves the page (finding 6) |
| In WebKit, a request the original makes is not made | 48 pages | It is the original fetching a page ahead when its link scrolls into view; the port had it |
| The banner's picture: not loaded on a phone, `loading="lazy"` | 21 pages | On purpose: a phone never shows the picture, and this saves it 360 kB. Loading it early on a desktop slowed the first paint |
| `.html` addresses answer 307, not 308 | 18 addresses | Cloudflare's own redirect, to the same page. The live vite.dev answers them with 200; the 308 is the checker's local server |
| "Loading search index..." is shown for a moment | 8 pages | The search box opens before its 139 kB index is there, as in the original, which has it sooner on the checker's local network |
| Search "changes the banner", the keys of the "Resources" menu, "Copy code" with Space | `/`, and through its shared header 71 pages | Done by hand on both sides, each key and press ends the same |
| "Copy code" tapped on an iPhone | `/guide/`, one more | The checker's tap fell on a button under the sticky bar. All 8 buttons answer a tap in WebKit on both sides |
| Feature pictures of another size; 1,444 pixels | `/` | On purpose: they are served at the size they are shown |
| The last link of the page has another box, or none on a phone; a `section` with other margins | `/` | The box takes its size once its lazy picture loads. The margins belong to a hidden element the checker paired with its neighbour |
| The YouTube player's look, 1.6 % of its pixels; its picture loads with the page | `/blog/announcing-vite6` | The port shows a picture until the player is asked for. The picture could load later; not changed |
| The clock's digits | `/live` | It counts seconds, so two visits differ |
| Pictures of two people do not load | `/`, `/team` | They do not load on the original either |
| `markless-route-announcer` and `data-markless-paths` are in the page after a navigation | 9 pages | Markless's own: the element tells a screen reader which page came |

Slower than the original, and left so:

- The homepage's "Resources" button, pressed before the header's code is there, reports itself open after 2.82 s on slow 4G, where the original's does after 2.24 s (3G: 4.86 s and 3.63 s; 256 kbit/s: 15.05 s and 10.84 s). The menu itself opens under the pointer from the stylesheet, on both, with no code; Enter on the keyboard has to wait.
- On a 256 kbit/s network `/blog/announcing-vite6` is first painted after 8.17 s in WebKit, where the original is after 6.79 s: the port's stylesheet, 48.5 kB, comes before the first paint.
- On a processor 4x slower, the homepage's "Plugins" link shows its page after 445 ms, where the original does after 360 ms.
- `/`, reached from another page on a phone, shows its footer in another place for 5 frames; `/guide/assets`, reached from `/config/shared-options.html`, does so for 1.
- After a link to a section (`/guide/assets#the-public-directory`), the language menu's links end in that section. vite.dev does the same (2026-12-23); the check compares them with a fresh load of the page without the section.

**The feel stage** ran on the deployed build in Chromium ([run](https://github.com/compiled-run/markless-migrate/actions/runs/51218546916), 8 routes): 40 findings. 14 are pages that arrive before Back is pressed. In 4 a second tap on "Menu" lands on a link of the sidebar, as it does on the original. In 3 the first tap waits for two of Markless's files (finding 8). In 8 Back builds the page again or fetches it, where the original keeps it. 11 are smaller: fonts asked for after the press, a permalink's zero-width space drawn first, and a page that lands up to one round trip later.

### Numbers (2026-12-23, build `144218d3`)

Taken from the Cloudflare address beside https://vite.dev itself, by the same script on the same GitHub runner, in turns: `node deploy/live-numbers.mjs https://vite.dev https://mm-vite-dev-new.long-wildflower-ecf7.workers.dev <route> <out.json> --runs 9` ([run](https://github.com/compiled-run/markless-migrate/actions/runs/51213143749), 01:08 to 01:14 UTC). Medians of 9 visits, of 3 for JavaScript. The paints and the menu are a phone's, with a 4x slower processor and 1.6 Mbit/s; the JavaScript is a desktop visit's, until 3 s after load, from the site's own address.

| Page | | vite.dev | The port |
| --- | --- | --- | --- |
| `/` | JavaScript run at load | 231.6 kB | 85.9 kB |
| | JavaScript downloaded | 172.7 kB | 157.7 kB |
| | first text or picture, slow phone | 1,576 ms | 924 ms |
| | largest text or picture | 2,028 ms | 2,028 ms |
| | page loaded | 7,578 ms | 4,292 ms |
| | menu tapped as soon as it shows | 63 ms | 49 ms |
| | menu tapped on a settled page | 71 ms | 64 ms |
| `/guide/` | JavaScript run at load | 159.4 kB | 24.4 kB |
| | JavaScript downloaded | 327.1 kB | 170.6 kB |
| | first text or picture | 1,248 ms | 892 ms |
| | largest text or picture | 1,248 ms | 904 ms |
| | page loaded | 3,411 ms | 2,912 ms |
| | menu tapped as soon as it shows | 53 ms | 40 ms |
| | menu tapped on a settled page | 58 ms | 46 ms |
| `/guide/features` | JavaScript run at load | 247.3 kB | 24.4 kB |
| | JavaScript downloaded | 288.7 kB | 165.2 kB |
| | first text or picture | 1,308 ms | 940 ms |
| | largest text or picture | 1,308 ms | 940 ms |
| | page loaded | 3,280 ms | 2,883 ms |
| | menu tapped as soon as it shows | 61 ms | 51 ms |
| | menu tapped on a settled page | 69 ms | 56 ms |

The homepage's largest picture comes no sooner than on vite.dev. The guide pages also fetch 10.9 kB from other sites, on both sides.

To quote:

- "On a guide page the Markless port of vite.dev runs 24 kB of JavaScript at load, where vite.dev runs 159 kB."
- "The guide's first page downloads 171 kB of JavaScript, where vite.dev downloads 327 kB."
- "On a slow phone the port's homepage shows its first content in 0.92 s, where vite.dev takes 1.58 s."
- "The first press on the homepage's menu button is answered in 49 ms on a slow phone, where vite.dev takes 63 ms."

### Markless 0.25.0 findings

1. **A new app does not install with npm.** `npm create markless@0.25.0` ends in `ERESOLVE`: the starter asks for `typescript` 7.1.1-rc, and Vite+ 1.3.0 takes `^7.0.0`, which leaves a release candidate out. This port was installed with `npm install --legacy-peer-deps`; `npm ci` from its lockfile runs without a flag (seen on GitHub's runner).
2. **A script's text is served with its braces and quotes when it holds an HTML entity.**

   ```tsx
   <script>{"document.body.dataset.a = '&amp;'"}</script>
   ```

   is served as `<script>{"document.body.dataset.a = '&'"}</script>`: a syntax error, or code that quietly does nothing. The same text in a constant (`<script>{CODE}</script>`), or with `&` written `\u0026`, is served as code.
3. **`&` in a `<style>` is escaped as in text.** `<style>{"p::after { content: '&amp;' }"}</style>` is served with `&amp;amp;`.
4. **A page made at build time knows the build machine's address as its own.** With `'/': { prerender: true }`, a page's `url` prop is `http://127.0.0.1:<a random port>/`, written into the page and read by its handlers in the browser: `onClick={() => { shown = url?.origin ?? ''; }}` shows that address to a visitor. It also makes two builds of the same source differ. Neither port reads the origin.
5. **Valid HTML the types refuse:** `width="100%"` on an `<img>`, `hidden=""`, `xmlns` on an element inside `<foreignObject>`, `name` on SVG shapes, `value` on `<meta>`, every MathML element (`<math>`, `<mi>`), and an event of the app's own (`onLogoFit` for a dispatched `logofit`).
6. **Back pressed while the next page is on its way leaves the site.** The address changes when the page is shown, not when the link is pressed, so Back goes to the entry before this page. With

   ```tsx
   <Link href="/next">Next page</Link>
   ```

   and `/_markless/fragment/next` held for 1.5 s, a click and then `history.back()` 100 ms later ends at the page before the site; an app router that changes the address at once (VitePress's, Docusaurus's) stays on the first page. A plain link behaves as Markless does here.
7. **An element a page's own script adds is taken over by the next page.** The router fits the new page into the old one's elements by their place, so after

   ```ts
   const mine = Object.assign(document.createElement('p'), { className: 'mine', textContent: 'kept' });
   document.querySelector('.card').after(mine);
   ```

   and a press on a link, `mine` is `<p class="note">Note</p>`, the new page's own paragraph. `marklessrouterrendered` comes after it, and no event comes before, so a script cannot take its element out in time.
8. **The first tap on a link fetches two of Markless's own files, though the page behind it is already here.** On `/`, `/team` and the blog, the page's fragment has been fetched ahead, but `build/chunk-DU_f3l2E.js` and `build/chunk-iaqrZWcH.js` (4 and 6 kB) are asked for when the finger comes down, and the page waits for them: one round trip, 210 to 270 ms where 300 ms are added to each request. Later taps do not wait. Two small apps, with a stateful button on the page and with one in a part both pages share, do not show it, so there is no small example.

9. **A link to the page it is on does nothing.** On a tall page at `/same`,

   ```tsx
   <a href="/same">This page</a>
   ```

   pressed at the page's foot leaves it scrolled there, and at `/same#top` the address keeps its `#top`; a browser alone, and an app router, goes to the top. The port's own click handler already did it.

`vp lint` says `EARLY_SEARCH_SCRIPT` in `document.tsrx` is imported and never used. It is used, inside a `<script>`; the linter does not see it there.

### To take down on Vercel once the docs point here

Nothing was taken down or changed. Neither port asks a Vercel address for anything. Each of these answered 200 on 2026-12-22:

- https://vite-dev-markless.vercel.app and its second name https://mm-vite-dev-new.vercel.app: the October port.
- https://vite-dev-old.vercel.app: the copy of the original.
- https://markless-migrate-demo.vercel.app: the front door. The docs page reads this port's report from `deploy/vite-dev/front`, and sends readers to it here, so this one goes last.

# Migration log: Excalidraw (React) to Markless, first pass

Excalidraw is a whiteboard app: one page whose content is a drawing canvas run by a large React editor package
(`@excalidraw/excalidraw`). This log records the first run of `markless-migrate` on it, from an empty folder to a
check report: `plan`, `usage`, `convert`, the build, the build guard and `check`. Nothing in the port was written by
hand. The point of this pass is an honest record of what the tool does today on a single-page canvas editor, and
what it cannot do yet.

Short version: convert wrote the editor's first screen (toolbar, menus, welcome text) as static Markless markup, and
it builds and serves with no React. None of the editor works. The canvas is an empty element, 184 of the 213
handlers check found on the original page have no answer on the port, and check reports 678 differences on `/`.

## What was migrated

| Part | Upstream | Commit | Licence |
| --- | --- | --- | --- |
| Old app | [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) `excalidraw-app/` (React 19.0.0, Vite 5.4.21, pnpm 11.28.12) | `30a4c631a5e4ffc1c1f9dab6a54b6dca495bc676` | MIT (`excalidraw-markless/LICENSE-excalidraw`) |

`deploy/excalidraw/fetch-old.sh` clones the whole repository at that commit into `../mm-upstreams/excalidraw` and
builds the app with `pnpm install --frozen-lockfile && pnpm build:app:docker`. That build script turns off Sentry
error reporting and usage tracking, so the build needs no keys or network services. The output is
`excalidraw-app/build`. Upstream source is not changed.

`deploy/excalidraw/serve-old.ts` serves that build the way a single-page host does: files as they are, every other
path gets `index.html` with status 200. It adds the file types Excalidraw needs (`.woff2`, `.webmanifest`, `.mjs`,
`.wasm`, `.txt`). Served on port 4530, `/` answered `200 text/html` with `<title>Excalidraw Whiteboard</title>` and
`/Cascadia.woff2` answered `200 font/woff2`.

The new app was made with `npm create markless@0.15.0 -- excalidraw-markless --yes --starter minimal --agents
claude-code --no-git --no-workspace`. Its `package.json` asks for `@markless/core`, `@markless/router`,
`@markless/analyzer` and `@markless/typescript-plugin` at `^0.15.0`, and 0.15.0 is what got installed. The migrator
itself was at `origin/main` `7302dca3` (its own development dependencies are still `@markless/*` 0.14.0).

The original's online services were left in its build but blocked in check: `json.excalidraw.com`,
`oss-collab.excalidraw.com`, `oss-ai.excalidraw.com`, `libraries.excalidraw.com`, `plus.excalidraw.com`,
`app.excalidraw.com`, the three `excalidraw-room-persistence` Firebase hosts, its Cloud Functions host and
`firebasestorage.googleapis.com`. Live collaboration, share links, the AI features and the public library therefore
do nothing on either side in this pass.

## Running it locally

Every heavy command ran through `~/.claude/bin/heavy` (the machine's job queue); it is left out below.

```bash
deploy/excalidraw/fetch-old.sh                               # old app, built
node deploy/excalidraw/serve-old.ts 4530                     # old on :4530
cd examples/excalidraw-markless
S=../../../mm-upstreams/excalidraw/excalidraw-app
node ../../src/cli.ts plan --old http://127.0.0.1:4530 --source $S --limit 5000
node ../../src/cli.ts usage --old http://127.0.0.1:4530 --source $S
node ../../src/cli.ts convert --old http://127.0.0.1:4530 --source $S --ledger report --no-reveal
npm install && npx vp build
node ../../src/cli.ts guard build --dir .output
PORT=4531 HOST=127.0.0.1 node .output/server/index.mjs       # new on :4531
node ../../src/cli.ts check --old http://127.0.0.1:4530 --new http://127.0.0.1:4531 --route / \
  --source $S --new-source . \
  --block json.excalidraw.com --block oss-collab.excalidraw.com --block oss-ai.excalidraw.com \
  --block libraries.excalidraw.com --block plus.excalidraw.com --block app.excalidraw.com \
  --block excalidraw-room-persistence.firebaseio.com --block excalidraw-room-persistence.firebaseapp.com \
  --block excalidraw-room-persistence.appspot.com \
  --block us-central1-excalidraw-room-persistence.cloudfunctions.net --block firebasestorage.googleapis.com
```

## What each step did

### Every command and its result

| Step | Command | Result |
| --- | --- | --- |
| Original | `fetch-old.sh` | built, exit 0 (`build/assets/index-*.js` is 1,966 kB, 634 kB gzipped) |
| Plan, repository root as source | `plan --source ../../../mm-upstreams/excalidraw` | exit 0; wrong route map (below) |
| Usage, repository root | `usage --source ...excalidraw` | exit 0; 4 behaviours on 3 pages |
| Plan, app folder as source | `plan --source ...excalidraw/excalidraw-app` | exit 0; this is the run the port uses |
| Usage, app folder | `usage --source ...excalidraw-app` | exit 0; 106 behaviours on 1 page |
| Convert | `convert ... --ledger report` | **exit 1**: `/` not written (capture failed) |
| Convert, retry | `convert ... --ledger report --no-reveal` | exit 0; `/` written |
| Install | `npm install` | exit 0 |
| Build | `npx vp build` | exit 0 |
| Build guard | `guard build --dir .output` | exit 0 |
| Check | `check ... --route /` | exit 1 (the route is red); report written, see "What check found" |

The repository-root runs happened with the same migrator commit before this app was scaffolded again on Markless
0.15.0. Plan and usage read the old app and do not depend on the new app's Markless version.

### Plan

With the repository root as `--source`, plan found a Vite project but did not map it to the page that is served:

```
6 routes on the old site to port, from crawl 2, sitemap 1, source 5, endpoint 3, robots 1
Source: vite at .../mm-upstreams/excalidraw
  Routes: 2 in source; 2 only in source, 3 only in the crawl
    /  (only in the crawl: no source route serves it)
    /examples/with-script-in-browser/  (only in source: not reached by the crawl)  examples/with-script-in-browser/index.html:1
    /excalidraw-app/  (only in source: not reached by the crawl)  excalidraw-app/index.html:1
```

It also read the repository's examples and documentation site as part of the app: 330 components, 51 libraries,
including `@docusaurus/*` and a Next.js layout from `examples/with-nextjs`. In that run `@excalidraw/excalidraw` was
not decided at all:

```
"class": "unknown",
"reason": "not in the catalog and not installed, so what it binds to could not be read"
```

With `excalidraw-app/` as `--source`, plan mapped `/` to `index.html:1`:

```
4 routes on the old site to port, from crawl 2, sitemap 1, source 3, endpoint 3, robots 1
1 routes inventoried in the browser (SEO, assets, locales) on http://127.0.0.1:4530
  200 /  "Excalidraw Whiteboard"
Source: vite at .../mm-upstreams/excalidraw/excalidraw-app
  Routes: 1 in source; 0 only in source, 2 only in the crawl
    /  index.html:1
    /manifest.webmanifest  (only in the crawl: no source route serves it)
    /robots.txt  (only in the crawl: no source route serves it)
Caching for 4 routes answered 200 on http://127.0.0.1:4530: prerender 4 (100%), CDN with revalidation 0 (0%), never cached 0 (0%)
```

It found 23 components, no sign-in guards, 2 writes (the AI backend and the share-link upload) and 4 data clients,
and 17 libraries. Its decision for the editor package, verbatim:

```
  Port the used surface (markless-migrate parity <library>): 2
    @excalidraw/excalidraw workspace:*  152 exports, 86 members read, 383 sites
```

In `.migrate/libraries.json` that entry reads `"class": "parity", "framework": "react", "reason": "depends on react:
port the used surface"`. The other decisions:

| Library | Decision |
| --- | --- |
| `firebase` 11.3.1 | draws its own UI: "ports the parts of firebase this app uses, because the app uses 3 of its names (limit 120), drawn as page elements check compares" |
| `jotai` 2.11.0 | port the used surface |
| `@excalidraw/element`, `@excalidraw/common`, `@excalidraw/math`, `idb-keyval`, `@sentry/browser`, `socket.io-client`, `lodash.throttle`, `clsx`, `callsites`, `i18next-browser-languagedetector`, `nanoid`, `uqr` | use as-is (framework-agnostic) |
| `react`, `react-dom` | replaced by Markless itself (`@markless/core`) |

Usage, from the app folder:

```
Browser behaviour the old site uses: 106 behaviours on 1 pages ...
  used 106 / implemented in Markless 0 (0%) / checked 105 (99%); 109 check obligations, 105 of them performed by this checker
  Runtimes the old pages load, none of which the port may ship (what the pages use of them is listed below): React + Vue
  @excalidraw/excalidraw       used 100  implemented   0  checked 100
  script                       used   4  implemented   0  checked   3
  jotai                        used   2  implemented   0  checked   2
```

The page loads no Vue. "React + Vue" is a misreading (tool gap 6 below).

### Convert

The first convert exited 1 without writing `/`:

```
captured 1/2 /_markless-migrate/not-found
captured 2/2 /
revealed 1/1 / (3 controls)
  capture of / failed: capture incomplete: button||#2: using it twice did not restore it, button||R#0: using it twice did not restore it, button||D#0: using it twice did not restore it, button||O#0: using it twice did not restore it, button||A#0: using it twice did not restore it, button||L#0: using it twice did not restore it, button||P#0: using it twice did not restore it, button||T#0: using it twice did not restore it, button||N#0: using it twice did not restore it, button||E#0: using it twice did not restore it, so the page's state for them is missing
...
Converted 1 routes into 1 pages, 0 shared components; 11 assets copied byte for byte.
  not converted /: its capture failed: ...
```

The buttons named are the toolbar's drawing tools (Rectangle is R, Diamond D, Ellipse O, Arrow A, Line L, Draw P, Text T,
Sticky note N, Eraser E). Choosing a tool twice leaves it chosen; it does not switch it off. Convert expects a
second click to undo the first, so it gives up on the whole page.

Convert's own `--no-reveal` flag skips capturing what controls reveal. One retry with it wrote the page:

```
captured 1/2 /_markless-migrate/not-found
captured 2/2 /
app components on React state: 0 converted from the source, 5 not (effects, refs, library hooks, props in their markup); 0 found on these pages
copied 11 assets byte for byte
stylesheets: each page links only the rules its markup can match, 1 cut sheets (101 of 423 kB across the pages)
assets: 1 the old pages loaded and the written app does not name left out (212 kB)
endpoints: 0 handlers ported, 0 run at convert time; 1 outputs served as files
Converted 2 routes into 2 pages, 1 shared components; 11 assets copied byte for byte.
Left out of the pages (the old framework's own):
  2 x script: the old framework build
Handler ledger: 35 handler sites in the old source; 0 answered on the port, 0 not answered (0 port elements), 35 not found in the port, 0 not decidable outside a browser, 0 unanswered where the element was found by its slot and text alone (0.0 s).
```

What it wrote:

- `pages/index.tsrx` (`/`) and `pages/404.tsrx`, each a few lines that render one shared component.
- `components/converted/div.tsrx` (54 kB): the editor's first screen as static markup. That is 25 buttons, 32 SVG icons,
  the menus' trigger buttons, the welcome text and two empty `<canvas>` elements. No library part is bound to it.
  `.migrate/convert/report.json` lists `"unported": []`, so convert does not mark the editor as a missing port.
- `components/converted/body-after.tsrx`, `body-extras.tsrx`, `document.tsrx`, `head.ts`, `heads.ts`, `lib/parts/*`.
- `server/routing.ts` with no redirects and `robots.txt` served from `server/built/0`, plus three Next.js shims in
  `server/handlers/__next-*.ts`. The old app is not a Next.js app (tool gap 7).
- 11 public files copied byte for byte (four files named as Assistant fonts that are not fonts, see tool gap 9; icons, `manifest.webmanifest`, `sitemap.xml`, the old
  build's used CSS) and the cut stylesheets under `public/_converted/styles/`. One of the copied files is
  `public/assets/bundler-helpers-CEDABylm.js`, 1.3 kB of the old build's Vite loader code. The port's HTML
  preloads it (`<link rel="modulepreload" href="/assets/bundler-helpers-CEDABylm.js">`) (tool gap 7).

The handler ledger could not match any of the 35 handler sites in the old source to an element of the port. Its
first entry is the editor itself (`App.tsx:963`, `<Excalidraw onChange onExport onPointerUpdate onThemeChange
onLinkOpen>`), with "neither it nor an element inside or beside it has text or an identifying attribute".

### Build and build guard

`npx vp build` exited 0. The server bundle's largest file is `_libs/@markless/router+[...].mjs` at 436 kB (116 kB
gzipped). The guard:

```
Build guard: 52 script and HTML files in .../excalidraw-markless/.output; no page loads or runs another framework's runtime.
  Loaded from another origin when a page runs (not in the build, listed): https://scripts.simpleanalyticscdn.com/latest.js
```

Served on port 4531, `/` answered 200 (74 kB of HTML, title "Excalidraw Whiteboard"). An unknown path answered 404.

## What check found

Check ran on `/` only, with the backend hosts blocked, and exited 1. It took 31 minutes for the route and another
115 minutes for the slow-network timing. The report is `.migrate/report.json` (not committed: the folder is ignored).

```
FAIL  /      [rendered, visual, assets, css, a11y, i18n, behaviour, load, motion]  JS on the wire 1939.9 kB -> 79.6 kB, run at load 559.8 kB -> 49.2 kB (uncompressed)
      interactions exercised: 205 of 213
      widget probes: 8 controls driven (36 alike stood for by one of their kind), 1 not driven, 76 s
      motion: 123 interactions recorded, 80 moved, 8 differently on new; 362 not recorded
      page load, PageSpeed-equivalent (lab; Lighthouse mobile, median of 5, ...): score 55 -> 99, FCP 13.45 s -> 1.56 s, LCP 13.65 s -> 1.56 s, SI 13.65 s -> 1.60 s, TBT 101 ms -> 0 ms, CLS 0.000 -> 0.000
      PageSpeed Insights: PageSpeed Insights cannot reach http://127.0.0.1:4530: it measures deployed URLs only
      slow network: 9 of 9 browser and network cells measured, 114.6 min
      Navigation timing: not measured: no shared navigation with two links to follow on this page at this width
...
0 of 1 routes green, 1 red.
Partial run: 1 of 4 routes checked. A run limited by --route or --changed is never overall green; run check without --route to check every route.
```

Each dimension and its number of differences:

| Dimension | Result | Differences | Top differences |
| --- | --- | --- | --- |
| http, auth, seo, network, data | pass | 0 | |
| weight | pass | 0 | old downloads 1,986 kB and runs 573 kB of script; new downloads 82 kB and runs 50 kB |
| responsiveness | pass | 0 | the few controls timed answer in 32 ms on the port (106 ms old, 4x slower CPU), because the port does nothing |
| behaviour | fail | 501 | 107 rows of "click button X ... nothing changed on the port"; 85 of "click button, then choose ..." such as picking a language; 154 of "answers a mouse click but not a tap" on iPhone and Android |
| css | fail | 70 | box sizes and positions of the toolbar and footer, 35 of them at phone widths |
| rendered | fail | 45 | on a phone, the 10 phone-toolbar buttons are missing and 20 shortcut labels (`Cmd+O`, `?`) are visible |
| motion | fail | 22 | the Help dialog's fade and slide do not happen ("new jumps") |
| a11y | fail | 21 | Tab order starts at the welcome text instead of the "Open" menu button; menu keyboard handling does nothing |
| load | fail | 9 | in all 9 slow-network cells, the old page answers its first click (12.4 s on slow 4G in Chromium, 75.2 s on 2G) and the port never does within 240 s |
| visual | fail | 7 | at load, 0.59% of pixels differ at desktop width and 4.84% on a phone; whole-screen differences at the 379/380 and 450/451 px breakpoints |
| assets | fail | 2 | welcome text in Times instead of the Excalifont web font |
| i18n | fail | 1 | `<html dir="ltr">` missing on the port |
| navigation | skipped | | "no shared navigation with two links to follow on this page" |

Total: 678 differences. The lab page-load score improves from 55 to 99, but only because the port ships none of the
editor's code. No row compares a drawing. Check's journeys click, tap and type on controls, and the one pointer
journey ("move the pointer across surface") finds that the port does not react. Nothing checks that a stroke on
the canvas draws a shape.

## How much of the editor exists in the port

The first screen exists as a picture of itself, and nothing behind it. A visitor sees the toolbar, the menu
button, the Library and Share buttons, the zoom and undo controls and the welcome text, laid out as in the original
(at load, 0.59% of pixels differ at desktop width and 4.84% on a phone). They cannot draw. The canvas is an empty element with nothing
drawing on it. No tool can be picked, no menu or dialog opens, the theme does not change, nothing is saved to local
storage, and buttons do not respond to taps on phones. Of the 213 handlers check found on the original page, it
counts 29 as present on the port. Most of those are plain links that need no script, such as "Sign up" and the
Excalidraw+ trial link; the rest are items it matched by name inside menus and dialogs. The other 184 are missing.
Hover and focus styling (24 rules) carried across with the CSS. The
port downloads 82 kB against the original's 1,986 kB, because none of the editor's code is in it.

That is the expected first-pass result for this app. The editor is one React component that draws to a canvas, and
the migrator has no way yet to take it across without React.

## What the tool cannot do yet for this app, most important first

Each gap is marked with whether the Markless 0.15.0 run reproduced it. The repository-root gaps were not run again
on 0.15.0 because this pass used `excalidraw-app/` as the source; the migrator commit was the same.

1. **No port for a React editor component that draws to a canvas** (`src/library/`: `catalog.ts`, `decide.ts`,
   `package.ts`, and the `parity` command). Plan's decision for `@excalidraw/excalidraw` is "port the used surface"
   (152 exports, 383 sites), and no port exists. `docs/convert.md` says a library that draws its own UI may be used
   directly, but this one is both the drawing library and its React wrapper. Convert then marks nothing as unported
   (`"unported": []`), and usage reports `used 100 implemented 0`. Evidence: 501 of the 678 check differences are
   behaviour; the canvas is empty. On 0.14.0 with the repository root as source, the package was left
   undecided: "not in the catalog and not installed". On 0.15.0 with `excalidraw-app/` it gets a decision but no
   port. **Changed, not fixed.**
2. **A whole page is lost when a control does not switch off on a second click** (`src/convert/toggles.ts`, the
   `UNRESTORED` capture rule, and `src/convert/reveal.ts`). The drawing-tool buttons stay chosen when clicked twice,
   so convert drops `/`, the only page, and exits 1. Only `--no-reveal` got a page out, and that also skips capturing
   every menu and dialog the page can open. Evidence: the convert output quoted above. **Reproduced on 0.15.0.**
3. **A layout the script picks by screen width is captured at one width only** (`src/convert/` capture and stylesheet
   cutting). Excalidraw switches to a phone toolbar under a width threshold from script, not CSS. The port always
   serves the desktop markup. On a phone, check finds 10 toolbar buttons missing (Undo, Redo, Hand, Selection, Draw,
   Eraser, Rectangle, Arrow, Text, More tools) and 20 shortcut labels shown that the original hides (`Cmd+O`, `?`). It
   also finds 70 CSS differences, 35 of them at phone widths. The welcome text renders in Times where the original
   uses its Excalifont web font, which the editor loads from script at run time. Evidence: check's `rendered`, `css`
   and `assets` rows. **First seen on 0.15.0; the 0.14.0 run never reached check.**
4. **The handler ledger cannot place any handler of a component-based page** (`src/ledger/`). It found 35 handler
   sites and matched 0 of them, all "not found in the port", because the editor's elements have no text or
   identifying attribute in the source. **First seen on 0.15.0; on 0.14.0 convert failed before the ledger ran.**
5. **A host-scoped redirect becomes a redirect for every page** (`src/convert/`, where the old config's redirects are
   read). With the repository root as source, the root `vercel.json` rule `/:path*` to the VS Code Marketplace, which
   applies only when the host is `vscode.excalidraw.com`, lost its host condition. Every path of the 0.14.0 port
   answered `307` to `https://marketplace.visualstudio.com/items?itemName=pomdtr.excalidraw-editor`. **Not
   reproduced on 0.15.0, because the app folder has no `vercel.json`. The converter code is unchanged, so the gap
   stands.**
6. **A monorepo root is read as one app** (`src/plan/` source routes and the library scan). With the repository
   root, plan mapped the app to `/excalidraw-app/` instead of `/`. It also pulled in `examples/` and `dev-docs/`
   (Docusaurus, a Next.js layout, 330 components). **Not run again on 0.15.0; worked around by pointing `--source`
   at `excalidraw-app/`.**
7. **Runtime misdetection and unneeded server code** (`src/client/` runtime detection; `src/convert/` server
   routing). Usage reports "React + Vue" for a page that loads no Vue. **Reproduced on 0.15.0.** Convert writes three
   Next.js shims into `server/handlers/` for an app that is not Next.js, and `server/routing.ts` imports two of them.
   It also copies the old build's 1.3 kB Vite loader chunk into `public/assets/`, and the port preloads it. The
   build guard does not count that chunk as a framework runtime. **Both also happened on the 0.14.0 run, and both
   reproduced on 0.15.0.**
8. **Taps on phones are not answered** (follows from gap 1, `src/check/` touch replays). 154 rows read "answers a
   mouse click but not a tap", on both the iPhone (WebKit) and Android (Chromium) replays. These go away only when
   the controls have real handlers.

9. **A page served in place of a missing file is copied as that file** (`src/convert/` asset copy). The old page asks
   for `./Assistant-Bold.woff2`, `-Medium`, `-Regular` and `-SemiBold` under `/assets/`, which the upstream build
   does not contain (only `Assistant-Regular.woff2` exists, at the root). The local server answers unknown paths
   with `index.html`, and convert saved those four HTML answers as `public/assets/Assistant-*.woff2` and reported
   `"missing": []`. `file` reports each as "HTML document text". Found by the audit after the pass, not by check.

## 2026-12-02: the first drawing (a rectangle)

**What works now.** On `/`, pressing R (or 2), or clicking the toolbar's Rectangle button, chooses the rectangle tool:
the button shows as pressed (`aria-pressed="true"`, `ToolIcon--checked`) and the canvas cursor becomes a crosshair, as in
the original. Dragging on the canvas draws a hand-drawn rectangle with the original's defaults (black stroke, width 2,
roughness 1, rounded corners). On release the rectangle is kept and selected in the app state, and the tool goes back to
Selection (the Selection button is pressed again). A click without a drag leaves nothing, as in the original. A second
rectangle draws next to the first. Both canvases are sized for the device pixel ratio (at 2x: 2560x1600 backing store,
1280x800 CSS pixels).

**How the engine is brought in.** Excalidraw's own React-free code, unchanged. `deploy/excalidraw/vendor-engine.ts`
asks esbuild (the upstream checkout's own copy) for the module graph of four entry points with the upstream app's
`excalidraw-source` condition: `packages/element/src/index.ts`, `packages/excalidraw/appState.ts`,
`packages/excalidraw/renderer/staticScene.ts` and `packages/excalidraw/scene/Renderer.ts`. It fails if that graph
reaches React, react-dom, jotai or any `.tsx` file; it reached none. It then copies the 103 files of that graph with
`git show 30a4c631:<path>` (so the bytes are the commit's) into `excalidraw-markless/vendor/excalidraw/`, with the
upstream LICENSE and `SOURCE.json` (commit, entry points, file list, package versions). Each workspace package
(`@excalidraw/common`, `element`, `math`, `fractional-indexing`, `laser-pointer`) gets a small `package.json` whose
exports are the upstream `excalidraw-source` paths, and the port depends on it as `file:`. The third-party packages are
the versions upstream pins (`roughjs` 4.6.4, `nanoid` 3.3.8, `tinycolor2` 1.6.0, `perfect-freehand` 1.2.0, and four
more). Copying beats npm: `@excalidraw/element` 0.18.0 on npm is older code than this commit, and `renderStaticScene`,
`getDefaultAppState` and `Renderer` live in the React package `@excalidraw/excalidraw`, whose entry is React. Copying
those four files keeps React out without editing them.

**The controller.** `parts/excalidraw/editor.ts` in the migrator: a framework-free part doing what App.tsx does for
this slice (`createGenericElementOnPointerDown`, `maybeDragNewGenericElement`, the generic-element branch of
`onPointerUpFromPointerDownHandler`, `setCursorForShape`, `findShapeByKey`, `updateDOMRect`) by calling the engine's
`newElement`, `Scene.insertElement`, `dragNewElement`, `getNormalizedDimensions`, `isInvisiblySmallElement`,
`Renderer.getRenderableElements` and `renderStaticScene`. Like App.tsx, it adds window `pointermove`/`pointerup`
listeners on pointer down and removes them on release, so the Part interface did not need new event kinds. It reaches the
page the way site parts do: `lib/site/parts.ts` lists it, `lib/site/mounts.json` names `canvas[class]`, and convert
(run again, unchanged, with `--no-reveal`) wrote the registry's `SITE_PARTS`, the root's delegated handlers and
`onVisible={() => mount("canvas[class]")}` on both canvases. When a canvas is shown, the part calls
`import('./excalidraw-engine.ts')`: the engine is three chunks of its own (238 kB, 85 kB gzipped) that the page does not
preload and the 404 page never fetches. The page now also preloads Markless's 164 kB runtime chunk, which the static
first pass did not need, because its root now has handlers.

**Proof.** Build exit 0; the build guard still finds no framework runtime. A Playwright script pressed R and dragged
from (400,300) to (620,460) at 1280x800 on both sides, then read the static canvas's pixels. Excalidraw seeds each
element's wobble from roughjs's `Random(Date.now())`, not `Math.random`, and the original's first element takes the
stream's second number (something at startup draws one first), the port's its first. With `Date.now` pinned on
both sides so the two streams line up (original 1700000000000, port 1699087718400, one LCG step apart), the first
rectangle's static canvas differs in **0 of 1,024,000 pixels** (same seed 2130208768, x 400, y 300, 220 x 160). With
the same clock on both sides it differs in 219 pixels (0.02%), only along the stroke. The second rectangle (720,220 to
900,330) has the right place and size, but its wobble differs (263 pixels, 0.03%): the original's second seed is the
stream's 19th number, because it draws more random numbers (scene and version nonces) between the two rectangles
than the port does. Each side drew identically on
two runs.

**What differs still.** After drawing, the original hides the welcome screen, shows selection handles on the
interactive canvas, opens the properties panel, enables Undo and changes the hint line; the port does none of those
(slices 4 to 6). While dragging, the port draws the new element on the static canvas; the original uses a separate
new-element canvas, so the result is the same but costs more per frame on a full scene. Nothing is saved: after a
reload the port's canvas is empty and the original's keeps both rectangles (slice 5). No grid, snapping, frames or
other tools yet.

## 2026-12-02: every drawing tool, selection, and the same random numbers as the original

**What works now.** All the toolbar's drawing tools draw as in the original: rectangle, diamond and ellipse; arrow and
line, by a drag or point by point (a click per point, Escape to finish; Enter, a click on the last point and closing a
line's loop also finish, untested); the pen; text (a click opens a text box in Excalifont, Escape or clicking away commits it, an
empty one is dropped); the eraser (the trail fades what it crosses, release erases it); the hand (drag to pan). Each
tool is chosen by its letter or number (Tools.tsx's keys, `h` and `e` switch back on a second press) or its toolbar
button, and the pressed button and canvas cursor follow. The lock button (or Q) keeps a tool chosen after drawing.
Selection: a click selects (the engine's hit testing), Shift adds or removes (untested), a drag moves, the handles resize, a drag on
empty canvas box-selects, Delete or Backspace deletes, Escape clears the selection. The interactive canvas draws the
selection outline and handles, the element being drawn is layered between the two as in the original, and the
welcome screen leaves when a tool is chosen or the first element exists. Undo and redo (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z,
Ctrl+Y and the Undo and Redo buttons, enabled as their history holds entries) work through the engine's own Store and
History. The welcome text now renders in Excalifont, which the editor loads as the original does.

**How.** `deploy/excalidraw/vendor-engine.ts` now copies 190 files: the four entry points of the first slice plus
`renderer/interactiveScene.ts`, `renderer/renderNewElementScene.ts`, `eraser/index.ts`, `fonts/Excalifont/index.ts`
(and its seven woff2 files) and `packages/history`. Two upstream modules are where that graph meets React or jotai:
`reactUtils.ts` (React's `unstable_batchedUpdates` and version, imported by the trail animation) and `editor-jotai.ts`
(jotai, imported by `i18n.ts`, which the scrollbars import). The script replaces exactly those two with stand-ins kept
in `excalidraw-markless/vendor-shims/` (same exports: no batching needed, throttling as upstream decides it, a plain
value store with the `atom` calls i18n makes; the React hooks throw) and records them in `SOURCE.json` under
`replaced`; it still fails if anything else reaches React, react-dom, jotai or a `.tsx` file. Every other file is the
commit's bytes. `textWysiwyg.tsx` and `App.*.ts` stay out: they import the React action panels. The 58 locale files
`i18n.ts` can load come along (2 MB of the 4 MB in `vendor/`); the build splits each into its own chunk that this page
never fetches. The engine is now four chunks the page fetches when the canvases are shown: 345 kB (124 kB gzipped).

The controller is `parts/excalidraw/`: `editor.ts` (the part, the pointer session as handleCanvasPointerDown sets it
up, keys), `render.ts` (the three canvases), `toolbar.ts` (Tools.tsx's keys, setActiveTool, toggleLock, the page's
look of the tool), `shape.ts`, `linear.ts`, `freedraw.ts`, `text.ts`, `eraser.ts`, `hand.ts`, `selection.ts`,
`finalize.ts` (actionFinalize's perform) and `history.ts`. Each is App.tsx's glue for that tool calling the engine's
functions; no engine logic is rewritten. The Part interface is unchanged: a pointer session adds window listeners on
pointer down, as App.tsx does, with the move throttled to a frame by the engine's own `throttleRAF`, and the part adds
the canvas's own hover listener when it mounts. The editor's text box is a reduced textWysiwyg (position, font, colour,
Escape and blur to commit); the original's is React-bound through its action imports. Markless owns every node of the page it
renders (the migrator's parts guard test fails a part that inserts or removes one), so the three things the original
adds to its page at run time stay off it: the new-element canvas is drawn off the page and composited onto the static
canvas right after the static scene (the same layering, and the same pixels once the element is done; while dragging,
the static canvas's own pixels include the element), and the text box and the eraser trail's SVG layer sit under
`<html>`, fixed over the canvas.

**The random numbers.** Every element's hand-drawn wobble comes from roughjs's `Random` seeded with `Date.now()` in
`common/random.ts`, one shared stream that element seeds, version nonces (each mutation), scene nonces (each scene
update) and the undo history's deltas all draw from. A test that freezes the clock and `Math.random` the same way on
both pages gives the same drawing only if the port draws from that stream in the same order. Tracing which call drew
each number on both pages (the caller of roughjs's `next` for every number of the stream) found the port two numbers
short before the second element: the original's scene is replaced once at load (`initializeScene` calls `updateScene`,
one scene nonce), and on every captured change its Store computes a history delta that draws one number per added or
removed element. The port now does both, as the original does: the scene is replaced once when the editor starts, and
the engine's Store and History are committed after every update with captures scheduled where App.tsx schedules them.
With that, every element in the runs below gets the same seed as on the original, with no test-side alignment.

**Proof.** The same Playwright input on the original (port 4560) and the port (4561) at 1280x800, clock and
`Math.random` frozen the same way on both, then the static and interactive canvases read as PNGs and compared with
pixelmatch (threshold 0.1, 1,024,000 pixels each):

| Input | Static canvas | Interactive canvas |
| --- | --- | --- |
| R, drag; R, drag again (two rectangles) | 0 | 0 |
| D, drag (diamond) | 0 | 0 |
| O, drag (ellipse) | 0 | 0 |
| A, drag (arrow) | 0 | 0 |
| L, drag (line) | 0 | 0 |
| P, a curved stroke (pen) | 0 | 0 |
| T, click, type "Hello", Escape | 0 | 0 |
| L, three clicks with moves between, Escape (line point by point) | 0 | 0 |
| rectangle, click empty canvas, click its edge (select) | 0 | 0 |
| rectangle, drag its edge (move) | 0 | 0 |
| rectangle, drag its bottom-right handle (resize) | 0 | 0 |
| rectangle, Delete | 0 | 0 |
| two rectangles, a box drag around both | 0 | 0 |
| rectangle, E, drag across its edge (erase) | 0 | 0 |
| rectangle, H, drag (pan) | 0 | 0 |
| Q, two rectangles (tool stays rectangle) | 0 | 0 |
| click the Diamond button, drag | 0 | 0 |
| rectangle, Escape | 0 | 0 |
| two rectangles, Cmd+Z | 0 | 0 |
| rectangle, Cmd+Z, Shift+Cmd+Z | 0 | 0 |

The chosen toolbar button matched after each input. The migrator's drawing journey (PR #772, branch
`check/drawing-journey`, run unmodified from its own worktree with `check --only drawing --no-cache`: click Rectangle,
drag (384,240) to (624,400)) reports `"verdict": "same", "differs": 0`; on the first slice it reported 0.2%.

**What still differs or is missing.** Screenshots of both pages show the canvases the same and these differences: the
original opens its properties panel (stroke, background, sloppiness, layers, actions) for a selection; the port shows
none. The hint line under the toolbar keeps its first text on the port; the original changes it with the tool and the
selection. On the port the Undo and Redo buttons are enabled when they should be but keep their disabled look: the cut
stylesheet holds only the rules the captured first screen matched. Nothing is saved, so a reload empties the port's
canvas (the original keeps the drawing in local storage). Not ported, or not checked, yet: editing a line's points and its midpoint
handles (the line editor's pointer down), rotation by its handle (drawn, and routed through the same `transformElements`
call as resizing, but untested), arrow labels and binding to shapes beyond what the engine's binding call does
on its own, snapping, grid, frames, groups, image, sticky note, laser, lasso, double-click to edit text, text inside
shapes, copy and paste, alt-drag duplicate, context menu, zoom and scroll by wheel, menus, theme, the eraser's own
cursor (the port shows a crosshair), and touch and pen input.

## 2026-12-02: the drawing kept across a reload, zoom and scroll, the theme, and the live toolbar states

**What works now.** The drawing survives a reload: every update is saved to local storage under the original's keys,
300 ms after the last change as `LocalData.save` debounces it, skipped while the page is hidden and flushed on blur,
hide and unload; a reload restores elements, scroll, zoom, the active tool and the theme. The wheel scrolls the canvas,
Shift+wheel scrolls it sideways, Ctrl/Cmd+wheel (Chromium's trackpad pinch) zooms around the pointer, and Cmd/Ctrl
with `+`, `-` and `0` (or Shift with them) zoom in, out and back to 100% around the canvas middle; the footer's zoom
button shows the percentage. Alt+Shift+D switches between light and dark: the canvas is drawn in the dark theme, the
editor gets `theme--dark`, the app theme is stored in `excalidraw-theme`, and a reload comes back dark (the page's
own head script then also sets `html.dark`). The Undo and Redo buttons now look enabled and disabled as their
history allows, the hint line under the toolbar follows the tool and the selection, and the eraser has its own
cursor. The tool's cursor is applied when the tool changes and a hover cursor (`move` over a selected shape) is kept
across other updates, as `AppCursor` does.

**How.** `deploy/excalidraw/vendor-engine.ts` now also copies `data/restore.ts`, `viewport.ts`, `shortcut.ts`,
`components/App.viewport.ts`, `components/App.wheel.ts` and two files of the app itself,
`excalidraw-app/app_constants.ts` (the storage keys and the 300 ms timeout) and `excalidraw-app/data/tabSync.ts`
(the `version-*` timestamps): 199 files, still no React, react-dom, jotai or `.tsx`. `LocalData.ts` and
`localStorage.ts` stay out (jotai, idb-keyval, and an import of `@excalidraw/excalidraw` itself), so their few lines
of glue are in `parts/excalidraw/storage.ts`: `importFromLocalStorage` plus the restore that both the app and
`App.initializeScene` run, and `saveDataStateToLocalStorage`, calling the engine's `restoreElements`,
`restoreAppState`, `clearAppStateForLocalStorage`, `getNonDeletedElements`, `debounce` and `updateBrowserStateVersion`.
Wheel and zoom are the engine's own classes: `parts/excalidraw/viewport.ts` gives the app view the few members
`AppViewport` and `AppWheel` read (`setState` with an updater, `pan.isActive`, `resetShouldCacheIgnoreZoomDebounced`)
and listens for `wheel` on the editor and the pointer on the document, as App.tsx does; the zoom keys run the zoom
actions' `perform` (`getViewportForZoomWithScrollConstraints`, `getNormalizedZoom`). Safari's `gesture*` events are
handled as App.tsx handles them, untested here. `theme.ts` is `actionToggleTheme` with the app's `onThemeChange`,
`hints.ts` is `HintViewer`'s `getHints` for the states this editor has (calling the engine's `t` and
`getShortcutKey`), `cursor.ts` is `AppCursor` (its memo, `set`, `applyEraser`). The editor also applies
`componentDidUpdate`'s two state rules the storage shows (`exportWithDarkMode` follows the theme, an empty scene sets
`showWelcomeScreen`), names the drawing `Untitled-<date>` as App's constructor does, and re-sends the pointer's
position after a release as `AppCursor.refreshHover` does.

The page shows these states by writing into the converted markup only, as the parts guard allows: attributes and
classes on the elements convert wrote, and the `data` of their text nodes. The hint line was captured as text, key,
text, key, text; a hint is written into those five nodes in order, a key it does not need is hidden, a third key
stays as text in the last node (only the text-editing hint has three), and no hint hides the line.

**The Undo and Redo look was not the stylesheet.** The previous section blamed the cut stylesheet. The disabled
rules were kept (`.excalidraw .ToolIcon .ToolIcon__icon[aria-disabled=true]` and the `:disabled` ones); `ToolButton`
also sets `aria-disabled` on the button's icon, and the port toggled only the button's `disabled`. It now sets both.

**The stylesheet does drop every rule for a state that appears only after interaction.** In `src/convert/used-css.ts`,
`usedStylesheets` gathers the class words of the page module, the Document and everything under `lib/` (`classTokens`
and `classFacts`), and `usedCss`/`usedLeaf` keep a style rule only if `possible` finds every class and id of one of
its selectors among them. A class React adds at run time, after a click or a scroll, is in neither the captured
markup nor the port's code, so its rules are cut: on this page all of `.excalidraw.theme--dark ...` (the cut sheet
was 101 kB of 423), the properties panel, the context menu, `.scroll-back-to-content`'s own rules and the phone
layout's `excalidraw--mobile`. A part that names a class keeps its rules (once `theme.ts` named `theme--dark` the cut
sheet grew to 118 kB and the dark toolbar matches the original), but an element that is not in the markup at all
(the scroll-back button, the properties panel) has no node to show. The fix belongs in convert, as its own change:
take the class words of what the reveal stage captures (PR #771 now captures the menus) and the old source's class
names for the components it maps, not only the first screen's markup.

**Proof.** The same Playwright input on the original (port 4560) and the port (4561) at 1280x800, device scale 1,
with `Date`, `Math.random` and `crypto.getRandomValues` frozen the same way on both pages; the canvases read as PNGs,
crops as screenshots, pixelmatch with threshold 0.1 (1,024,000 pixels per canvas). The "page" column is the whole
window; I looked at each of its difference images.

| Input | Static | Interactive | Crops | Local storage | What differs visibly |
| --- | --- | --- | --- | --- | --- |
| rectangle, ellipse, pen stroke; wait | 0 | 0 | | same keys; `excalidraw-state`, `excalidraw-theme`, both `version-*` equal byte for byte; `excalidraw` differs only in the three element ids | properties panel (port has none) |
| the same, reloaded | 0 | 0 | | as above | properties panel; cursor the same before and after a pointer move |
| rectangle, Ctrl+wheel up x3 at (300,200) | 0 | 0 | zoom button 0 (144%) | | properties panel |
| then Cmd+wheel down 250 at (900,600) | 0 | 0 | zoom button 0 | | properties panel |
| rectangle, Cmd+= twice / Cmd+- three times / Shift+0 | 0 / 0 / 0 | 0 / 0 / 0 | zoom button 0 each | | properties panel |
| then Cmd+=, reload | 0 | 0 | | element ids only | properties panel |
| rectangle, wheel (120,200), Shift+wheel 150 | 0 | 0 | | | properties panel |
| the same, reloaded | 0 | 0 | | element ids only | properties panel |
| rectangle, Escape, Alt+Shift+D | 0 | 0 | toolbar 0, footer 0 | element ids only | none (window 0) |
| dark, reloaded | 0 | 0 | toolbar 0, footer 64 | | the original shows a dot on the Minimap button after the reload |
| Alt+Shift+D again | 0 | 0 | | element ids only | 16 pixels |
| first screen | | | footer 0, hint 0 | | none |
| R, A, L, P, T, E, H (each) | | | hint 0 each | | properties panel for R, A, L, P, T; none for E, H |
| rectangle drawn / then Cmd+Z | | | footer (Undo, Redo) 0, hint 0 / 0, 0 | | properties panel / none |

The element ids differ because ids are nanoids drawn from `crypto.getRandomValues`, and the original draws two
21-character ids at load before the first element: counted by wrapping that function, the original page calls it
twice from its own bundle, through nanoid with 21 characters. The two ids the upstream source creates at load are
`App`'s editor id (`App.tsx:830`) and `TTDContext`'s default id (`TTDContext.tsx:14`); which call is which was not
traced. The port draws neither (its editor id is in the captured markup). Every other call comes from the analytics
script on both pages. The cursor matched in every step above.

The migrator's drawing check, from the port folder with the PR #772 worktree's CLI (`check --old
http://127.0.0.1:4560 --new http://127.0.0.1:4561 --route / --only drawing --no-cache`): `pass`, `"verdict": "same",
"differs": 0`. Build exit 0; the build guard finds no framework runtime in 56 files.

**Still missing, most important first.** The properties panel (stroke, background, width, style, sloppiness, edges,
opacity, layers, actions), shown for every selection and drawing tool. The main menu and the zoom menu: the theme
switch in the menu, Zoom in/out/Reset and Zoom to fit as menu items, Preferences, Export, Open, Clear canvas; PR #771
captures the menus, and this branch still has to take main and convert again (it waits for #772). The
scroll-back-to-content button: the port scrolls and zooms as the original does but has no element to show when
everything is off screen. Tab sync (`syncData` on focus and visibility: another tab's newer save is not loaded),
images and their file storage, the `i18nextLng` key the language detector writes, Space+drag and wheel-button panning,
the held-Alt hint, touch and pen input, Safari's pinch (handled, not tested). Everything listed as missing in the
previous section that is not named here is still missing.

## 2026-12-02: main merged, `/` converted with reveals, the menus wired; the properties panel cannot be captured yet

**Main and the conversion.** The branch took `origin/main` twice (PR #771, then PR #772 at `2028b1d8`), with no
conflicts. `/` was converted again without `--no-reveal`, and the capture no longer fails: #771 records the tool
palette as one single-choice group (`rg2`, eleven buttons), so the page now holds the chosen tool, the lock (`tg0`)
and the minimap toggle (`tg1`) in Markless state. The convert output:

```
revealed 1/1 / (3 controls)
toggles 1/1 / (3 groups)
layers: 4 distinct, each compiled once; 0 on every page; 1 served as files and mounted on use
2 revealed contents not placed (no Markless state drives them yet): radix-:rm:: its control is not on the converted page; radix-:ro:: content shown inside the page by a control no Markless state drives yet
stylesheets: each page links only the rules its markup can match, 2 cut sheets (127 of 423 kB across the pages)
```

What it captured:

| Layer | What | Items |
| --- | --- | --- |
| served file (`public/_converted/layers/73533abbcaa0594c/`, 23 kB) | main menu | Open, Save to..., Export image..., Live collaboration..., Command palette, Find on canvas, Help, Reset the canvas, Excalidraw+, GitHub, Follow us, Discord chat, Sign up, Preferences, Theme (light, dark, system), the language list, Canvas background (five swatches and the custom colour button) |
| `layer-3` | Preferences submenu | Select on (Wrap, Overlap), Input (Trackpad, Mouse), Tool lock, Snap to objects, Toggle grid, Zen mode, View mode, Minimap, Canvas & Shape properties, Arrow binding, Snap to midpoints, Toolbar hints |
| `layer-2` | zoom menu | Zoom in, Zoom out, Zoom to fit, Zoom to selection, Reset zoom |
| `layer-1` | More tools | Insert image, Frame tool, Web Embed, Draw to shape, Laser pointer, Bucket fill, Lasso selection; Generate: Text to diagram, Mermaid to Excalidraw, Wireframe to code |

The toggle capture skipped one control (`button||#5: after its first use a click on it lands on svg on the
original`). The two contents not placed: `radix-:rm:` is the Preferences submenu as the main menu's sub-trigger
reveals it, and that trigger lives in the served file, not on the page (the nested capture `radix-:r4:-sub-0` still
became `layer-3`); `radix-:ro:` is the canvas background's colour picker popover, opened by a button inside the main
menu. `src/convert/index.ts` puts it in neither the in-place branch nor the layer branch of the reveal placement
(`unplaced.push(... no Markless state drives yet)`), so the custom colour picker is missing.

Not captured: every dialog a menu item opens (Help, the Reset the canvas confirmation, Save to's export dialog,
Export image, Command palette, the Find on canvas sidebar, Live collaboration). `src/convert/reveal.ts` `candidates`
takes only controls ARIA marks as revealing (`aria-expanded`, `aria-haspopup`), and `captureNestedReveals` descends
only into in-place reveals; a menu item that opens a dialog carries no such mark. `lib/site/controls.json` can list
controls convert should also use, but only controls on the loaded page (the footer's Help button and the welcome
screen's Open and Help could be listed; not done here).

**The properties panel cannot be captured by convert.** It exists in the original only after a shape tool is chosen
or an element is selected: choosing Rectangle inserts the whole panel (stroke and background swatches, stroke width,
stroke style, sloppiness, edges, opacity, layers; 12.5 kB of markup) as the first child of
`.selected-shape-actions-container`, which is empty at load (measured with a Playwright run on the original). The
tool palette is exactly the control that reveals it, and #771 now records that palette, but its dependents are only
the canvas (its cursor style per tool). The reason is in `src/convert/toggles.ts`: `snapshot` records, for every
element present at load, its own attributes and its own text nodes, not its children; `dependentsOf` finds the
elements whose snapshot differs between choices. Inserting a child changes neither, so the container is never a
dependent and `dependentMarkup` never records its inner markup. The fix is a convert change: count an element's
child elements (their tags in order) in `snapshot`, so the container becomes a dependent of the tool group and each
tool's panel is recorded as one of its states. The panel a canvas selection opens (no tool chosen, an element
clicked) needs a capture that draws and selects, which convert does not have at all. Per the task's rule, the panel
was not written by hand, so the properties (stroke, background, fill, width, style, sloppiness, edges, opacity,
layers, fonts, arrowheads, the actions row) are not in this change.

**The menus.** Convert did not bind the Radix menu port to the editor's menu buttons, because its usage resolver
(`src/convert/usage.ts` `usageResolver`) reads the app's own imports, and the `radix-ui` imports are inside
`packages/excalidraw/components/dropdownMenu/`. The site names the port in `lib/site/parts.ts`, after the editor's
part, and the editor gives its three menu buttons the port's part name (`data-mm-part="dropdown-menu-trigger"`, the
attribute convert writes on a trigger it binds). The menus then open and close as the port does, and
`parts/excalidraw/menus.ts` runs their items:

- the zoom menu: Zoom in, Zoom out and Reset zoom as the keys do, Zoom to fit and Zoom to selection as
  `actionZoomToFit` and `actionZoomToFitSelectionInViewport` perform them (the engine's `zoomToFitBounds` and
  `constrainScrollState`; Shift+1 and Shift+2 too);
- the main menu's theme row: excalidraw-app's `onThemeChange` (light, dark, or system, which follows the colour
  scheme while chosen) and the canvas background swatches (`actionChangeViewBackgroundColor`, captured at once);
- Preferences: Select on and Input set `boxSelectionMode` and `inputDevice` as the menu's `setAppState` does; Tool lock
  is `App.toggleLock`; Snap to objects, Toggle grid, Arrow binding, Snap to midpoints and Toolbar hints run
  Excalidraw's own actions, vendored (below), with their keys (Alt+S, Cmd+'). These keep the menu open, as their
  `onSelect` prevents the close. The grid now also snaps drawing, resizing and line points as App.tsx's
  `getEffectiveGridSize` does (none while Cmd/Ctrl is held).
- What each menu shows of the state (the radio rows, the active swatch, the Preferences checks) is written into the
  captured nodes. A check captured off (Tool lock, Snap to objects, Toggle grid) has no check icon on the page, so it
  cannot be shown on; one captured on (Arrow binding, Snap to midpoints, Toolbar hints) is hidden when turned off.

Left inert: Open, Save to..., Export image..., Command palette, Find on canvas, Help, Reset the canvas (their dialogs
or the file picker are not captured), Live collaboration (out of scope), the language list (the page's text is
captured in English), the custom background colour (popover not placed), Zen mode, View mode, Minimap and Canvas &
Shape properties (each changes the editor's layout, which the port does not render), and every More tools item
(frame, laser, lasso, embed, image, draw to shape, bucket fill, and the AI items, out of scope): none is cheap.

**The menus are not drawn as the original's.** The zoom menu, More tools and the main menu are rendered in place in
the original, inside `.excalidraw ... .dropdown-menu-event-wrapper`, not portaled. The reveal placement in
`src/convert/index.ts` ("A Radix menu's popper not portaled ... is fixed wherever it mounts: a layer") makes them
layers at the end of the body. There the stylesheet's rules (`.excalidraw .dropdown-menu .dropdown-menu-item-base`
and the rest, all kept in the cut sheet) match nothing, and the layer (`z-index: auto`) paints beneath the static
canvas, which ignores the pointer. The zoom menu opens invisibly yet takes clicks; the main menu opens unstyled,
8,000 px tall, its items below the window. Tried and dropped: the class `excalidraw` on the body breaks the page's
layout, and on the layer wrapper it shows every hidden layer (`.excalidraw { display: flex }` beats `[hidden]`). The
fix belongs in convert: keep an unportaled popper inside its trigger's ancestors, or keep their classes on the layer.
No CSS was copied.

**Markless now owns the toolbar's look.** Since the palette is Markless state, the editor tells it of every tool or
lock change from a key or a release (an `mmset` event on each button whose pressed state changes, the event the
form-library part uses), so a click and a key agree, and the lock's icon now switches as the original's does. The
palette's dependent is the interactive canvas's whole `style` as captured at 1280x800, so choosing a tool rewrote the
canvas's CSS size to 1280x800 at any window size; the editor writes its size and cursor back on the next frame. That
is a convert gap too: `dependentMarkup` records attributes whole, so a size the page's script set is recorded as a
tool's state.

**Vendored.** `deploy/excalidraw/vendor-engine.ts` now also takes `actions/actionToggleGridMode.tsx`,
`actionToggleObjectsSnapMode.tsx`, `actionToggleArrowBinding.tsx`, `actionToggleMidpointSnapping.tsx` and
`actionToggleShowHints.tsx` (their files hold no JSX; `register.ts` comes with them), byte for byte. Three of them
import an icon from `components/icons.tsx` for the React menus; that file is replaced by a stand-in
(`vendor-shims/icons.ts`, the three icon names as `null`), listed in `SOURCE.json` under `replaced`. esbuild now
compiles with `jsx: 'automatic'`, so any JSX that reaches the graph pulls in `react/jsx-runtime` and fails the
framework check; a `.tsx` file is accepted only as one of those entries or as a replaced file. 206 files, still no
React, react-dom or jotai. The engine module also exports `zoomToFitBounds`, `constrainScrollState` and
`resolveInputDevice`.

**Proof.** The same Playwright input on the original (4560) and the port (4561) at 1280x800, with `Date.now`,
`Math.random` and `crypto.getRandomValues` frozen the same way; canvases read as PNGs and compared with pixelmatch
(threshold 0.1, 1,024,000 pixels each); crops are element screenshots. In the port's main menu and Preferences the
items lie outside the window or under the canvas, so the harness pressed them with a click event where a real click
could not reach (marked "event"). I looked at every difference image.

| Input | Static | Interactive | Crops | Stored state | What differs visibly |
| --- | --- | --- | --- | --- | --- |
| rectangle, zoom menu, Zoom in | 0 | 0 | footer 0 | | properties panel |
| rectangle, zoom menu, Zoom out | 0 | 0 | footer 0 | | properties panel |
| rectangle, Cmd+=, zoom menu, Reset zoom | 0 | 0 | footer 0 | | properties panel |
| rectangle, Escape, zoom menu, Zoom to fit | 0 | 0 | footer 179 | | the port's zoom button keeps a focus ring after the menu closes |
| rectangle, Escape, Shift+1 | 0 | 0 | footer 0 | | none |
| rectangle and ellipse selected, zoom menu, Zoom to selection | 2,950 | 1,258 | footer 179 | | the fit differs: the original keeps room for its properties panel (`AppViewport.getOffsets` measures it), the port has none; the same with Shift+2 |
| rectangle, main menu, Dark (event), Escape | 0 | 0 | toolbar 0, footer 0 | `excalidraw-theme` dark on both | the menu button's outline after Escape (83 px) |
| the same, then System (event) | 0 | 0 | toolbar 0 | `system` on both | the menu button's outline |
| rectangle, main menu, swatch #fffce8 (event) | 0 | 0 | | `viewBackgroundColor` #fffce8 on both | the menu button's outline |
| rectangle, Preferences, Toggle grid (event) | 0 | 0 | | `gridModeEnabled` true on both | the menu button's outline |
| Cmd+', R, a drag off the grid (403,297 to 617,463) | 0 | 0 | | | properties panel |
| Preferences, Toolbar hints (event), R | 0 | 0 | | the hint line hidden on both | properties panel |
| Preferences, Tool lock (event), R, two drags | 0 | 0 | toolbar 0 (lock icon, rectangle kept) | | properties panel |
| Alt+S, R, a drag | 0 | 0 | | `objectsSnapModeEnabled` true on both | properties panel |
| Preferences, Select on: Overlap (event) | 0 | 0 | | `boxSelectionMode` overlap on both | the menu button's outline |
| click Rectangle, drag; click Ellipse, drag; D, drag; click the lock | 0 | 0 | toolbar 0 | | properties panel |
| each menu opened (main, zoom, More tools, Preferences) | 0 | 0 | | | the port's menus are not drawn as the original's (above) |
| at 1000x700: click Rectangle; V; click Rectangle; click the lock | | | | | none: the interactive canvas stays 1000x700 px with the crosshair, Rectangle and the lock pressed on both |

The migrator's drawing check, from the port folder with this branch's own CLI (`check --old http://127.0.0.1:4560
--new http://127.0.0.1:4561 --route / --only drawing --no-cache`): `pass`, `"verdict": "same", "differs": 0`. Build
exit 0; the build guard finds no framework runtime in 59 files.

**Still missing, most important first.** The properties panel (needs the convert snapshot change above, then a
capture of the panel a selection opens). The menus' look (needs convert to keep an unportaled popper where it was).
The dialogs behind the main menu (Help, Reset the canvas, export, Find on canvas, command palette) and the custom
colour picker (not captured or not placed). Then, from the previous section: scroll-back-to-content, tab sync, images,
Space+drag panning, touch and pen input.

## 2026-12-02: main merged with #773 and #774, the properties panel a tool shows is wired, and the menus open in place

**Main and the conversion.** The branch took `origin/main` at #774 (`9333c757`) with no conflicts, and `/` was converted
again from the port folder (`convert --old http://127.0.0.1:4560 --source ../../../mm-upstreams/excalidraw/excalidraw-app
--ledger report`, the old app served on 4560). What changed in the written page:

- The panel a drawing tool shows is in the page. `.selected-shape-actions-container` now holds one `@if` arm per tool
  choice of the palette's state `rg2`: Rectangle and Diamond share one (Stroke, Background, Stroke width, Stroke style,
  Sloppiness, Edges, Opacity, Layers), and Ellipse, Arrow (with Arrow type and Arrowheads), Line, Draw (with Pressure),
  Text (Font family, Font size, Text align) and Sticky note each have their own.
- The main menu, the zoom menu and More tools are written inside the editor, where the original mounts them (hidden
  until opened), not as layers at the end of the body. They now open styled, topmost, in the original's boxes: the
  main menu at (16, 60) 230 x 648 on both, the zoom menu at (16, 546) 213 x 194 on both, More tools at x 713 against
  the original's 715. The Preferences submenu is still a layer at the end of the body. No menu is a served file any more.
- The cut stylesheet keeps 150 of 423 kB (135 kB for the markup and code, 8 kB more for the phone capture, 7 kB more
  for what the old page showed only after a use).

**The panel's controls run Excalidraw's own property actions.** `parts/excalidraw/properties.ts` holds the `perform`
of each action in `actions/actionProperties.tsx` as upstream writes it, with its `changeProperty`, `getFormValue` and
`changeFontSize` helpers: stroke and background colour, fill style, stroke width, sloppiness, pressure, stroke style,
opacity, font size (and its Cmd/Ctrl+Shift+< and > keys), text align, edges and arrow type. That file is a `.tsx`
that imports React for its panels, so it cannot be vendored; the performs are copied out of it and call the engine for
everything they do (`newElementWith`, `getColorUpdate`, `redrawTextBoundingBox`, `updateElbowArrowPoints` and the
rest). Its colour targets file, `actions/colorTargets.ts`, holds no JSX and is vendored byte for byte (207 files, still
no React, react-dom or jotai). A press in the panel is read as its PanelComponent's handler reads it: a colour swatch is
the stroke or background action according to the picker it sits in (the trigger's `data-openpopup`), a radio is its
group's option by position, the opacity slider is its value. The actions go through the same `runAction` as the
menus (App's `syncActionResult`). On every repaint the panel shows the state as its PanelComponent renders it, by
writing only attributes, classes and text into the captured nodes: the chosen swatch and option (`active`, `checked`),
the trigger's `--swatch-color`, `is-transparent` and `has-outline`, the slider's value, `--range-progress` and bubble.
The canvas background swatches in the main menu share the swatches' test id, so the menu's handler now leaves the
panel's alone.

**Proof.** `deploy/excalidraw/compare-panel.ts` runs the same input on the original (4560) and the port (4561) at
1280x800, with `Date.now`, `Math.random` and `crypto.getRandomValues` frozen the same way, reads both canvases as PNGs
and compares them with pixelmatch (threshold 0.1, 1,024,000 pixels each), compares the stored elements (ids aside) and
saves a screenshot of each side under `~/reports/excalidraw-port/`. A control one page does not show is counted, and
the journey goes on.

| Input | Static | Interactive | Stored elements | Controls missing (original/port) |
| --- | --- | --- | --- | --- |
| Rectangle; red stroke, pink background, bold, dashed, architect, sharp, opacity 60 (panel open, nothing drawn) | 0 | 0 | same | 0/0 |
| the same, then a drag | 0 | 0 | same | 0/0 |
| Rectangle; blue stroke; drag | 0 | 0 | same | 0/0 |
| Rectangle; thin; drag / dotted; drag / cartoonist; drag | 0 / 0 / 0 | 0 / 0 / 0 | same | 0/0 |
| Rectangle; yellow background, opacity 30; drag | 0 | 0 | same | 0/0 |
| Diamond; green stroke, yellow background, sharp; drag | 0 | 0 | same | 0/0 |
| Ellipse; orange stroke, blue background, bold, dashed; drag | 0 | 0 | same | 0/0 |
| Arrow; red stroke, sharp arrow type; drag | 0 | 0 | same | 0/0 |
| Line; dashed, architect; drag | 0 | 0 | same | 0/0 |
| Draw; blue stroke, constant pressure; a stroke | 0 | 0 | same | 0/0 |
| Text; red, large, right aligned; click, type "Hello", Escape | 0 | 0 | `versionNonce` only | 0/0 |
| Arrow; blue, elbow (panel open) / Text; very large, centred (panel open) | 0 / 0 | 0 / 0 | same | 0/0 |
| Rectangle; red, bold; drag; Rectangle; drag (the second keeps the settings) | 0 | 0 | same | 0/0 |
| Rectangle; red, pink, cross-hatch fill, ...; drag | 27,357 | 0 | differs | 0/1 |
| Rectangle; blue background, solid fill; drag | 390 | 0 | differs | 0/1 |
| Rectangle; green background, hachure fill; drag | 31,564 | 0 | differs | 0/1 |

The three red rows are the Fill row: the original inserts it into the panel only once a background other than
transparent is chosen, a change inside the inserted panel that convert does not record, so the port has no Fill
buttons and draws with the default solid fill. The text's `versionNonce` differs because the port's reduced text box
mutates the element a different number of times; the pixels are the same. Screenshots of the open Rectangle panel
show the two pages alike apart from the missing Fill row. Each journey also ran original against original: 0 pixels
and the same stored elements every time, so the original is deterministic under this input.

The migrator's drawing check (`check --only drawing --no-cache` from the port folder): `"verdict": "same",
"differs": 0`. Build exit 0; the build guard finds no framework runtime in 58 files.

**Not wired yet.** The colour picker's popover (the swatch beside the five picks), the arrowhead pickers and the font
picker are popovers inside the panel that convert does not capture (nested reveals). The font family buttons need the
other fonts (Nunito, Lilita One, Comic Shanns), which the port does not load, so they stay inert. Layers act on a
selection, which the tool's panel never has. The panel for a selected element is not captured yet.

## 2026-12-03: declared states (#776): the panel for a selected shape, Layers and Actions, and the Help and Export image dialogs

**Main and the states.** The branch took `origin/main` at #776 (`4ba56465`). `examples/excalidraw-markless/lib/site/states.json`
declares seven page states only scripted input reaches, each with the steps convert replays on the original: a shape
drawn and left selected (`rectangle-selected`, `diamond-selected`, `ellipse-selected`, `arrow-selected`,
`line-selected`: click the tool's button, drag from (300, 450) to (500, 600)), and two dialogs opened from the main
menu (`help-open`, `export-image-open`). Convert reports each one: 8, 8, 8, 8 and 7 changes in the page for the
selections, and one dialog added after the page root for each dialog. A pen stroke was tried as an eighth state and
dropped: the pen stays chosen after a stroke and leaves nothing selected, so that state is the Draw tool's own panel,
which the palette state already holds. Each state is `state(false)` in the page (`ds0` to `ds6` in declaration order);
the selection panels are `@if (dsN)` arms of `.selected-shape-actions-container`, the welcome screen and the hint line
follow them, and the two dialogs are written after the page root.

**What the editor does with them.** On every repaint the editor works out the state the page should show and tells the
page with an `mmstate` event from inside the editor (`showDeclared` in `parts/excalidraw/state.ts`): the selection
state of the selected elements' one type while `showSelectedShapeActions` (the engine's own test) says the panel is
shown for a selection, and none for a tool, a mixed selection or no selection. The selection panel's controls are the
same captured controls as a tool's, so the same code runs them; with a selection, `changeProperty` changes the selected
elements and the panel shows their common value (`getFormValue`). New in the panel:

- Layers: `actionZindex.tsx`'s four performs (`moveAllLeft`, `moveOneLeft`, `moveOneRight`, `moveAllRight`), copied
  out because the file renders buttons in JSX, with their keys (Cmd/Ctrl with `[` and `]`, plus Alt on macOS or Shift
  elsewhere for the ends).
- Actions: Duplicate is `actionDuplicateSelection`'s perform (`duplicateElements`, `syncMovedIndices`,
  `getSelectionStateForElements`, with Cmd/Ctrl+D), without the host's `onDuplicate`, font loading and list markers,
  which this editor has none of. `components/App.selection.ts` is vendored for it (its only import of `App` is a type,
  so no React): 208 files. Delete runs the same deletion as the Delete key. The link button is inert.

The Help dialog and the Export image dialog open from their main menu items, the footer's Help button, `?` and
Cmd/Ctrl+Shift+E (App's `onKeyDown`), and close on Escape or a press on the backdrop, as Modal and Dialog do; on open
the focus moves to the dialog's second focusable element (Dialog's effect), and goes back on close. Inside Export
image nothing works yet: the preview canvas is empty and the switches and export buttons are inert.

The hint line in a selection state is written by the page itself (the states record it, keys boxed); the editor's hint
code now leaves a line alone when it already reads as the hint. Before, it wrote the text into the wrong nodes for a
line that starts with a key, and the second key lost its box.

**Proof.** `deploy/excalidraw/compare-panel.ts`, as above (original on 4560, port on 4561, clock and random numbers
frozen the same way, 1,024,000 pixels per canvas, threshold 0.1):

| Input | Static | Interactive | Stored elements | Controls missing (original/port) |
| --- | --- | --- | --- | --- |
| rectangle drawn; then red stroke, blue background, bold, dotted from the selection panel | 0 | 0 | same | 0/0 |
| rectangle drawn; then cartoonist, sharp, opacity 50 | 0 | 0 | same | 0/0 |
| diamond drawn; then green background | 0 | 0 | same | 0/0 |
| ellipse drawn; then architect, dashed | 0 | 0 | same | 0/0 |
| arrow drawn; then elbow arrow type | 0 | 0 | same | 0/0 |
| line drawn; then blue stroke, bold | 0 | 0 | same | 0/0 |
| two filled rectangles; the second sent to back / sent backward | 0 / 0 | 0 / 0 | same | 0/0 |
| rectangle drawn; Duplicate / Delete from the panel | 0 / 0 | 0 / 0 | same | 0/0 |
| Help from the main menu / then Escape / `?` then a press on the backdrop | 0 / 0 / 0 | 0 / 0 / 0 | same | 0/0 |
| Export image from the main menu | 0 | 0 | same | 0/0 |

Cartoonist on a selected shape draws a new seed from the shared random stream (`randomInteger` in `changeSloppiness`),
so a 0 there also says the port draws from that stream in the same order as the original. The tool-panel journeys of
the previous section were run again in the same pass and gave the same numbers. Screenshots of the selected
rectangle's panel and of the Help dialog show the two pages alike, focus ring on "Read our blog" included; the
selection panel misses the Fill row, as the tool panel does.

**Still missing, most important first.**

1. The Fill row (hachure, cross-hatch, solid). The original adds it to the panel once the background is not
   transparent, a change inside the inserted panel that convert does not record as its own state. Gap in
   `src/convert/toggles.ts` and `src/convert/declared-states.ts`: a change a control inside an inserted arm makes to
   that arm is not captured (the panel's children are recorded once per tool state). A declared state could reach it
   (choose Rectangle, pick a background) but would then be a second, separate panel arm; the clean fix is in convert.
2. Popovers inside the panel: the colour picker (the swatch after the five picks), the arrowhead pickers, the font
   picker. Nested reveals inside an inserted arm (T015's area: `src/convert/reveal.ts` `captureNestedReveals`).
3. The panel for a text element, for a mixed selection and for a group; Align and Distribute for several elements. Each
   needs a declared state of its own (text needs a step that types into the editor's text box).
4. Font family (needs the other font families loaded), the link button (a dialog of its own), and everything inside
   Export image (the preview is the engine's `exportToCanvas`, the buttons write files).
5. The Preferences submenu still opens as a layer at the end of the body, and the Radix menu port is still bound by the
   editor giving the triggers its part name (`src/convert/usage.ts` `usageResolver` does not read workspace packages);
   both are T015's.

## 2026-12-03: main merged with #775; the menus are the Radix port's, and the canvas background picker works

**Main and the conversion.** The branch took `origin/main` at #775 (`58f80d79`). `usage` ran again before `convert`
(`usage --old http://127.0.0.1:4560 --source ../../../mm-upstreams/excalidraw/excalidraw-app`), and with it convert now
reads the imports of the workspace packages the app consumes, so it binds the editor's menus to their parts by
itself: the main menu, More tools and zoom triggers carry `data-mm-part="dropdown-menu-trigger"` and the page's
registry loads `radix/dropdown-menu`, `radix/popover` and `toggle`. The Preferences submenu is written inside the
main menu, after its trigger, and the canvas background colour picker's popover is captured (its trigger
`button[aria-label="Canvas background"]` is a `popover-trigger`) and written last in the editor's container. Convert
reports no unplaced reveals and no layers at the end of the body any more.

**What the port dropped.** The editor no longer gives the menu buttons the port's part name, and `lib/site/parts.ts`
no longer lists the menu port by hand; `parts/excalidraw/menus.ts` keeps only what maps menu items to the editor's
actions and what the menus show of the state.

**What it added.** The canvas background popover's hex input runs ColorInput's `changeColor`: a value the engine's
`normalizeInputColor` accepts is applied as `actionChangeViewBackgroundColor` does, anything else marks the input
(`aria-invalid`, `has-error` on its label; ColorInput's error text is a node the capture does not hold). The input
shows the current colour without its hash while it is not being typed in.

**Proof.** `compare-panel.ts` now runs 40 journeys; with the new menus 35 match exactly (both canvases 0 pixels,
same stored elements), including:

| Input | Static | Interactive | Stored elements |
| --- | --- | --- | --- |
| main menu open; Preferences submenu open; More tools open | 0 | 0 | same |
| canvas background picker open (screenshot identical, hex `ffffff`) | 0 | 0 | same |
| canvas background typed as `ffd8a8`, Escape twice, a rectangle | 0 | 0 | same |
| zoom menu, Zoom in, a rectangle | 0 | 0 | same |

The five that differ: the three Fill-row journeys and the text's `versionNonce`, as before, and **Preferences, Toggle
grid, then a rectangle** (22,336 and 2,478 pixels: the port has no grid). Pressing a Preferences item with the mouse
closes the submenu on pointer down, so the click lands on the page. The cause is in `parts/radix/dropdown-menu.ts`
`focusin`: "focus moving in a menu closes each open submenu it is not in" tests `layer.content.contains(target)`,
which is now true for an item of the submenu, since #775 writes the submenu inside the main menu's content; the
submenu's own content should be excluded. The editor's handler for the item is unchanged and works when the item
gets its click (`element.click()` turns the grid on). Another worker owns that file, so it was not changed here; the
keyboard shortcuts (Cmd/Ctrl+' for the grid, Alt+S for snapping) still work.

The drawing check (`check --only drawing --no-cache`): `"verdict": "same", "differs": 0`. Build exit 0; the build
guard finds no framework runtime in 55 files.

**Popovers in the properties panel are still not captured.** The stroke and background colour pickers (the swatch
after the five picks, `data-openpopup="elementStroke"` and `"elementBackground"`), the two arrowhead pickers and the
font picker have no `data-mm-part` and no captured content. Their triggers exist only inside an arm of a tool or
declared state (`@if (rg2 === ...)`, `@if (dsN)`); convert's reveal pass (`src/convert/reveal.ts` `candidates`, run on
the page as loaded) never sees them, and #775's nested capture descends only into reveals written in place. Capturing
them needs the reveal pass to run inside each toggle state and declared state, on the controls that state added.

## 2026-12-03: check on `/` section by section, and the panels, dialogs and editing that were still inert

**What check says, one section at a time.** The full check on `/` takes over two hours, most of it the slow-network
timing, so it ran in sections, each through the machine's job queue, on the port as it stood at `4b5101a9` (original
on 4560, port on 4561, the same `--block` list as above). Every section is a partial run (`--route /`), so none is an
overall green.

| Section | Command (after `check ... --route /`) | Verdict | Time |
| --- | --- | --- | --- |
| Drawing | `--only drawing --no-cache` | pass: `"verdict": "same", "differs": 0` | 11 s |
| Embeds | `--only embeds` | pass | about 1 min once admitted |
| Coverage | `--only coverage` | 4 of 4 old routes present | 1 s |
| Widget probes | `--only probes` | fail: 35 differences (behaviour 9, css 16, a11y 5, rendered 5) | 2 min |
| Everything else but load | `--no-load --no-slow-network --no-probes --no-embeds --no-psi --no-waste --no-nav-timing` | fail: 822 differences | 29 min |
| Page load and slow network | not run again | (the first pass: score 55 -> 99; 115 min for the slow network) | |

The 822 differences of the long section, by dimension: behaviour 676, css 52, rendered 40, a11y 28, motion 21,
visual 2, responsiveness 2, i18n 1. http, auth, seo, assets, network, data and weight pass. JS on the wire 1,940 kB ->
339 kB, run at load 560 kB -> 214 kB. What they are, largest first:

1. **The language picker (200 behaviour differences).** Choosing "id-ID" redraws the whole interface in Indonesian on
   the original; the port has one language. The page's text comes from the capture, so a second language needs its own
   capture per locale (a convert question, not a port fix).
2. **Taps on phones (154).** Every toolbar button answers a mouse click but not a tap on the iPhone and Android rows,
   and the 390 px layout differs (40 rendered differences, all on the phone): Excalidraw draws a different interface
   for a phone (its `formFactor`), and convert captured the desktop one. The phone capture and pointer type are the
   gap; the port's toolbar handler is `click`.
3. **Popovers inside the panel (about 120: Stroke, Background, arrowheads, font picker, Text color).** Not captured
   yet; another worker owns this in convert.
4. **Live collaboration, Library (about 50).** The collaboration dialog and the library sidebar open on the original;
   both need backends this port blocks, and neither was declared as a state.
5. **Focus.** The original focuses the editor's container on load and after a tool is chosen (App's `focusContainer`);
   the port left focus on the body. Fixed below.
6. **Menus open modal (the zoom menu's probes: `aria-hidden` on the rest of the page).** `parts/radix/dropdown-menu.ts`,
   another worker's.
7. **css: the 450 px and 380 px breakpoints, `unicode-bidi` on `html`, the Excalidraw+ link 18 px to the right at
   1440 px.** The desktop screenshot at 1280 px is the same on both; the two visual differences are the phone and the
   450 px width. The welcome screen draws in Excalifont on both in this run (no serif fallback seen).
8. **motion (21):** the Help, Save to and Live collaboration dialogs fade in on the original
   (`Modal__content_fade-in`, `Modal__background__fade-in`) and appear at once on the port: the dialogs are declared
   states, which mount without their entry animation.
9. **responsiveness (2):** the first press of Text and Eraser on a phone at 4x CPU, 40 ms -> 60 ms and 33 ms -> 59 ms.

**New declared states.** `lib/site/states.json` now declares 15 states; convert reports each:

| State | Steps replayed on the original | What convert recorded |
| --- | --- | --- |
| `text-selected` | Text, a click at (500, 400), type "Hello" into the text box, Escape | 8 changes (the text's panel) |
| `shapes-selected` | a rectangle, an ellipse and a diamond, then a box around all three | 7 changes (Align, Distribute, Group) |
| `link-open` | a rectangle, then Add link | 9 changes (the link editor) |
| `reset-canvas-open` | main menu, Reset the canvas | the confirmation, after the page root |
| `save-to-open` | main menu, Save to... | the Save to dialog, after the page root |
| `command-palette-open` | main menu, Command palette | the palette, after the page root |
| `find-on-canvas-open` | main menu, Find on canvas | 2 changes (the docked search sidebar) |
| `scrolled-away` | a rectangle, the hand tool, a drag of 1,100 px | 9 changes (Scroll back to content) |

One `shapes-selected` arm serves every selection of several rectangles, diamonds or ellipses and every group of them:
the panel's Align, Distribute, Group and Ungroup buttons are in it, and their `hidden` follows each action's predicate
(IconButton's `hidden` and its classes), as on the original. A selection that mixes shapes with lines, arrows or text
shows no panel (not declared).

**What the editor does with them.**

- `parts/excalidraw/arrange.ts`: the performs and keys of `actionAlign.tsx` (six alignments, Cmd/Ctrl+Shift with an
  arrow), `actionDistribute.tsx` (Alt+H, Alt+V) and `actionGroup.tsx` (group, ungroup, Cmd/Ctrl+G and Shift), copied out
  because the files render buttons in JSX. A press or a box now selects whole groups
  (`getSelectionStateForElements`, `selectGroupsForSelectedElements` from the vendored `App.selection.ts`).
- The panel stays through a drag of the selection, as LayerUI keeps it (`showSelectedShapeActions` decides alone).
- `parts/excalidraw/hyperlink.ts`: actionLink (the panel's Add link and Cmd/Ctrl+K) opens the link editor over the
  element where `getCoordsForPopover` puts it, with the input focused and selected; Enter or Escape stores the
  normalized link (`handleSubmit`) and closes it. The editor's info view, shown after a submit on the original, was not
  captured, so the port closes the popup there.
- `parts/excalidraw/dialogs.ts`: Save to, Command palette (also Cmd/Ctrl+/ and Cmd/Ctrl+Shift+P) and Reset the canvas
  (also Cmd/Ctrl+Delete) open and close like Help; the confirmation's Confirm runs `actionClearCanvas`'s perform, Cancel
  closes. Find on canvas opens the docked sidebar on its search tab with the input focused; its close button closes it.
- `parts/excalidraw/clipboard.ts`: copy, cut and paste of elements: App.clipboard's `onCopy`, `onCut` and
  `pasteFromClipboard`, `actionCut`'s keyTest (Cmd/Ctrl+X goes through the system clipboard, not the cut event, as on
  the original), and `addElementsFromPasteOrLibrary` with `duplicateAtSceneCoords`. `clipboard.ts` itself cannot be
  vendored: through `data/blob.ts` it reaches `data/image.ts`, whose `png-chunks-encode` uses `crc-32`, and Markless's
  browser build rejects `crc-32`'s guarded `Buffer` (`MARKLESS_NODE_IN_BROWSER`). Its element functions
  (`serializeAsClipboardJSON`, `copyTextToSystemClipboard`, `parseClipboard`'s JSON branch) are copied out instead.
  Pasting plain text as a text element, images and embeds are not ported.
- `parts/excalidraw/storage.ts`: excalidraw-app's `syncData`: when the tab is shown or focused and another tab saved
  later (`isBrowserStorageStateNewer`), its scene replaces this one, not recorded for undo.
- Scroll back to content: componentDidUpdate's `scrolledOutside` (nothing in view though something could be) shows the
  button; a press runs `getScrollToContentState`.
- Focus: the container is focused once the editor starts (the app mounts with `autoFocus`) and after a tool is chosen
  from the toolbar (setActiveTool's `focusContainer`). By hand, with Playwright on both: focus after load, after Help
  from the footer, after Escape, after choosing Rectangle and in the search sidebar is the same element on both pages.
- The tool's look is written again on every frame, since an `@if` arm Markless renders again holds its captured
  attributes (the welcome screen came back after Reset the canvas until then).

**Export image's contents are still not wired.** Its preview needs `exportScene` from `scene/export.ts`, which imports
`data/image.ts` (the same `crc-32`) and `fonts/Fonts.ts`, whose subsetting reaches the Emscripten woff2 bindings
(`subset/woff2/woff2-bindings.ts`, with `process`, `require` and `__dirname` in their Node branch). Markless's browser
build stops on both (`MARKLESS_NODE_IN_BROWSER`, `@markless/bundler` `browser-node-guard`). The same holds for loading
every font family through the engine's `Fonts`, so the font family buttons stay inert.

**The text `versionNonce`.** Measured, not fixed. Element versions are equal on both pages; the nonces are draws from
the engine's seeded `Random` (`Date.now()` frozen), so a nonce's place in that sequence says how many draws came before
it. After the click that starts a text both pages are at draw 2; the first typed letter takes 4 draws on the original and
3 on the port, every later letter 2 on both. The link, paste and Fill-row journeys show the same single extra draw on the
original. A key press, a canvas click and typing into a plain input draw the same on both pages, so the extra draw
belongs to something the original runs once on these paths (the text editor's first change, the link editor) that the
port does not; it is not pinned down.

**Proof.** `deploy/excalidraw/compare-panel.ts` now runs 60 journeys (original on 4560, port on 4561, 1280x800, clock,
`Math.random` and `crypto.getRandomValues` frozen the same way, 1,024,000 pixels per canvas, threshold 0.1). It also
compares Export image's preview canvas when either page shows one, names the stored fields that differ, and gives
element and group ids (random draws) by order of first appearance. **49 match exactly** (both canvases 0 pixels, same
stored elements); 3 more match in pixels and differ only in the text or link `versionNonce` described above. The new
ones:

| Input | Static | Interactive | Stored elements |
| --- | --- | --- | --- |
| three shapes box-selected; Align left / Center vertically / Distribute horizontally from the panel | 0 / 0 / 0 | 0 / 0 / 0 | same |
| three shapes box-selected; Cmd/Ctrl+Shift+Up | 0 | 0 | same |
| two rectangles grouped from the panel, then dragged together | 0 | 0 | same |
| two rectangles grouped by key, ungrouped from the panel, one dragged | 0 | 0 | same |
| an arrow from inside a rectangle, then the rectangle moved (the arrow follows) | 0 | 0 | same |
| a rectangle; Reset the canvas; Confirm / Cancel | 0 / 0 | 0 / 0 | same |
| a rectangle panned out of view; Scroll back to content | 0 | 0 | same |
| a rectangle cut (Cmd/Ctrl+X) and pasted at the pointer | 0 | 0 | same |
| Command palette from the menu / by Cmd/Ctrl+/ then Escape; Save to; Find on canvas | 0 | 0 | same |
| text typed, then very large from the text's panel; a link added from the panel | 0 / 0 | 0 / 0 | `versionNonce` only |
| a rectangle copied (Cmd/Ctrl+C) and pasted at the pointer | 417 | 0 | the copy's `seed` and `versionNonce` |
| Export image from the menu (empty scene) / after a rectangle | 0 / 0, preview 400 / sizes differ | 0 | same |

The paste row is the same single extra draw: the copy's seed is the original's next draw, so its roughness differs by
417 pixels. The export rows are the unwired preview (the port's preview canvas stays as captured). The Fill rows (3)
and Preferences, Toggle grid (1) are unchanged and remain other workers' gaps. Whole-page screenshots of every journey
are in `~/reports/excalidraw-port/`; for the new dialogs and panels the two pages' screenshots are pixel for pixel the
same (Reset confirm, Command palette, Save to, the selection panel for three shapes, the text's panel, the grouped
drag, cut and paste), except Find on canvas (19,733 pixels: the original moves the toolbar, the menu button row and the
footer left by the sidebar's width, which the declared state does not record) and the link journey (1,554 pixels: after
Enter the original shows the link editor's info view, which was not captured, and the port closes the popup). By hand with Playwright, focus after
load, after Help from the footer, after Escape, after choosing a tool and in the search sidebar lands on the same
element on both pages.

**Still missing, most important first.**

1. Text inside a shape (double click on a shape or a text with the selection tool): the bound-text path of AppText's
   `startTextEditing` and textWysiwyg's container layout are not copied out yet.
2. The context menu (right click). A declared state cannot press the right button: `src/convert/declared-states.ts`
   `DeclaredStep` is a drag or one of check's journey steps, and `src/check/journeys.ts` `Step` has no right click
   (check's own context menu probe does right-click), so the menu's markup is never captured.
3. Export image's preview and file buttons, Save to's Save to disk, Open, image insert and pasting images: each needs
   `scene/export.ts`, `data/blob.ts` or `fonts/Fonts.ts`, which reach `crc-32` (a `Buffer` guarded by
   `typeof Buffer !== 'undefined'`) and Emscripten's Node branch in `subset/woff2/woff2-bindings.ts`;
   `@markless/bundler`'s `browser-node-guard` stops the build on both (`MARKLESS_NODE_IN_BROWSER`).
4. The phone layout and taps (the 390 px capture, `pointerType` touch), pinch zoom on touch screens, the language
   picker (a capture per locale), the docked sidebar's shift of the toolbar, the dialogs' fade-in.
5. Command palette and Find on canvas open and close but do not search; panels for a selection that mixes shapes with
   lines, arrows or text are not declared; the link editor's info view is not captured.
6. The single extra draw from the engine's seeded `Random` on the original's text, link and paste paths.

## 2026-12-03: the extra random draw found, text inside shapes, other languages, the panel's popovers and Fill row

**Main.** The branch took `origin/main` twice: #777 (menus), then #778 (controls inside inserted markup, `after` states).
With #777, Preferences, Toggle grid, then a rectangle is exact (it was 22,336 pixels off).

**The extra random draw.** `deploy/excalidraw/random-draws.ts` wraps `Math.imul` in the page before it loads, and logs
every call that advances the engine's seeded `Random` (roughjs `Random`, seeded from the frozen `Date.now()`) with its
stack, mapped through the original build's source maps. Run on both pages for the text, link, paste and double-click
journeys, the stacks name three places the port did not follow:

- `App.text.ts:454`: `handleTextWysiwyg` ends with one `updateElement(element.originalText)`, a scene update (one draw)
  the port skipped. So the extra draw comes when the editor opens, before the first letter, not with it.
- `actions/manager.tsx:73`: `actionLink` returns `elements`, so `syncActionResult` replaces them (one draw).
- `actions/manager.tsx:70`: `actionCopy` returns neither elements nor state, and `syncActionResult` then calls
  `scene.triggerUpdate()` (one draw). That is the paste offset: the copy's draw comes before the paste's seed.

The port now has `syncActionResult` (`parts/excalidraw/menus.ts`) as App has it, copy and the link editor go through it,
and the text editor does the initial update. Every text, link, copy and paste journey is now exact, `versionNonce`
included.

**Text inside shapes.** `parts/excalidraw/text.ts` now holds AppText's `startTextEditing` (a selected text, a container's
label, the text under the point, or a new one bound to the container when the point is near its centre, the container
grown to fit one line), `handleTextWysiwyg` (the update with the wrap width `getMaxTextWidth` gives, the submit that
selects the text or its container on Escape, `fixBindingsAfterDeletion`), App's `handleCanvasDoubleClick` (groups are
entered first) with `shouldHandleBrowserCanvasDoubleClick`, Enter on one selected text or container, and textWysiwyg's
layout (`getEditorPlacement`, the container growing and shrinking with the text, `redrawTextBoundingBox` on submit, the
editor following scene updates). Not ported: arrow labels, sticky notes, the text tool's press on a container (its
pending centre click), caret placement by click and Tab indenting.

**Other languages.** The language list in the main menu works, and the language is detected at load as excalidraw-app
does it (`i18next-browser-languagedetector` 6.1.4, the version upstream pins, set up as `language-detector.ts` sets it
up, and the choice cached in `i18nextLng`). The engine's own `setLanguage` loads the chosen locale file: the 56 other
locale files are chunks of their own, fetched only when that language is chosen (the build has 113 files instead of 57; the
first load fetches none of them). `setLanguage` sets `dir` and `lang` on `<html>`, so Arabic, Persian and Hebrew are
right to left as on the original.

How the captured text gets translated (`parts/excalidraw/i18n.ts`): the part walks the page's text and its `aria-label`,
`title`, `placeholder` and `aria-keyshortcuts` and replaces each English string by its key's translation, using en.json
turned around (string to keys). A MutationObserver does the same for markup Markless renders later (a dialog, a panel).
The English is kept per node, so switching back restores it, and a node a part rewrote since is taken as new English.
en.json alone is not enough, for two reasons found by comparing the two pages:

1. 35 English strings have more than one key, and 9 of those translate differently (`Rectangle` is `toolBar.rectangle`
   and `element.rectangle`).
2. Some English on the page is not `t()` output at all: keyboard key names (`Left`, `Right`), the command palette's
   category names (`Export`, `Editor`, `Tools`) and excalidraw-app's own palette commands, which it translates once when
   it mounts and never again (`Live collaboration...`, `Share`, `Follow us`).

So the keys are recorded from the original, not guessed: `deploy/excalidraw/language-keys.ts` opens 16 states of the
original (menus, Preferences, three panels, Help, the palette, Export image, Save to, Reset, Find on canvas, the zoom menu,
More tools) in English, in Indonesian and in German, both chosen after load (as check does) and detected at load, reads
the strings in document order, and keeps, per dialog (the closest `.Modal`'s class): the key whose translations match
what the original showed, for a string with several keys; the strings the original keeps in English in every language;
and the strings it translates only when the language is detected at load. It wrote
`lib/site/excalidraw-language-keys.json` (331 strings, keys chosen for 22, 9 kept in English, 5 fixed at load). The
labels the original composes from several strings (a tool's `Rectangle — R or 2`, the lock's `... — Q`, the theme
choices' `Light mode - Shift+Option+D`, the layer buttons' `Send to back — Cmd+Option+[`) are composed again by the part
the way Tools.tsx, LockButton, DefaultItems and actionZindex compose them.

What it cannot cover: a string in a state the recorder did not open, if it has several keys that translate differently
or is not `t()` output (it is then translated by its key, which can be wrong); composites other than the four above
(`Text to diagram...` in the palette); text the original builds from data (`Untitled-<date>`). The canvas's fallback text
(`Drawing canvas`) stays English on the original after a switch until the canvas renders again (React keeps it); the
port translates it at once.

`deploy/excalidraw/compare-language.ts` chooses a language from the menu on both pages and lists the strings that differ:

| State after choosing Indonesian | Strings | Differ |
| --- | --- | --- |
| main menu open | 124 | 1 (the canvas fallback text above) |
| rectangle tool panel | 92 | 0 |
| Help dialog | 362 | 0 |
| command palette | 190 | 2 (`Text to diagram...`, `Mermaid to Excalidraw...`) |

Arabic: `<html dir="rtl" lang="ar-SA">` on both.

**The panel's popovers and the Fill row (#778).** `lib/site/states.json` declares four `after` states (19 states in all):
the Rectangle tool then the `#ffc9c9` swatch, the Ellipse tool then the swatch, and the same after `rectangle-selected`
and `ellipse-selected`. Convert reports 4 changes for each and writes the Fill row as `<fieldset hidden={!ds15}>` to
`{!ds18}` in the arms (the rectangle and diamond arms share theirs). It also captured 31 controls inside inserted markup:
the stroke, background and text colour pickers and the font pickers written in the editor's container, the two
arrowhead pickers as layers at the end of the body (`components/converted/layers/layer-0.tsrx`, `layer-1.tsrx`), and the
Library sidebar's tabs.

- The Fill row is shown as `getShapeActionPredicates` says (a fillable tool with a current background, or a selected
  fillable element with a background): the part sets the four states by `mmstate`.
- In a colour popover, a palette colour runs the stroke or background action with `PickerColorList`'s colour (the palette
  entry at the active shade, from `getColorNameAndShadeFromColor`, vendored from `components/ColorPicker/colorPickerUtils.ts`),
  the hex input runs `ColorInput`'s `changeColor`, and the palette shows the current colour as the original does.
- In an arrowhead popover, the four options run `actionChangeArrowhead`'s perform (copied out), and the chosen one is
  marked.

**Mixed selections.** Two more declared states (21 in all) record the panel for a selection that mixes shapes with one
arrow (`shapes-and-arrow-selected`: a rectangle and an arrow box-selected; convert reports 7 changes) and with one text
(`shapes-and-text-selected`: 8 changes). `selectionState` shows them for any shapes plus exactly one other type, arrow or
text. Other mixes (a line, a pen stroke, an arrow and a text together) still show no panel.

**The main menu and saving.** Check found 100 journeys through the language list where the original wrote
`version-dataState` and `version-files` and the port did not. The write comes from opening the main menu, not from the
language: MainMenu's `onToggle` sets `openMenu` to `canvas`, App's `componentDidUpdate` calls `onChange`, and
excalidraw-app's `LocalData.save` runs. The port's menu is opened by the migrator's menu part, so the editor never heard
of it. `followMainMenu` (`parts/excalidraw/menus.ts`) now sets `openMenu` from the trigger's `aria-expanded` as the menu
port opens and closes it, and the repaint saves as the original does (both pages write the two keys on open, checked with
Playwright). Choosing a language also repaints at once, before its locale file arrives, as the original renders again
with the new code at once.

**Proof.** `compare-panel.ts` now runs 75 journeys (same setup as before). 70 are exact on both canvases and in the stored
elements; the 5 that differ:

| Input | Static | Interactive | Stored | Cause |
| --- | --- | --- | --- | --- |
| Export image dialog / after a rectangle | 0 | 0, preview 400 / sizes differ | same | the preview needs `scene/export.ts` (blocked by `MARKLESS_NODE_IN_BROWSER`, T021) |
| Export image, switches and scale | 0 | 0 | same | as above |
| background popover, hex typed, Escape, draw | 42,858 | 1,472 | 0 elements on the original, 1 on the port | Escape in the popover: the original closes it and its App also sees the key and goes back to the selection tool; the port's popover layer keeps the key |
| arrow tool, start arrowhead triangle, Escape, draw | 745 | 177 | as above | as above |

New exact journeys include: double click inside a rectangle and type; Enter on a selected rectangle and type; a long
label that grows a small ellipse; a labelled rectangle moved; a label edited again; free text by double click; the three
Fill-row journeys (`hachure`, `cross-hatch`, `solid`), which were the oldest open differences; the stroke popover open;
red from the palette; an ellipse's Fill; the arrowhead picker open and choosing an arrowhead from the selection panel; a
rectangle and an arrow selected, red and bold from the panel; a rectangle and a text selected, a larger font from the panel.

**Build.** Exit 0; the guard finds no framework runtime in 113 files (57 before; the rest are the locale chunks). The build prints 16 warnings, all
`MARKLESS_BRANCH_ARM_RENDERS_IN_BROWSER` (an `@if` arm holding another declared state's arm is rendered by running it in
the browser instead of rebuilt from compiled markup), for example `pages/index.tsrx:32:7048: when (rg2 === 1) && (((... (!ds14))
changes, the browser renders this @if's content by running <Div>`. None is `MARKLESS_BRANCH_ARM_UPDATE_UNSUPPORTED`, and
nothing misbehaves because of them in the 75 journeys.

**Check on `/`, section by section, on the final tree** (same flags and `--block` list as the last pass; original on 4560,
port on 4561):

| Section | Before (`4b5101a9`) | Now |
| --- | --- | --- |
| Drawing (`--only drawing --no-cache`) | same, 0 differ | same, 0 differ |
| Widget probes (`--only probes`) | 35 (behaviour 9, css 16, a11y 5, rendered 5) | 35 (behaviour 8, css 16, a11y 6, rendered 5) |
| Everything else but load (`--no-load --no-slow-network --no-probes --no-embeds --no-psi --no-waste --no-nav-timing`) | 822 | 743 |

The 743, by dimension: behaviour 567 (676 before), css 52 (52), rendered 43 (40), a11y 42 (28), motion 21 (21), visual 9
(2), responsiveness 4 (2), assets 4 (0), i18n 1 (1). JS on the wire 1,940 kB -> 394 kB, run at load 560 kB -> 239 kB (the
port's own code grew with the language part and the popover wiring; locale files are not loaded at first). What the
behaviour rows are now:

- Taps on phones, 154 (unchanged): the phone layout (#781, not merged in this pass).
- The language list, 130 (200 before). No row is about text any more. 100 are one difference: after the main menu
  opens, the original writes `version-dataState` and `version-files` and the port does not. Opened by hand in Playwright,
  both pages write them (above); under check's replay the port's write does not show, and why is not pinned down (the
  save is debounced by `SAVE_TO_LOCAL_STORAGE_TIMEOUT` on both). The other 30: dialogs this port does not have (Live
  collaboration, 16; the Library's tabs, 7) and Help and panels reached after the language change.
- The panel's controls, 122: rows for Stroke, Background, the arrowheads, Text colour and the font picker, most of them
  controls inside popovers that now open (the shade row, the font list, the colour picker's keyboard) and the trigger icon.
- Rectangle and Arrow tool rows (69 and 68 in all, counted by the first control named) overlap the panel rows above.
- Live collaboration (21), Sticky note (18), Library (18), Save to (10): features out of scope or not wired.

The a11y rows (28 to 42) are keyboard probes on controls that are now in the page: the Stroke and Canvas background
popups (open with Enter, Tab through, Escape), the opacity slider's keys in each tool's panel, menu-button keys, the Tab
order from its 26th stop. The visual rows (2 to 9) are the page size, two `:focus-visible` screenshots of the toolbar
buttons, the 379/380 and 450/451 px breakpoints and reduced motion. The 4 assets rows are the welcome screen's text
measured in a fallback font before Excalifont arrived.

**Still missing, most important first.**

1. The arrowhead trigger's icon does not change with the choice: the original draws the chosen arrowhead's SVG in the
   trigger, and the capture holds one SVG (a node per value would be needed). The arrowhead popovers are body layers,
   outside `.excalidraw`, so the original's `.excalidraw .picker` rules do not reach them and they render unstyled
   (convert's body placement; the original portals them inside the editor's container).
2. In the colour popover, a shaded colour's five shade buttons: the capture holds the "no shades" placeholder for the
   default black, and the shade row is different markup; picking a shaded colour therefore cannot show its shades.
3. Escape inside the arrowhead and hex popovers (above).
4. Search in the command palette and Find on canvas (not started). The palette orders results by fuzzy score and groups
   them by first appearance; a part can hide rows but not reorder them, so results would differ in order on most queries
   (a keyed list in Markless state is what convert would need to write for the commands). Find on canvas lists one row
   per match, which no declared state can hold.
5. The sidebar shifting the toolbar left, touch and pinch zoom (not started); mixed selections beyond the two declared.
6. The context menu (#779, right-click steps) and the phone layout (#781): not merged when this pass ended.

## 2026-12-03: main merged with #780 and #781; phone form factor, touch and pinch, fonts, the main menu's save under check, the docked sidebar

**Main.** The branch took `origin/main` at `9f60e323` (#780, a faster convert; #781, phone-width markup). #779 (right-click
steps) was still open when this pass ended: its `radix` job is red, so the context menu states were not declared.

**The convert with #781 was not kept.** `/` was converted again (same command as before, original on 4560). Convert learned
the 600 px breakpoint (`phone markup below 600 px, 12 probes by resize in 4.2 s`) and wrote two copies, but the result was
worse than the last good pages on both widths, so the generated pages, components, registries and stylesheets were put back
to the previous convert's output (`HEAD`); the new output was not committed (rerunning convert on this branch writes it again). Two convert gaps cause it, both
outside this port:

1. **The phone toolbar and top bar are left out.** At 390 px the original's editor container holds `App-welcome-screen`,
   `App-bottom-bar` (the phone toolbar: Hand, Selection, Draw, Eraser, Rectangle, Arrow, Text, More tools, Undo, Redo) and
   `App-top-bar` (main menu, Library), where the desktop holds `layer-ui__wrapper`. Convert wrote only the welcome screen
   as the phone copy. `src/convert/viewport-copies.ts` `phoneCopies` drops any phone-only subtree whose `sigOf` (tag,
   `data-slot`, text) equals the signature of a layer's top element, and a subtree with no text signs as just its tag:
   the bar and the top bar sign as `div||`, as do the text-less layer roots (`excalidraw-tooltip-wrapper`,
   `data-radix-popper-content-wrapper`). Run without that cover, `viewportDiff` on the same two documents returns
   `App-welcome-screen`, `App-bottom-bar` and `App-top-bar`. At 390 px the converted page then shows the welcome screen
   and no toolbar at all, because the desktop copy (`layer-ui__wrapper`) is hidden there.
2. **Declared states that add children to the editor's container are dropped.** With the phone copy inserted, the
   container has one more child than the captures recorded, and `src/convert/stateful.ts` `heldContent` (which leaves
   out convert's own `data-mm-shown-with` and `data-mm-layer` children, but not a viewport copy) returns undefined, so
   convert notes `"link-open" changes the children of div||Your drawings are saved…#2, which the converted page holds
   otherwise`, and the same for `find-on-canvas-open`. The link editor and the docked search sidebar were then missing
   on the desktop page: the link journey went from exact to `link "excalidraw.com" -> null`.

Also: the phone copy's component (`components/converted/div.tsrx`) declares `rg2` and `ds0` to `ds20` again as its own
states, which nothing sets (harmless, but a second copy of the page's state).

**What the port does now on a phone, by its own code.**

- `parts/excalidraw/form-factor.ts`: App's `refreshEditorInterface` with the engine's own `getFormFactor`,
  `loadDesktopUIModePreference` and `MQ_RIGHT_SIDEBAR_MIN_WIDTH`, measured from the container when the editor starts and
  on every resize; the root classes `excalidraw--mobile` and `excalidraw--mobile-toolbar` as App's render sets them; a
  pen or touch press marks the screen as a touch screen (`isTouchScreen`). At 390x844 both pages' containers now carry
  the same classes; at 1280 neither does.
- `parts/excalidraw/gesture.ts`: App's two-finger gesture (`updateGestureOnPointerDown`, `updateMultiTouchGesture`,
  `removePointer`): pinch zoom around the fingers' centre and two-finger pan, a press ends the one under way as App's
  `maybeCleanupAfterMissingPointerUp` does (so the first finger's press is released when the second lands), and no
  tool acts while two fingers are down. React applies the two pointer moves of one touch frame in one batch, so the
  second overwrites the first; the port reads both moves against the state the batch started from, which is what makes
  the numbers match (before that, a two-finger pan of 100 px scrolled 200 on the port and 100 on the original).
- The parts act on the live copy where convert writes two: `isLive` / `liveOne` in `parts/excalidraw/state.ts`
  (`matchMedia(el.closest('[data-mm-media]').dataset.mmMedia)`), the hint line taken from the live copy, the undo and
  redo buttons and the main menu triggers handled in every copy. The phone toolbar's buttons carry the same
  `data-testid="toolbar-*"` as the desktop's, so the toolbar code drives them once convert writes them; the phone's
  `ToolPopover`s (a second tap on Selection, Rectangle or Arrow offers Lasso, Diamond and Ellipse, Line) need their
  popovers captured at phone width, which a declared state cannot say: `src/convert/declared-states.ts`
  `captureDeclaredStates` replays every state "at the desktop viewport" and `DeclaredState` has no viewport.

**Fonts.** `deploy/excalidraw/vendor-engine.ts` now takes `fonts/Fonts.ts` and `components/App.fonts.ts` (React-free) as
entries. They reach `subset/woff2/woff2-bindings.ts`, Emscripten's loader, whose Node branch reads `process`, `require`
and `__dirname`. As it copies that file the step replaces each `if (ENVIRONMENT_IS_NODE)` statement by its `else` branch,
found in the TypeScript syntax tree (`deploy/excalidraw/web-only.ts`), which is what an Emscripten web-only build emits;
it fails if no such statement is found or if the engine stops reaching the file, and `SOURCE.json` records the transform
under `transformed`. `test/excalidraw-web-only.test.ts` covers the three cases. The build passes with no
`MARKLESS_NODE_IN_BROWSER` (461 vendored files; the 13 MB of font files are upstream's own, Xiaolai being most of it).

`parts/excalidraw/fonts.ts` runs App's font setup: `AppFonts` over the engine's `Fonts` registry, `refreshSceneFonts`
with the current default family, document font loads reported through `onDocumentFontsLoaded`, `isFontBlocked` passed to
the renderer as App passes it. This replaces the port's own Excalifont `FontFace`. The upstream fonts are named by this
build's bundler (`/assets/<name>-<hash>.woff2`), while the original's build names them `fonts/<Family>/<name>.woff2` for
its CDN; the port therefore sets `window.EXCALIDRAW_ASSET_PATH` to its own origin, as the upstream app's non-CDN build
does (the converted head sets it to the CDN list first). The font picker's three top picks (Hand-drawn, Normal, Code) run
`actionChangeFontFamily`'s perform for a chosen family (copied out: the texts take the family and its line height, are
laid out again at once if its faces are loaded and again through `runSceneRepair` once they load), and the active pick
follows the selection as the PanelComponent's `selectedFontFamily` does. Not ported: hover previews and the full font
list (search, more fonts, providers).

**The welcome screen's font.** Both pages draw it in Excalifont. The original fetches Excalifont, Nunito, Comic Shanns and
Assistant from `excalidraw.nyc3.cdn.digitaloceanspaces.com` (its build's `EXCALIDRAW_ASSET_PATH`); the port fetches
Assistant and the preloaded Excalifont from the same CDN through the converted head, and the families the canvas uses from
its own origin. The earlier `assets` rows (text measured in a fallback before Excalifont arrived) come from when each page
has the face: the original's text waits on a CDN fetch, the port's on its own server.

**The storage write under check.** Replayed with check's own session (`openSession` from `src/check/journeys.ts`, its
frozen still clock and `defaultEnv`), clicking the main menu trigger: the original changes `version-dataState` and
`version-files` from `…300` to `…800`; the port (with this pass's font change, before the fix below) wrote them too, but
at `…600`. The last pass's port, whose editor started only after its own Excalifont load, was not replayed again here. Check's still clock only
moves when a timer fires, to that timer's due time; after load the original's clock reads `…500` and the port's `…300`.
Tracing `setTimeout` in both pages names the timer: App's `scheduleImageRefresh`, a `lodash.throttle` of
`IMAGE_RENDER_TIMEOUT` (500 ms) that `renderInteractiveSceneCallback` calls after every interactive render. The port now
calls the same throttle from the interactive render's callback (its body has no images to refresh), and under check's
session both pages change the two keys from `…300` to `…800`. Check is not at fault.

**The docked sidebar.** LayerUI's `isSidebarDockedAndFits` (the default sidebar open and docked, always on its search tab,
and `canFitSidebar`) narrows `layer-ui__wrapper` to `calc(100% - var(--right-sidebar-width))`; `showSidebarDock` in
`parts/excalidraw/dialogs.ts` sets that style, so the toolbar, the menu row and the footer move left when Find on canvas
opens.

**Proof.** `deploy/excalidraw/compare-panel.ts` now has 88 journeys: four font journeys and nine phone journeys
(390x844, `isMobile`, `hasTouch`, touch input through CDP `Input.dispatchTouchEvent`, two fingers for pinch and pan).

**Check on `/`, section by section** (same flags and `--block` list as before; original on 4560, port on 4561), on the port
as committed at `cc6d89f0`, before the Escape fix below:

| Section | Before (`9f40c150`) | Now |
| --- | --- | --- |
| Drawing (`--only drawing --no-cache`) | same, 0 differ | same, 0 differ |
| Widget probes (`--only probes`) | 35 (behaviour 8, css 16, a11y 6, rendered 5) | 33 (behaviour 7, css 13, a11y 6, rendered 7) |
| Everything else but load (`--no-load --no-slow-network --no-probes --no-embeds --no-psi --no-waste --no-nav-timing`) | 743 | 690 |

The 690 by dimension: behaviour 499 (567 before), a11y 62 (42), css 46 (52), rendered 43 (43), motion 21 (21), visual 10
(9), assets 4 (4), responsiveness 4 (4), i18n 1 (1). Largest groups, counted by the control a row starts from:

- The language list, 129 (130 before). No row is a missing save any more: opening the main menu now writes both version
  keys at the same clock reading on both pages. 83 of them differ in when the save after choosing a language lands:
  `…800 → …1100` on the original, `…800 → …2000` or later on the port (the debounced save is armed again by the port's
  later repaints, so check's still clock reads it later). The rest are dialogs this port does not have.
- Taps on phones, 154 (unchanged) and 40 of the 43 rendered rows, all at 390 px: the phone toolbar convert left out
  (gap 1 above).
- The panel's popover controls (Arrow 50, Rectangle 48, Text 16 on the desktop), Live collaboration (26), Library (28),
  Sticky note (18): as in the last pass.
- The save's timing elsewhere: 244 behaviour and a11y rows show a different `version-dataState` write: in 135 both
  pages write but at other clock readings, in 98 only the original writes (opening Help, for example: the original saves
  on every state change, the port saves on its next repaint), in 11 only the port does. Only 18 of these rows differ in
  nothing else. This is what moved a11y from 42 to 62: keyboard journeys whose steps now show the port's save at another
  step.
- Visual: the page size at both widths, the toolbar buttons' `:disabled` and `:focus-visible` screenshots, the 379/380 and
  450/451 px breakpoints and reduced motion.

**Escape, after the check run.** The popover worker found that Escape is the port's: Radix and the migrator's layer and
dialog parts close a layer on Escape with `preventDefault` and never stop the key, while App.onKeyDown skips a writable
target only when the key is not Escape and does not look at `defaultPrevented`. The editor's `shortcut` now lets Escape
through both checks; Modal's `handleKeydown` stops the Escape that closes it, and so does the port's modal keydown; and
Escape with the focus inside the colour palette is left to the picker, whose `colorPickerKeyNavHandler` stops it (its hex
input does not). The two Escape journeys that differed (hex typed, arrowhead chosen) are now exact, and the palette one
stays exact.

**The welcome screen's Help.** Many "only the original saves" rows began with `click button "Help ?"`: that is the
welcome screen's Help item, which on the original runs `actionShortcuts` (opens Help, and App saves on the state change)
and on the port did nothing. `dialogClick` now opens Help from it. Replayed with check's session, both pages now change
the two version keys from `…300` to `…800`. One difference stays on that step: the original leaves `<html>` at
`overscroll-behavior-x: none`, the port at `auto`, because the port's Help dialog is a layer at the end of the body, so
the pointer leaves the editor's container when it opens (the original portals the dialog inside the container).

**Proof, final.** `compare-panel.ts`, all 88 journeys, on the build with the first Escape change: 80 exact on both
canvases and in the stored elements; the palette journey then became exact with the picker rule (re-run alone, with the
other Escape and Help journeys). The 7 that differ:

| Input | Static | Interactive | Stored | Cause |
| --- | --- | --- | --- | --- |
| Export image dialog / after a rectangle / switches and scale | 0 | 0, preview 400 / sizes / 0 | same | the preview needs `scene/export.ts` (crc-32, waits on a Markless release) |
| rectangle with text inside, then Code font from the panel | 230 | 0 | the label's `fontFamily` | the panel for a rectangle holding text is not a declared state, so the port has no font row there |
| phone: a pen stroke by touch | 248 | 0 | 1 element -> 0 | the page shows the desktop layout at 390 px (convert gap 1): the browser cancels the touch |
| phone: pinch to zoom in / two fingers pan | 0 | 909 / 1,052 | same | zoom and scroll match; the original keeps the rectangle selected through the gesture and the port clears it (not pinned down) |

Exact among the new ones: the three font journeys, Find on canvas (also its whole-page screenshot: 0 pixels, 19,733
before), and on the phone: load, a rectangle by key and by tapping the toolbar, an arrow, a tap selecting a shape, the
main menu tapped open, and the zoom and scroll a pinch and a two-finger pan reach. Unit tests: 1987 pass.

**Still missing, most important first.**

1. The phone layout: convert gaps 1 and 2 above (`src/convert/viewport-copies.ts` `phoneCopies`, `src/convert/stateful.ts`
   `heldContent`), then the phone's tool popovers, which need declared states recorded at phone width
   (`src/convert/declared-states.ts` `captureDeclaredStates` and `DeclaredState` have no viewport).
2. The context menu: #779 (right-click steps) was still open, so the two context menu states were not declared and the
   menu is not wired. The touch long-press that opens it (`maybeOpenContextMenuAfterPointerDownOnTouchDevices`) is not
   ported either.
3. The save's timing under check (above): after choosing a language, and on steps where the port saves on its next
   repaint rather than on the state change.
4. After #782: class changes on `.excalidraw` (theme, the phone root classes) must also reach the `[data-mm-ancestor]`
   copies of it, and the two shade states for the colour pickers need declaring.
5. The font list (search, more fonts, hover previews); the selection a pinch keeps; mixed selections beyond the two
   declared.

## 2026-12-03: the save on the original's timers, the selection a pinch keeps, the touch long-press, root classes on ancestor copies

Parts only: convert was not run again (the last convert on main lost the phone toolbar, the link editor and the search
sidebar), so the generated pages are as before. Every change is in `parts/excalidraw/*.ts` (copied byte for byte into
`examples/excalidraw-markless/lib/parts/excalidraw/`), the engine module's export list, and `compare-panel.ts`.

**Why the port saved at other moments.** Each step was replayed with check's own session (`openSession`, its still clock,
`defaultEnv`) on both pages, with `setTimeout` and the `version-dataState` write traced. Three causes, each fixed with the
original's own logic:

1. **The image refresh after a render that the original never draws.** InteractiveCanvas is a `React.memo` whose
   `areEqual` compares a list of props and `getRelevantAppStateProps`; it renders (and so calls
   `renderInteractiveSceneCallback`, which arms the 500 ms `scheduleImageRefresh` throttle) only when one changed. The port
   drew the interactive layer on every repaint. Opening the main menu changes no such prop, so the original's clock stayed
   at `…800` while the port's throttle moved it to `…1000`, and every save after it landed 200 ms later. `render.ts` now
   keeps the props it last drew with and skips the draw when `areEqual` would (the list is copied out of the component,
   which cannot be imported); resizing a canvas clears it, so `layout` forces the next draw.
2. **A save on every frame drawn.** App saves from `componentDidUpdate` (excalidraw-app's `onChange`, once per update of
   its state). The port called the debounced save from every repaint, including the frames a declared state or a font load
   asks for, so a late frame armed the 300 ms debounce again later. The repaint now calls it only when the state object or
   the scene nonce changed since the last call. The language list's two updates are kept as the original makes them: the
   props change (`setState(ed, {})` before the repaint) and `updateLanguage`'s `setAppState({})` once the locale arrives.
3. **Updates the port did not make.**
   - The panel's colour and font pickers: ColorPicker's and FontPickerTrigger's `onToggle` and `onClose` set `openPopup`,
     so the original saves when one opens or closes. `followPopups` in `menus.ts` sets it from the trigger's
     `aria-expanded` (the `[data-openpopup]` triggers), as `followMainMenu` does for the main menu.
   - More tools: ExtraToolsDropdown's `onToggle` sets `openMenu: null, openPopup: null` on every press
     (`extraToolsClick`).
   - A tool already active: `createToolButton`'s `onSelect` only calls `setActiveTool` when the tool changes, so a second
     press does nothing on the original; the port chose the tool again and saved. (The selection tool's second press turns
     to lasso on the original; lasso is not ported, so that press is left as it was.)
   - The lock button: the page renders the pressed button's content again (`@if (tg0)`) before the click reaches the
     document, so `target.closest('button[data-testid^="toolbar-"]')` found nothing and the lock never reached the
     editor (the button looked pressed, the tool was not locked, nothing was saved). The click handler now also looks
     through `event.composedPath()`, which keeps the nodes the click went through.

Replayed with check's session after the fixes, both pages write the same values on: choosing Indonesian and then a tool
(`…800`, `…1100`, `…2300`), Rectangle then a colour, Background, Bring forward, Stroke; the theme radios; the canvas
background; Save to; the lock; More tools twice; a tool pressed twice.

**The selection after a pinch or a two-finger pan.** Two causes:

- `onTouchEnd` was not ported: when a finger lifts while another stays, App gives back `previousSelectedElementIds`; when
  the last lifts it clears the gesture's pointers. `onTouchStart` was not ported either (its tap-twice window, and a second
  finger dropping the selection while the fingers move). Both are in `gesture.ts` now, on the interactive canvas as App
  adds them. The double tap's text creation in `onTouchStart` is left to the canvas's `dblclick` the browser fires for it.
- `selectionDown` stored `previousSelectedElementIds` from the state after the press had cleared the selection. App
  reads `this.state` there, which inside one React batch is still the state from before the press, so it stores the
  selection the press set aside. The port now does the same (this also changes `shouldCapture`'s comparison after a press
  that deselects).

Both phone journeys are now exact (they differed by 909 and 1,052 pixels on the interactive canvas).

**Touch long-press.** `context-menu.ts`: `maybeOpenContextMenuAfterPointerDownOnTouchDevices` (the 500 ms
`TOUCH_CTX_MENU_TIMEOUT` from the first touch, cancelled by a second touch, a touch move, `removePointer` and
`onTouchEnd`), and `openContextMenu`, which the right-click will use too: only with the preferred selection tool on touch,
the element under the finger (`preferSelected`) selected first, `contextMenu` set. The menu itself is a declared state the
next convert records: the part turns `canvas-context-menu-open` or `shape-context-menu-open` on through the `mmstate`
event (`showDeclared`) and off when `contextMenu` is cleared (a press on the canvas, an action). **The two states are
declared in the next convert**; until then the event reaches no arm. Not ported: the menu's items
(`getContextMenuItems`), the right-click's pan session (`App.pan` with the secondary button), locked elements under the
finger (the port's `elementsAt` leaves them out). A new compare-panel journey, a long press on a rectangle's edge on the
phone, is exact (the press selects it on both pages).

**Ancestor copies.** `rootClass` in `state.ts` sets a root class on the editor's container and on every
`[data-mm-ancestor].excalidraw`; the theme class and the two phone classes go through it. Before the next convert there are
no such copies, so nothing else changes.

**Check on `/`** (original on 4560, port on 4561, same flags and `--block` list as before), on the port as committed here:

| Section | Before (`cc6d89f0`) | Now |
| --- | --- | --- |
| Drawing (`--only drawing --no-cache`) | same, 0 differ | same, 0 differ |
| Everything else but load (`--no-load --no-slow-network --no-probes --no-embeds --no-psi --no-waste --no-nav-timing`) | 690 | 681 |

The 681 by dimension: behaviour 490 (499 before), a11y 66 (62), css 46 (46), rendered 43 (43), motion 16 (21),
visual 10 (10), responsiveness 5 (4), assets 4 (4), i18n 1 (1). The rows that show a `version-dataState` write at another
step went from 245 to 110: both pages write at other readings 39 (135), only the original 60 (98), only the port 11 (11).
None of them is in the language list any more (83 before). The total moved less than that because most of those rows
differed in something else too (18 of the 245 differed in nothing else).

What the save rows left are:

- Controls the port does not have, which update the original's state: Library (16), Sticky note (14), Live collaboration
  (18), Minimap (2), the selection tool's second press (lasso).
- Rectangle or Text, then a panel control (33): under check the port's save lands at `…2000` where the original's lands
  at `…1300`. Replayed alone with the same session, both pages write `…1300` for these same steps (Rectangle then
  `#1e1e1e`, Background, Bring forward; Text then `#1e1e1e`), so this is the port answering later in real time under the
  full run's load: check's own 1,500 ms step timer fires first and moves the still clock. Not pinned down further.
- The keyboard rows where the port writes and the original does not (11): the main menu and More tools opened with Enter
  (the original's Radix trigger does not open on that key here; the menus are `parts/radix/dropdown-menu.ts`'s), Space on
  the lock.

The largest groups of the 681, counted by the control a row starts from: the main menu (170, mostly the language list's
popovers and dialogs this port does not have), the Rectangle and Arrow panels' popover controls (58 and 53), taps on
phones (154, unchanged: the phone toolbar convert leaves out), Sticky note (20), Text (20), Library (18 and 10 on phones), Live
collaboration (26), and the phone layout's accessibility tree and text (40).

**Proof.** `compare-panel.ts` now has 89 journeys. All 88 earlier ones: 83 exact (81 before); the long press: exact. The 5
that differ are the 5 of the last pass that were not the gestures: Export image's preview (3, `scene/export.ts` needs
crc-32), the Code font on a rectangle holding text (not a declared panel state), and the pen stroke on the phone (the
desktop layout at 390 px). Typecheck passes; unit tests: 1987, 1985 pass, 0 fail (the theme test now also checks the
class on an ancestor copy).

**CI on PR #770.** `radix` fails the same 10 tests on main's latest Upstream suites run (`47133255979`) and on this branch
(`47147401165`): Select 2, Dialog 2, Form 4, Toast 2. `vaul` failed once, on `9f40c150` (run `47120071396`, drawers that
stay visible after closing), and passed on the two runs since (`cc6d89f0`, `d3a8bc7d`); this branch changes no shared part,
so neither red is the branch's.

**Still missing, most important first.**

1. The phone layout (convert gaps 1 and 2 of the last pass), then the phone's tool popovers.
2. Declaring `canvas-context-menu-open` and `shape-context-menu-open` in the next convert, then the menu's items and the
   right-click (#779).
3. The save rows above that belong to missing features (Library, Sticky note, Live collaboration, lasso), and the panel
   rows that only differ under the full run's load.
4. The font list; the colour shade states (#782).

## 2026-12-03: main merged with #779, #782, #783 and #784; the context menus, shade rows, palette and Find on canvas results, and the phone toolbar

**Main and the convert.** The branch took `origin/main` at `43dc136a`: right-click steps (#779), popovers inside inserted
markup kept inside copies of their ancestors (#782), declared lists (#783) and phone copies with phone states (#784). `/`
was converted again with the same command as before (original on 4560) and this time the output was kept. Nothing earlier
was lost: every earlier declared state is recorded with the same number of changes as before (`link-open` 9,
`find-on-canvas-open` 2, `rectangle-selected` 8 and so on), no state is dropped for changing the editor container's
children, and the phone copies hold `App-bottom-bar` (the phone toolbar), `App-top-bar` and the welcome screen.

What was declared, in `lib/site/states.json` (31 states now) and the new `lib/site/lists.json`:

| Declaration | Steps | What convert recorded |
| --- | --- | --- |
| `canvas-context-menu-open` | right-click at (700, 300) | the canvas menu, in place (10 items) |
| `shape-context-menu-open` | Rectangle, a drag, right-click on its edge at (300, 525) | the element menu (20 items) and the panel |
| `rectangle-selected-background-shades` / `-stroke-shades` | after `rectangle-selected`, the picker open, Red / Blue | the row of shades in the picker's popover |
| `phone-selection-open`, `phone-freedraw-open`, `phone-shapes-open`, `phone-linear-open` | at 390x844, one tap on Selection, Draw, Rectangle, Arrow | each ToolPopover, and for the last three the compact style panel the tool shows |
| `phone-extra-tools-open`, `phone-main-menu-open` | at 390x844, a tap on More tools / the menu button | the phone dropdown and the phone main menu, in place |
| list `command-palette-results` | after `command-palette-open` | 55 rows in 6 categories, an icon and shortcut per row |
| list `find-on-canvas-results` | two texts typed, Find on canvas, "hel" typed (three hovers wait out the 350 ms debounce) | 2 rows under "Texts" |

**What the port does with them** (all in `parts/excalidraw/`, copied byte for byte into the app):

- `context-menu.ts`: the right-click (`handleCanvasContextMenu`) and `openContextMenu` choose the menu; `ContextMenu`'s items
  are the captured ones, each hidden while its predicate fails (the z-order items on a phone, the link item for more than one
  element, unlock-all without locked elements), separators shown only right after a shown item, the lock and link labels and
  the preference checks written into the captured nodes. A press closes the menu and runs the item through the engine's own
  action: paste (the system clipboard, then `pasteFromClipboard`), cut, copy, select all, the grid, snapping, arrow binding,
  midpoints, zen and view mode, stats, copy and paste styles, the four z-order moves, flip, link, duplicate, lock and delete.
  The menu is placed at the pointer as `Popover`'s `fitInViewport` places it and focused; Escape (through the deselect path,
  as `syncActionResult` clears `contextMenu`) and a press outside close it. Locked elements are found under the pointer for
  the menu (`includeLockedElements`). `actionFlip`, `actionSelectAll`, `actionStyles`, `actionElementLock`, the zen, view
  and stats toggles hold no JSX and are now vendored (`deploy/excalidraw/vendor-engine.ts`, eight more entries, 469 files).
- `hand.ts`: `AppPan`'s secondary-button session: a right press is a pan only past 5 px; released before that it is a
  right-click, and the `contextmenu` that came with the press is swallowed and the menu opens on release, as upstream.
- `properties.ts`: `ShadeList` for the Background and Stroke pickers: the shade state is on while the current colour is a
  palette colour with shades, each shade button takes its colour, title (`red - 4`) and active mark, and a press applies
  that shade through the colour action.
- `palette.ts`: `CommandPalette`'s command table (the editor's actions, its own items and excalidraw-app's), each command's
  label, category order, predicate and haystack, the `fuzzy` filter over `deburr`, the recent command first, the arrows,
  Enter, a hover and a press (`mmpick`); the rows go to the list by `mmlist` before the dialog opens.
- `search.ts`: `SearchMenu`'s `handleSearch` (lodash's debounce, as upstream), `getMatchPreview`, `getMatchedLines`, the
  canvas highlights (`appState.searchMatches`), Enter and the arrows, a press on a result, and bringing a match into view.
- `phone.ts`: `MobileToolbar`'s four `ToolPopover`s (a tap opens the popover and chooses the group's last tool, a second tap
  or a press on the canvas closes it, the button pressed and named for the tool it shows), More tools and the main menu;
  each phone state is set only while the phone copy is the one shown.
- `viewport.ts`: `AppViewport` measures only viewport UI that renders a box. The hidden phone toolbar carries
  `data-viewport-ui="bottom"` and measured as a bar as tall as the screen, so every fit (Find on canvas bringing a match
  into view) zoomed to 10 %.
- `toolbar.ts`: a tool button's icon carries no `aria-disabled`, as ToolButton renders it (the phone Text button looked
  greyed out, see gap 3).

**Known limit, Markless 0.15.** A declared list inside a state's markup keeps the rows it was first rendered with while it
stays shown (the compiler bug fixed in an unreleased Markless PR). The palette and the search dispatch their rows before
they open, so the first render is right, and dispatch again on every change, but the shown rows do not change: typing "rect"
in the palette still shows all 55 rows (Enter runs Rectangle, the selection is right), and typing "hel" in Find on canvas
shows no rows until the sidebar is closed and opened again, when both pages show the same two rows. Nothing closes and
reopens either to hide this. Journeys affected: in check, the palette's and the search's typing rows; in compare-panel,
none (with the clock frozen neither page runs the debounced search, and the palette journey compares the canvas after
Enter).

**Migrator gaps found, most important first.**

1. **Hidden layers inside ancestor copies show.** `src/convert/index.ts` `underAncestors` (#782) writes a layer inside copies
   of its ancestors so scoped rules match; the copies keep `.excalidraw` and the sidebar classes, so the old page's rules
   for the layer (`.excalidraw .app-sidebar-promo-container { display: flex }`, the tooltip wrapper, the library sidebar)
   now outrank the browser's `[hidden] { display: none }`. Six hidden layers are laid out below the fold at load: check
   counts them in the accessibility tree (most of the 52 rendered rows: the library sidebar's text, "Keep sidebar open",
   "Browse libraries"), and the two promo images (`/sidebar-comments-promo-light.jpg`,
   `/sidebar-presentation-promo-light.jpg`) are fetched and answer 404 (2 assets rows): the original never fetches them,
   so convert never copied them. A hidden layer should stay `display: none` whatever the page's rules say.
2. **Controls inside phone copies and phone states are not used.** The phone main menu's trigger kept the phone capture's
   React id (`radix-:re:`) and was not given the desktop trigger's layer, whose content is written inside the desktop copy
   (hidden below 600 px). Declaring `phone-main-menu-open` captured the menu, but its Preferences submenu and the compact
   style panel's Stroke and Background pickers inside the phone states are not captured (`docs/convert.md`: "the controls
   inside what it inserts are not used yet"): most of the 80 phone tap rows left ("tap button Rectangle, then tap button
   Stroke ... answers a mouse click but not a tap").
3. **A phone copy element takes a desktop element's binding by its signature alone.** In the phone toolbar, the Text
   button's icon (`div.ToolIcon__icon`, no text) is bound to the declared states the desktop Undo button's icon follows
   (`aria-disabled` "true" until something is drawn). `toolbar.ts` now writes the attribute ToolButton renders, but the
   binding should not be there.
4. **The phone group buttons' icons.** A ToolPopover's button shows the group's last tool (the diamond after Diamond is
   chosen); convert captured only the first tool's icon, so the port names the button right but shows the rectangle.
   Convert's switcher variants (`switcherVariants`) do this for menus.
5. **Menu items the capture did not show.** A declared state holds one snapshot, so the canvas menu has no Copy to
   clipboard as PNG/SVG (there were no elements), no unlock-all, and the element menu has no Group, Ungroup, line editor or
   text binding items. They show on the original when their predicates hold.
6. Stale stylesheet copies: each convert writes `public/assets/index-*.used-<hash>.css` and leaves the previous ones (two
   tracked and five new ones no page names were removed by hand).

**Proof.** `deploy/excalidraw/compare-panel.ts` now runs 104 journeys (15 new: the canvas and element context menus with
Toggle grid, Duplicate, Delete and Escape; the darkest red and lightest blue shades; the palette by key with "rect" and
Enter, and Dark mode clicked; Find on canvas typed and a result clicked; on the phone, Rectangle then Diamond, Arrow then
Line, Selection then a tap, More tools). Controls the port writes twice (desktop and phone) are clicked where shown.
**100 match exactly** (84 of 89 before). The pen stroke on the phone is now exact (the phone toolbar is there). The four
that differ are the old ones: Export image's preview (3, needs `scene/export.ts`) and the Code font on a rectangle holding
text (no font row in that panel). Every new journey is exact (the panel and the probes ran on `ab23af6b`, before the
one-line icon fix). Typecheck passes; unit tests: 2014, 2012 pass, 0 fail, 2 skipped (a new
`test/excalidraw-lists.test.ts` covers the palette's rows and search, the search's previews and the context menu's
separators and labels).

**Check on `/`** (original on 4560, port on 4561, same `--block` list); drawing, the long section and page load on the port
as pushed:

| Section | Before | Now |
| --- | --- | --- |
| Drawing (`--only drawing --no-cache`) | same, 0 differ | same, 0 differ |
| Widget probes (`--only probes`) | 33 | 16 (behaviour 7, a11y 6, css 2, rendered 1) |
| Everything else but load (`--no-load --no-slow-network --no-probes --no-embeds --no-psi --no-waste --no-nav-timing`) | 681 | 588 |

The 588 by dimension: behaviour 414 (490 before), a11y 66 (66), rendered 52 (43), css 16 (46), motion 16 (16), visual 10
(10), responsiveness 7 (5), assets 6 (4), i18n 1 (1). Taps on phones went from 154 to 80. Largest groups, by the control a
row starts from: the language list (138, a capture per locale), the Rectangle and Arrow panels' popover controls (54 and
53), Live collaboration (38), phone taps on Rectangle (36, the compact panel's pickers, gap 2) and Text (16), the
accessibility tree and visible text (30 and 22, mostly the hidden layers of gap 1), Sticky note (20), Text (20), Library (19
and 10 on phones), the canvas background swatches (15).

**Page load and slow network, run again for the first time since the first pass.** `--only load` measures page load, the
slow-network cells and first-click waste together:

- Page load (Lighthouse mobile, median of 5): score 55 -> 98, FCP 13.45 s -> 1.70 s, LCP 13.65 s -> 1.70 s, SI 13.66 s ->
  2.40 s, TBT 99 ms -> 117 ms, CLS 0.000 -> 0.033. The CLS is the section's one red row (beyond the 0.02 allowed); the
  layers of gap 1, laid out under the fold, are the likely cause and were not pinned down.
- Slow network: 9 of 9 cells in 6.5 min (the first pass took 115 min). Chromium and Firefox give no old first-click
  numbers in the section (`-`); `markless-migrate network` on the two pages, Chromium at Regular 3G, median of 5 cold
  loads: first painted frame 25.82 s -> 2.19 s, LCP 25.78 s -> 2.17 s, first click answered 25.93 s -> 6.01 s, downloaded
  by the answer 2313 kB -> 520 kB, JS executed by the answer 618 kB -> 138 kB. WebKit at Slow 4G: first click answered
  1.01 s -> 0.28 s.
- First-click waste (a warning, not red): 309 kB of brotli JavaScript before the first click answers, 276 kB of it never
  ran (the engine's chunks).

**Still missing, most important first.**

1. Gap 1 (hidden layers inside ancestor copies) and gap 2 (controls inside phone copies and phone states), both in convert.
2. The language list (138 rows: a capture per locale).
3. The panel popover controls on the desktop (Rectangle 54, Arrow 53) and the features this port does not have (Live
   collaboration, Library, Sticky note).
4. The palette's and the search's live rows wait on the Markless release with the list fix.
5. Export image's preview and buttons (crc-32), the font list, the menu items the captures did not show (gap 5).

## 2026-12-04: 6e89aa2d measured; the radio steal, sticky notes, the library sidebar, the share dialogs; three owner reports

**Step 1 on 6e89aa2d** (the work-in-progress commit): `npx vp build` exit 0, `guard build` exit 0, `tsc --noEmit` exit 0, unit
tests (`node --test test/*.test.ts`) 2022: 2020 pass, 0 fail, 2 skipped. Nothing was red.

**Check on `/`** (original on 4560, port on 4561, the same `--block` list; `plan` was run again in this worktree, which convert
needs for `.migrate/inventory.json`):

| Section | Previous round | 6e89aa2d | 10f1f466 | e7fe4303 |
| --- | --- | --- | --- | --- |
| Drawing (`--only drawing --no-cache`) | same, 0 differ | same, 0 differ | | |
| Long section (`--no-load ... --no-nav-timing`) | 588 | 530 | 448 | 454 |
| Widget probes (`--only probes`) | 16 | | 13 (a11y 6, behaviour 4, css 2, rendered 1) | |
| Page load (`--only load`) | CLS 0.033 red | | CLS 0.033 red, the one row | |
| compare-panel | 100 of 104 | | 97 of 109 (see below) | |

The long section by dimension: 6e89aa2d behaviour 437, a11y 51, motion 16, visual 10, responsiveness 7, css 4, assets 4, i18n 1
(phone taps 58); 10f1f466 behaviour 330, a11y 76, motion 16, visual 10, responsiveness 7, css 4, assets 4, i18n 1 (taps 59); e7fe4303
behaviour 342, a11y 88, visual 10, responsiveness 7, assets 4, css 2, motion 1, i18n 0 (taps 59). The total stops falling at
e7fe4303 because journeys that used to fail on their first step (Live collaboration, Library, Sticky note) now reach later steps
the port does not have yet (Start session, 20 rows). The 544 of the brief was not reproduced: 6e89aa2d measured 530.

Page load on 10f1f466 (Lighthouse mobile, median of 5): score 54 -> 97, FCP 13.48 s -> 1.72 s, LCP 13.76 s -> 1.72 s, SI 13.76 s ->
2.31 s, TBT 125 ms -> 142 ms, CLS 0.000 -> 0.033 (red). Slow network: 9 of 9 cells; first-click waste 312 kB brotli before the first
click answers, 278 kB of it never ran (a warning).

compare-panel on 10f1f466: 109 journeys, 97 exact. Five are the new Sticky note journeys, which that build did not have. Six were
the script's own fault: its opacity, Preferences and canvas background helpers took the first matching control, and since the
reconvert the page holds hidden phone copies of them; with the helpers picking the shown control (as `press` does) all six are
exact again on 10f1f466. The one left is the Code font on a rectangle holding text, as before. Export image's preview journeys
are exact now.

**Fixed in the port, largest group first.**

- *The panel's radio groups (Rectangle then Stroke, 27; Arrow then an arrowhead, 32 of 54).* The hidden phone popover of the compact
  panel holds radios with the same names as the desktop panel's, so they are one radio group. `isLive` (state.ts) took a phone layer
  whose trigger is not on the page (the phone Stroke button has no `data-mm-key`) for shown, so `showProperties` checked the hidden
  copy and the shown panel lost its checked option. A layer with no trigger on the page is live only while open.
- *The language list (137 -> 94 -> 105).* The interactive canvas's fallback text ("Drawing canvas") is InteractiveCanvas's, a memo
  that renders again only when its `areEqual` says so; the port translated it at once. The language part leaves canvas text alone
  and `render.ts` writes `t("labels.drawingCanvas")` when the interactive layer is drawn. The palette swatches' labels are composed
  as PickerColorList composes them (`t("colors.<name>")`, then the hex and hotkey). InitializeApp's `setLanguage` runs for English
  too, so `<html dir="ltr">` is set at start as on the original (the i18n row). Still open: the share dialog's header, the Library
  link's per-load token, the shade row's "no shades" text, and the save landing later after a language change (12 rows on Hand).
- *The colour popovers' focus (about 30).* Picker focuses the chosen swatch (PickerColorList) or shade (ShadeList) once its section
  is known, and leaves a custom colour's picker focused; the port focused the dialog. `focusPicker` does the same after the
  popover renders.
- *Escape on Excalidraw's dropdown menus.* DropdownMenuContent stops Escape in the capture phase: only the menu closes and the
  focus it held falls to the body. The port let it through to the deselect action (the chosen tool was dropped) and left focus on
  the trigger.
- *ColorInput* keeps what it read, lowercased and trimmed.
- *Sticky note (21).* The tool (its button and N), `createGenericElementOnPointerDown`'s sticky note colours, the proportional drag
  (Shift frees it), the release (a click places the default 250 px square centred on the pointer, a drag at least one line of the
  current font), the label edited with `getStickyNoteLayout` fitting the note, its hints, and its corner resized in proportion.
  Three declared states hold its panels (`stickynote-label-editing`, `empty-stickynote-selected`, `stickynote-selected`). Five new
  compare-panel journeys, all exact.
- *Library (30) and Live collaboration (38).* Declared `library-open`, `collab-open` and `share-open`. `dialogs.ts`: SidebarTrigger
  toggles the default sidebar on its library tab; the sidebar's close, dock ("Keep sidebar open", which also hides the Library
  button as LayerUI does), Escape and outside press (Sidebar's own rules), its tabs (the promo tabs' panels are the layers their
  triggers key); the share dialog from the welcome screen and the main menu (collaboration only) and from the top bar's collab
  button (with Export to Link), focused as Dialog focuses, closed by Escape or the backdrop. Opening it saves, as excalidraw-app's
  re-render reaches App's onChange.
- *Motion (16 -> 1).* `<html>`'s overscroll-behavior: React's pointerleave does not fire into a portal the editor renders, so the
  pointer entering a modal is not leaving the editor.

**Owner reports, fixed in 195686c2.**

1. *The welcome screen flashed after a delete.* Deleting clears the selection, which turns off the declared `rectangle-selected`
   state; Markless renders the page's arm without it again, and that arm holds the welcome screen as convert captured it, shown.
   The part wrote the welcome screen's look only from `showTool` on the editor's next frame, so the captured, visible welcome screen
   was painted for two frames (with Backspace or Delete, with one element or more; choosing a tool did it too). `followWelcome`
   writes it as Markless inserts it (a MutationObserver on the editor, which runs before the frame paints), and `showWelcome` is
   App's `renderWelcomeScreen` (loaded, `showWelcomeScreen`, the preferred selection tool, no zen mode, no element ever drawn:
   deleted elements count, which is why the original does not bring it back after the last element is deleted).
2. *The context menu jumped.* Same cause: Markless inserts the declared menu with the `top`/`left` it was captured at (700, 300) and
   `showContextMenu` placed it on the next frame. `followContextMenu` writes its items, place and focus as it is inserted.
3. *The top-right controls.* The share button and the sidebar toggle did nothing on 6ae8abd5 (confirmed there); they open the share
   dialog and the Library sidebar from e7fe4303. Check had both red: `click button "Live collaboration..." #2` (behaviour: "appears:
   (nothing)") and `press Enter on button "Live collaboration..." #2` (a11y), `click button "Library"` and `press Enter on button
   "Library"`. "Try Excalidraw+" is the same `<a class="plus-banner" target="_blank">` on both pages, and on a local build of 6ae8abd5
   it opens the same URL in a new tab by click, tap, Enter and at 1440 px, as the original does; check has no row for it. It could
   not be reproduced here.

compare-panel now records, for every painted frame, whether the welcome screen shows and where the context menu is, and compares
the sequences ("frames"); four delete journeys and a right-click away from the captured place were added. On 6ae8abd5 all five show
"frames differ"; on the fixed build "frames same". `test/excalidraw-first-frame.test.ts` covers both observers and the welcome rule.

**Migrator gaps, by rows on e7fe4303.**

1. **Phone layouts (59 taps).** `src/convert/declared-states.ts` (`DeclaredState`, the capture of phone states): a phone state
   cannot continue from another or open a popover first, so the compact panel's shade row is never captured at phone width
   (`tap button "Rectangle", then tap button "Stroke", then tap` a colour: 28). The rest are the duplicates another worker is
   fixing in `src/convert`: the phone main menu writes "Canvas background" twice and lacks the language select (7), the phone font
   picker trigger and Stroke button carry no `data-mm-key` (5 and the radio steal worked around above).
2. **Popovers inside ancestor copies are outside their trigger's region (about 50: Arrow then an arrowhead, Rectangle then Stroke or
   Background).** `src/convert/index.ts` `underAncestors` writes a popover that mounted inside inserted markup at the end of the
   body, in copies of its ancestors that drop `role` and `aria-*`; the accessibility tree has it outside "Selected shape actions"
   and outside its trigger's `group`, so check reads "the port does not change region".
3. **A class on an element both widths share is never written per width (the CLS row).** `src/convert/viewport-copies.ts`
   `viewportDiff` ("a difference of attributes, classes or text alone is never one"): the phone capture's root has
   `excalidraw--mobile` and `excalidraw--mobile-toolbar`, the desktop's does not, so the part sets them after first paint and the
   phone top bar and welcome screen shift (0.0179 + 0.0153 = 0.033).
4. **Nodes the old page's script appends to the body on hover are not captured (tooltips).** Excalidraw's single `.excalidraw-tooltip`
   is created on pointerenter (`Tooltip.tsx` `getTooltipDiv`); the port has no node to show ("Keep sidebar open" rows, 2).
5. **What a control's own input reveals inside inserted markup is not captured:** ColorInput's `role="alert"` "Not a valid color"
   appears only after typing (1 row).

**Still to do in the port:** Live collaboration's Start session (room link, username, QR code, Stop session, the laser pointer: 20
rows), the font picker's second press, search and choice (10 + 2), the language rows above, the canvas background's undo/redo look
(13), Export to Link's error (4), the remaining save-timing rows.

## 2026-12-04, second round: owner reports (welcome screen on reload, font picker, minimap), the popovers' second press

**Correction to the round above.** compare-panel on 10f1f466 was 95 of 109 exact, not 97: besides the six journeys the script's
own helpers broke and the five Sticky note journeys that build lacked, the two Export image journeys still differ in the preview
(400 px, and no preview with a rectangle), as before: `scene/export.ts` reaches `crc-32`, whose guarded `Buffer` Markless's browser
build rejects (`MARKLESS_NODE_IN_BROWSER`). The earlier filter looked only at the static and interactive canvases.

**Main.** #788 merged into main during this round; #789 and #790 had not. The merge, the reconvert and the removal of the part
workarounds they replace (the phone duplicate hiding, the live-radio writing in `isLive`) wait for all three, so nothing was
re-measured with check in this round; compare-panel journeys were run per change on a dev build.

**Owner: the welcome screen after a refresh (pushed alone, f18f7da4).** With a scene saved, every reload of the port painted the
welcome screen until the part hid it: the page's markup ships it shown, and the part decided only once the engine chunk had loaded
(30 to 110 ms locally on every browser and width tried; longer on a slow network). It never stayed in any browser or width tried
here, which the owner's report says it did. Fixed at the cause: whether a scene was drawn is now page state the welcome screen's
arms read (`scene-drawn` and `phone-scene-drawn`, declared states reached by drawing a rectangle and pressing outside it, so convert
writes `&& !dsN` into both arms), set by the part from browser storage as soon as its first code runs (`welcomeBeforeStart`, before
the engine loads) and from App's own rule after (`showWelcome`). No render of the arm can show it wrongly any more, so the
welcome-screen MutationObserver of the last round is removed. compare-panel journeys: a reload with a rectangle, with a text, on a
phone; undo and redo; each tool in turn; Help opened and closed; the Library sidebar opened and closed; the three delete journeys.
After the first paint every one is "frames same". The reloads still differ in their first frames: from the first paint until the
page's script runs, the server's markup shows the welcome screen (see gap 1 below). The same commit carried a `node_modules` link
by mistake (`.gitignore`'s `node_modules/` matches a directory, not a link); 2b2721b3 removed it.

**The answer on the observers.** The welcome screen: yes, the value can be Markless state the arm reads; done as above, the observer
is gone. The context menu: no. Its place is a number pair the part computes from the pointer, and a declared state is a boolean;
convert writes the captured `top` and `left` as literals in the menu's markup, so the arm is inserted at the captured place and the
part must write the place after Markless inserts it. `followContextMenu` stays (gap 2 below).

**Owner: the font picker.** The list is driven by the original's code: useFontCatalog's lists (the scene's fonts, then ours in their
order, deprecated fonts only when chosen, private ones never), FontPickerList's selected and hovered rows, the hover preview through
actionChangeFontFamily's own perform (copied whole: the chosen family, the hovered one without a history entry, and resetAll taking a
preview back to the elements cached when the picker opened), leaving the list, Escape, the arrows, Enter, Shift+F and Quick search.
compare-panel: hover Nunito, hover then leave, click Nunito, Lilita One and Excalifont, ArrowDown twice and Enter, "lil" and Enter, all
exact on both canvases (every font draws in its own face, not a fallback), and a saved scene in Virgil, Helvetica and Cascadia
reloaded is exact too. The stored elements differ only in `versionNonce` (the engine's own seeded generator draws a different number
of times around the picker; versions and geometry are equal). What does not match: the rows are the ones convert captured, so a font
cannot move into "In this scene" (with Comic Shanns in the scene the original lists it under "In this scene"; the port marks it
selected where the capture put it, under "Available fonts"), and "No fonts found" is not on the page (gaps 3 and 4).

**Popovers pressed again.** A second press on Stroke, Background, the font picker or any panel popover's trigger now closes it, as
on the original. Radix's popover part finds the open popover by the trigger's `aria-controls`, and convert left that naming the
original's id while it renamed the content's (gap 5); the Excalidraw part closes it first, with PropertiesPopover's focus rule.

**Owner: the minimap.** Excalidraw's own `MinimapController` and `minimap-shared` (vendored, with `AppStateObserver`, App's
`onStateChange`, flushed after each frame's writes as componentDidUpdate flushes it) run on the box the page shows; the controller
is given the captured canvas instead of making one. It renders on the main thread: the worker chunk imports through the page's
import map, which a module worker does not have (gap 6). The button, the context menu's Minimap and the palette's command toggle
`minimapEnabled` and the page's toggle together. compare-panel compares the minimap box as it shows (the original's draws in a
worker): open, panned by the wheel, dragged inside, and opened from the context menu in dark mode: 0 pixels each, the drag ending at
the same scroll.

**Sweep of what opens empty.** The Stats panel (Alt+/) shows on the original and not at all on the port (no declared state holds
it); Export image's preview stays a 20 px canvas (the Markless block above).

**Migrator gaps found in this round.**

1. **A first paint the original decides from browser storage.** `src/convert` has an inline-script mechanism only for the theme
   and late fonts: a declared state cannot start from what a first script reads from storage, so a reload with a saved scene paints
   the server's welcome screen until the page's script runs (three compare-panel reload journeys).
2. **A declared state holds booleans, not values.** A popup placed at the pointer (the context menu's `top`/`left`) is written with
   the captured place as literals; the part has to move it after each insertion.
3. **A declared list inside a popover layer is not written.** `font-picker-results` (container `.dropdown-menu.fonts`): "its
   container is not on the converted page", since convert looks for a list's container only on the page as loaded, in a declared
   state's inserted markup or in a dialog added to the body, not in a layer written inside ancestor copies. Even written, Markless
   0.15 renders a grouped list in a state's markup once per opening; 0.16 is not published.
4. **A list's empty placeholder** (ScrollableList's `<div class="empty">No fonts found</div>` inside the container) has no place in
   a declared list.
5. **A trigger in inserted markup keeps the capture's `aria-controls`** while its popover's id is renamed in the layer
   (`src/convert/layer-ids.ts`), so a library part that finds the popover by that id misses it.
6. **Module workers and the import map.** The build's chunks import through the page's import map (`@markless/c/...`); a module
   worker started from such a chunk (Excalidraw's minimap and font-subsetting workers) cannot resolve them.

**Still to do:** the merge of #789 and #790, the reconvert and every check section; the sidebar's promo tabs and their images (two
declared states added, `library-comments-open` and `library-presentation-open`, so convert sees the images load); the Library
panel (its menu in each situation, adding the selection, items, insert by click and drag, persistence); Live collaboration's
session; the Stats panel; the language and save-timing rows.

**Owner: the sidebar's promo tabs (7122c09d).** Each tab of the default sidebar is now a declared state of its own
(`library-open`, and new: `library-comments-open`, `library-presentation-open`); the part shows the one `openSidebar.tab` names.
Their images are named only by an inline style's CSS variable (`--image-source: url(/sidebar-comments-promo-light.jpg)`) and load
only once a tab shows, so convert copied none of them (gap 7); `deploy/excalidraw/copy-state-assets.ts` copies the four (light and
dark) byte for byte from the original's build, run after convert. All four tabs are now pixel-identical to the original's, with no
request on the page failing on either side. Declared for the next steps, and captured: `stats-open` (the Stats panel, from the canvas
menu), `library-with-selection` and `library-item-added` (the Library panel with a shape selected, and after the element menu's Add
to library).

**Does check report a missing image inside a tab panel? No.** In `src/check/journeys.ts` `openSession`, a step's `requests` keep
only documents and fetch/xhr requests (`appRequest`), so an image is never among them, and the console handler drops "Failed to load
resource" errors on the premise that the assets check reports them; the assets check looks at the page as loaded only. So the promo
images answering 404 on the port at the tab-click steps (`click button "Library", then click tab #2`, `#3`) gave no row at all on
e7fe4303. Gap 8: each step should record the app-origin subresources it made the page load that failed (a status of 400 or more, or
`requestfailed`) and compare them with the original's.

7. **Assets a declared state loads through a CSS variable are not copied** (convert copies what the original loaded during the page's
   capture).
8. **A failed subresource load during a step is reported nowhere** (above).

**Live collaboration's session is not declared.** Capturing Start session would have convert's browser open a room on
excalidraw.com's collaboration server and write the scene to its Firebase store (convert has no `--block`); that is a write to a
third party's service and was not done without the owner's say.

## 2026-12-04: owner report from an iPhone: the phone's More tools menu shown twice and frozen (0b019f48)

**Reproduced** at 390x844 with touch (Chromium with `isMobile`; WebKit with touch): one tap on More tools opened two identical
menus at the same place. One was the declared state `phone-extra-tools-open`, which the phone part turned on; the other was the
trigger's own layer (`mm-712ef1e9-1`, captured with the trigger since #787), which the Radix dropdown part opened from the same tap.
A tapped item chose its tool and closed the declared copy; the layer copy stayed open on top. (Playwright's WebKit has no mobile
mode, and there the original's menu does not open on a tap at all, so WebKit is compared on the port alone: it now behaves as
Chromium.)

**Fixed without hiding anything.** The phone part no longer drives the menu: ExtraToolsDropdown's `onToggle` (openMenu and openPopup
cleared) is all it does, and the menu is the trigger's layer alone, which the dropdown part opens, closes on an outside tap and on
Escape. A tool chosen from a dropdown closes it (DropdownMenu's item `onSelect`), since the editor answers the tap before the dropdown
part sees it. The phone main menu had the same fault (two copies, Help left both open) and the same fix: its driver in the phone part
is gone, `followMainMenu` follows its trigger. The declarations `phone-extra-tools-open` and `phone-main-menu-open` were removed, so
the reconvert writes each menu once per layout (More tools: 3 copies of its markup -> 2, the desktop's and the phone's; the main
menu: 4 -> 2).

Every More tools item now does what the original's does on the phone: Insert image opens the file picker on both (blocked until
Markless 0.16), Sticky note, Frame tool, Web Embed, Draw to shape, Laser pointer and Bucket fill choose their tool (Tools.tsx's keys F,
K and B too), Wireframe to code chooses `magicframe`, and the menu closes. Text to diagram and Mermaid to Excalidraw open the TTD
dialog on the original, which is not ported: the menu closes and nothing is chosen (the Mermaid item carries the embeddable test id
in the original's markup; the port answers it by its label, not by that id). What the newly chosen tools draw is not ported.

**Does the reconvert on #789 remove the second copy? No.** Convert run from #789's branch (7427c7c6) on this site still wrote three
copies of More tools and four of the main menu: #789 merges what a phone toggle and declared states insert in one place, and here the
second copy was a declared state's markup beside a trigger's layer. It does halve the tool group popovers (8 copies -> 4, the lasso
button 3 -> 2), the Selection popover the phone part has been hiding.

**Sweep of every phone popover and menu (touch, after the fix):**

| Popover or menu | Copies shown | Items |
| --- | --- | --- |
| More tools | 1 (was 2) | choose and close (was: dead, menu stuck) |
| Main menu | 1 (was 2) | Help opens it and closes the menu (was: both stayed); the Preferences submenu does not open (its layer holds no submenu: convert never reached it) |
| Selection group popover | 1, but 2 for one frame on opening | choose |
| Shapes, Linear, Freedraw group popovers | 1 | choose |
| Compact panel: Arrow type | 1 | choose |
| Compact panel: Background (tool chosen) | 1 | choose |
| Compact panel: Stroke | none opens | dead: the phone Stroke button has no `data-mm-key` (the convert defect another worker fixes) |
| Compact panel for a drawn, selected rectangle: Background, Stroke | none opens | dead: no phone state captures a selected shape's panel |

A popover also flashed for one frame on the phone after a tool key or a drawing. Two causes: each tool group's declared state held
the popover and the compact panel together, and was on whenever the group's tool was; now three more phone states hold the panel with
the popover closed (`phone-shapes-panel`, `phone-linear-panel`, `phone-freedraw-panel`: the group's button tapped twice), so a
popover shows only while open. And the Selection group's: on the phone page the Selection button's one toggle state means both "the
selection tool is chosen" (the welcome screen's arm reads it) and "its popover is open" (one tap does both on the original), so its arm
holds the popover whenever the selection tool is on and the part hides it a frame later (gap 9).

compare-panel's frame record now counts the menus and popovers shown in each frame (a doubled menu counts two), and touch journeys
cover each phone popover and menu: More tools opened, an item chosen and a note placed, Frame tool, closed by a tap on the canvas and
by Escape; the main menu's Help and Escape; the Selection and Draw popovers; a rectangle's Background and Stroke pickers; an arrow's
Arrow type. All match but the Selection popover's opening frame, the rectangle's pickers (above) and the frames of gap 9.

9. **A phone toggle whose one tap does two things on the original** (chooses the tool and opens its popover) gets one state that
   both the welcome screen and the popover read, so the popover cannot be off while the tool is on.

## 2026-12-04: round 3 begins: #789, line point editing (owner report), edits of existing elements, Markless 0.16, files, the original's inventory

**Main.** Merged origin/main with #789 and reconverted (bc3aefe1): the phone tool group popovers are written once (8 copies -> 4).
#789 does not replace the Selection popover's hiding in `phone.ts`: without it a popover shows on load (its toggle still opens it with
the tool chosen, gap 9), so it stays. #790 to #794 had not merged when this section was written; the isLive radio workaround waits on #790.

**Owner report: a multi-point arrow or line could not be bent.** Reproduced with real pointer input on both sides (three clicks with
the arrow tool, Escape, the middle point dragged down 130 px): the original moves the point, the port moved the whole arrow. Cause: the
port's selection tool (`parts/excalidraw/selection.ts`) was written without the original's line half. App's pointer down hands a
selected line to `LinearElementEditor.handlePointerDown` before any hit test; the port never did, so the press on a point handle was a
press on a selected element, and the drag moved it. Fix (d146fa7a), each from the original's code path:

- pointer down: `LinearElementEditor.handlePointerDown` (points, segment midpoints, the label), then the arrow's focus points
  (`handleFocusPointPointerDown`); an Alt-click that adds a point in the line editor ends the press, as `handleCanvasPointerDown` returns
- pointer move: an elbow arrow's segment (`moveFixedSegment`), a focus point, the label (`AppArrowText.maybeDragLabel`, vendored), a
  midpoint drag that adds a point (`addMidpoint`), the pressed points (`handlePointDragging`)
- pointer up: `handlePointerUp` and `actionFinalize` with the event (binding, polygons); in the line editor the editor state
  `handlePointerUp` leaves is set in the finalize's own update, so the drag is one undo step (it was two: undo only switched the editor)
- hover: `handleHoverSelectedLinearElement` (point, midpoint, label, focus point; the cursor), and the line editor's
  `handlePointerMoveInEditMode`
- double-click and Enter (Cmd/Ctrl for arrows) toggle the line editor; double-click deletes an elbow arrow's fixed segment; Delete in
  the line editor deletes its selected points (`actionDeleteSelected`'s line branch)

**Why the drawing journeys missed it.** Every drawing journey drew new elements and compared them; none pressed a handle of an element
already on the canvas. compare-panel now has a journey for each edit of an existing element, each compared after the edit, after undo
and after redo (one journey, three checkpoints).

**The sweep of edits of existing elements** (33 journeys, each with undo and redo): resize from a corner, with Shift, with Alt, an edge;
rotation, with Shift; moves, with Shift, by arrow keys; Alt-drag duplicate (a shape and a group); points and midpoints on lines and arrows,
Shift-locked angle; the line editor by double-click, Enter, Cmd+Enter, its Alt-click and Delete; arrows bound to shapes, an endpoint
dragged onto a shape, a bound shape moved; elbow arrows between shapes, a shape moved, a segment dragged; a label and a text edited by a
click at the caret, by double-click; a group entered by double-click; three shapes resized and rotated together. What differed on the
preview build, and the fix (d146fa7a, afbd9445):

| Differed | Cause | Fix |
| --- | --- | --- |
| point and midpoint drags, line editor | no line half (above) | the original's path |
| Alt-drag duplicate | never ported | `duplicateDraggedSelection`: originals put back, duplicates dragged and selected |
| Alt-drag of a group | duplicates selected before the scene held them | select after `replaceAllElements`, as React runs the updater |
| a click on a selected label or text | the click-to-edit rule of pointer up not ported; editing selected all | the rule, with the caret where the press was (`caretPositionFromPoint` on the editor) |
| arrow keys | not ported | `onKeyDown`'s arrow keys and `onKeyUp`'s rebinding |
| a bound endpoint drawn hovered after an arrow was drawn | the port refreshed the hover after every release | only where the original's pointer up reaches `refreshHover` (not after a line, arrow, stroke or text) |

All 33 now match at all three checkpoints.

**compare-panel** runs one browser per side, both sides of a journey at once and journeys in parallel (`PARALLEL`, default 4; the
clipboard ones one at a time): the 176 journeys took 3 minutes 23 seconds (one journey a minute before). A journey may hold checkpoints;
stored element differences now count (version counters aside), and the interactive canvases that differ are kept.

**Markless 0.16** (ab60ce16): core, router, analyzer and typescript-plugin moved to ^0.16.0; the doctor passes; the panel's results are
the same before and after. The command palette's rows now filter live as one types (the 0.15 limit is gone).

**Files** (3434da53), through the original's own data modules, vendored (`exportCanvas`, `exportScene`, `saveAsJSON`, `loadFromJSON`,
browser-fs-access): the Export image dialog's settings, preview and PNG, SVG and clipboard buttons; Save to file, Cmd/Ctrl+S (to the
active file) and Cmd/Ctrl+Shift+S; Open from the menu, the welcome screen and Cmd/Ctrl+O. The panel removes the File System Access API
on both sides (so both download and open through a file input), keeps each side's downloads and compares them (a PNG by its pixels, a
saved scene by its elements), and gives file choosers `deploy/excalidraw/fixtures/scene.excalidraw` (saved from the original). 10 of the
11 file journeys match; the menu Open's frames differ (the original's menu leaves for one frame while its file input opens).
Image insert is not unblocked by 0.16: image elements (files, the image cache, crop) are not ported.

**Migrator gaps added this round.**

10. **Fonts the old page adds through `document.fonts`** (Excalidraw registers Excalifont with `FontFace`) are not in the converted
    stylesheets: `markLateFontCandidates` and `fontPreloadsInFirstScreen` in `src/convert/fonts.ts` visit only `CSSFontFaceRule`s, so the
    first paint draws the welcome heading in a fallback and it shifts when a part registers the face.
11. **Markless 0.16's `storage()`** seeds state from localStorage before first paint: gap 1 (the welcome screen painted for a frame
    on a reload with a saved scene, 4 journeys) needs convert to declare the scene-drawn state as `storage`-backed, not as a declared state.
12. **The export dialog's file name field** (`ProjectName`'s input) is not in the captured markup; **the overwrite confirmation** that
    the menu's Open asks with something drawn (`openConfirmModal`) is not captured (the port opens only onto an empty canvas from the menu).
13. **The context menu by selection kind**: one declared state per menu type holds the rectangle's items; an arrow's Edit arrow, a
    line's Edit line, a text's Copy to clipboard as text and Wrap text in a container, Group for several shapes, Ungroup for a group are
    not in it (each needs a declared state of its own).

### The original's inventory, run on both sides

`deploy/excalidraw/inventory.ts` lists the original's interactions from its own inventory: every help dialog row (82), every command
palette entry with and without a selection (79), the context menu for the canvas and nine kinds of selection with each item, the tools,
the gestures App handles (wheel, pinch, pastes, drops, files, double-clicks, modifier drags), and its action registry (101, each mapped
to the row that runs it or why none does). compare-panel generates a journey for each row it can run from the data (a starting scene,
then the keys, the palette entry or the menu item, then what follows; each also undone and redone); `deploy/excalidraw/inventory-table.ts`
makes the table below from the panel's logs.

Total 270, covered 203, same 150, differ 53, not run 67:
- 37: no journey yet
- 7: image elements are not ported (no image cache, crop or files in the scene)
- 7: opens an external site or a third-party service (blocked in the check)
- 3: writes an image to the system clipboard, which the check cannot read back on both sides alike
- 3: the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com)
- 2: writes a link to the system clipboard
- 2: writes to the system clipboard, read back unlike on both sides
- 2: live collaboration writes to excalidraw.com and Firebase (blocked in the check, not captured)
- 2: embeddables load third-party pages
- 1: frames are not ported
- 1: calls oss-ai.excalidraw.com

Action registry: 101 actions, 90 run by a row or journey above, 11 not run (each with its reason in deploy/excalidraw/inventory.ts).

**What differs, by cause, largest first** (53 rows):

1. Undo after an app state change (view mode, lock, the line editor entered from the menu, Unlock, text auto-resize, the font picker,
   Find, wrap in a container, bucket fill, Export image from the palette): the port's undo takes back the element drawn before, the
   original's takes back the change or nothing (about 10 rows).
2. The context menu as the next key arrives (each kind's menu opened, then undo): the frames differ in when the menu goes (9 rows).
3. Frames are not ported: the Frame tool and Wrap selection in frame (by W, the palette and the menu) (5 rows).
4. Pickers opened by keys or the palette (S, G, Change stroke color, Change background color, Canvas background) do not open (5 rows).
5. Group and Ungroup from the context menu and Cmd+Shift+G (3 rows); Lock twice by key and the locked kind's menu (3 rows).
6. Not ported: the eyedropper (I, Shift+S, Shift+G), flowcharts (Cmd+Arrow, Alt+Arrow), PgUp/PgDn (7 rows).
7. Flip of an arrow, Select all's selection outline, Zoom to selection from the palette, cut and paste, laser, lasso, the phone's
   Selection popover frame (gap 9), the menu Open's frames (about 10 rows).

<details><summary>The inventory table (270 rows)</summary>

| Source | Interaction | Journey | Same as original | Left out because / what differs |
| --- | --- | --- | --- | --- |
| help | Hand (panning tool) (h) | yes | yes |  |
| help | Selection (v) | yes | yes |  |
| help | Selection (1) | yes | yes |  |
| help | Rectangle (r) | yes | yes |  |
| help | Rectangle (2) | yes | yes |  |
| help | Diamond (d) | yes | yes |  |
| help | Diamond (3) | yes | yes |  |
| help | Ellipse (o) | yes | yes |  |
| help | Ellipse (4) | yes | yes |  |
| help | Arrow (a) | yes | yes |  |
| help | Arrow (5) | yes | yes |  |
| help | Line (l) | yes | yes |  |
| help | Line (6) | yes | yes |  |
| help | Draw (p) | yes | yes |  |
| help | Draw (7) | yes | yes |  |
| help | Text (t) | yes | yes |  |
| help | Text (8) | yes | yes |  |
| help | Sticky note (n) | yes | yes |  |
| help | Insert image (9) | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| help | Eraser (e) | yes | yes |  |
| help | Eraser (0) | yes | yes |  |
| help | Frame tool (f) | yes | no | static 1314 / 0 / 1314; interactive 1222 / 0 / 1222; stored elements differs (1 elements -> 0) / same / differs (1 elements -> 0) |
| help | Laser pointer (k) | yes | no | frames differ (original: welcome shown -> welcome hidden; port: welcome hidden) |
| help | Bucket fill (b) | yes | no | static 40959 / 1414 / 40959; interactive 0 / 1472 / 1472; stored elements differs (2 elements -> 1) / differs (1 elements -> 0) / differs (2 elements -> 1) |
| help | Pick color from canvas (I) | yes | no | interactive 1472 / 0 / 1472; stored elements differs (#0 backgroundColor "#ffffff"->"transparent") / same / differs (#0 backgroundColor "#ffffff"->"transparent" |
| help | Pick color from canvas (Shift+S) | yes | no | static 1414 / 0 / 1414; interactive 1472 / 0 / 1472; stored elements differs (#0 strokeColor "#ffffff"->"#1e1e1e") / same / differs (#0 strokeColor "#ffffff"->" |
| help | Pick color from canvas (Shift+G) | yes | no | interactive 1472 / 0 / 1472; stored elements differs (#0 backgroundColor "#ffffff"->"transparent") / same / differs (#0 backgroundColor "#ffffff"->"transparent" |
| help | Edit line/arrow points (Cmd+Enter) | yes | yes |  |
| help | Edit text / add label (Enter) | yes | yes |  |
| help | Add new line (text editor) (Enter) | no | - | no journey yet (text tool, two lines with Enter) |
| help | Add new line (text editor) (Shift+Enter) | no | - | no journey yet (text tool, two lines with Shift+Enter) |
| help | Finish editing (text editor) (Esc) | yes | yes |  |
| help | Finish editing (text editor) (Cmd+Enter) | no | - | no journey yet (text tool, finished with Cmd/Ctrl+Enter) |
| help | Curved arrow (A click click click) | yes | yes |  |
| help | Curved line (L click click click) | yes | yes |  |
| help | Crop image (double-click or Enter) | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| help | Finish image cropping (Enter or Esc) | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| help | Keep selected tool active after drawing (Q) | no | - | no journey yet (Q, rectangle tool, two rectangles) |
| help | Prevent arrow binding (Cmd) | no | - | no journey yet (arrow drawn into a rectangle with Cmd/Ctrl held, not bound) |
| help | Add / Update link for a selected shape (Cmd+K) | yes | yes |  |
| help | Toggle shape type (Tab) | yes | yes |  |
| help | Toggle shape type (Shift+Tab) | yes | yes |  |
| help | Zoom in (Cmd+) | yes | yes |  |
| help | Zoom out (Cmd-) | yes | yes |  |
| help | Reset zoom (Cmd+0) | yes | yes |  |
| help | Zoom to fit all elements (Shift+1) | yes | yes |  |
| help | Zoom to selection (Shift+2) | yes | yes |  |
| help | Move page up/down (PgUp/PgDn) | yes | no | static 1414 / 0 / 1414; interactive 1472 / 0 / 1472 |
| help | Move page left/right (Shift+PgUp/PgDn) | yes | no | static 1414 / 0 / 1414; interactive 1472 / 0 / 1472 |
| help | Zen mode (Alt+Z) | yes | yes |  |
| help | Snap to objects (Alt+S) | yes | yes |  |
| help | Toggle grid (Cmd+') | yes | yes |  |
| help | View mode (Alt+R) | yes | no | static 0 / 1414 / 0; interactive 1472 / 0 / 1472; stored elements same / differs (1 elements -> 0) / same |
| help | Toggle light/dark theme (Alt+Shift+D) | yes | yes |  |
| help | Canvas & Shape properties (Alt+/) | yes | yes |  |
| help | Find on canvas (Cmd+F) | yes | no | static 0 / 143 / 0; interactive 1472 / 1472 / 1472; stored elements same / differs (2 elements -> 1) / differs (#0 boundElements [{"type":"text","id":"element1" |
| help | Command palette (Cmd+/) | yes | yes |  |
| help | Command palette (Cmd+Shift+P) | yes | yes |  |
| help | Create a flowchart from a generic element (Cmd+Arrow) | yes | no | static 1511 / 1414 / 1511; interactive 2944 / 1472 / 2944; stored elements differs (3 elements -> 1) / differs (1 elements -> 0) / differs (3 elements -> 1) |
| help | Navigate a flowchart (Alt+Arrow) | yes | no | static 1511 / 1511 / 1511; interactive 0 / 2944 / 0; stored elements differs (3 elements -> 1) / differs (3 elements -> 1) / differs (3 elements -> 1) |
| help | Move canvas (Space+drag) | no | - | no journey yet (rectangle, Space held, the canvas dragged) |
| help | Move canvas (wheel drag) | no | - | no journey yet (rectangle, the canvas dragged with the middle button) |
| help | Reset the canvas (Cmd+Delete) | yes | yes |  |
| help | Delete (Delete) | yes | yes |  |
| help | Cut (Cmd+X) | yes | no | static 1309; interactive 1472; stored elements differs (0 elements -> 1) |
| help | Copy (Cmd+C) | yes | yes |  |
| help | Paste (Cmd+V) | yes | yes |  |
| help | Paste as plaintext (Cmd+Shift+V) | no | - | no journey yet (text copied, pasted as plain text) |
| help | Select all (Cmd+A) | yes | no | interactive 1245 / 1245 / 1245 |
| help | Add element to selection (Shift+click) | no | - | no journey yet (two rectangles, the second Shift-clicked into the selection) |
| help | Deep select (Cmd+click) | no | - | no journey yet (two rectangles grouped, Cmd/Ctrl-click selects one inside) |
| help | Deep select within box, and prevent dragging (Cmd+drag) | no | - | no journey yet (two rectangles grouped, Cmd/Ctrl box-selects inside) |
| help | Copy to clipboard as PNG (Shift+Alt+C) | no | - | writes an image to the system clipboard, which the check cannot read back on both sides alike |
| help | Copy styles (Cmd+Alt+C) | no | - | no journey yet (red rectangle, styles copied and pasted onto an ellipse by keys) |
| help | Paste styles (Cmd+Alt+V) | no | - | no journey yet (red rectangle, styles copied and pasted onto an ellipse by keys) |
| help | Send to back (Cmd+Alt+[) | yes | yes |  |
| help | Bring to front (Cmd+Alt+]) | yes | yes |  |
| help | Send backward (Cmd+[) | yes | yes |  |
| help | Bring forward (Cmd+]) | yes | yes |  |
| help | Align top (Cmd+Shift+Up) | yes | yes |  |
| help | Align bottom (Cmd+Shift+Down) | yes | yes |  |
| help | Align left (Cmd+Shift+Left) | yes | yes |  |
| help | Align right (Cmd+Shift+Right) | yes | yes |  |
| help | Duplicate (Cmd+D) | yes | yes |  |
| help | Duplicate (Alt+drag) | yes | yes |  |
| help | Lock/unlock selection (Cmd+Shift+L) | yes | no | static 0 / 1414 / 0; interactive 1190 / 1472 / 1190; stored elements differs (#0 locked true->false) / differs (1 elements -> 0) / differs (#0 locked true->fals |
| help | Undo (Cmd+Z) | yes | yes |  |
| help | Redo (Cmd+Shift+Z) | yes | yes |  |
| help | Group selection (Cmd+G) | yes | yes |  |
| help | Ungroup selection (Cmd+Shift+G) | yes | no | interactive 745 / 745 / 745; stored elements differs (#0 groupIds []->["group1"], #1 groupIds []->["group1"]) / differs (#0 groupIds ["group1"]->[], #1 groupIds |
| help | Wrap or unwrap selection (W) | yes | no | static 1770 / 0 / 1770; interactive 2793 / 1002 / 2793; stored elements differs (3 elements -> 2) / same / differs (3 elements -> 2) |
| help | Toggle text auto-resizing (Alt+W) | yes | no | static 0 / 143 / 0; interactive 99 / 391 / 99; stored elements differs (#0 width 44.199981689453125->43.199981689453125, #0 autoResize false->true) / differs (1 |
| help | Flip horizontal (Shift+H) | yes | no | static 1436 / 688 / 1436; interactive 242 / 177 / 242; stored elements differs (#0 x 639.4198272000906->400, #0 points [[0,0],[-240,120]]->[[0,0],[240,120]]) /  |
| help | Flip vertical (Shift+V) | yes | no | static 1441 / 688 / 1441; interactive 242 / 177 / 242; stored elements differs (#0 y 419.4809521593154->300, #0 points [[0,0],[240,-120]]->[[0,0],[240,120]]) /  |
| help | Show stroke color picker (S) | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden; port: welcome shown -> welcome hidden) |
| help | Show background color picker (G) | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden; port: welcome shown -> welcome hidden) |
| help | Show font picker (Shift+F) | yes | no | static 0 / 143 / 0; interactive 0 / 391 / 0; stored elements same / differs (1 elements -> 0) / same; frames differ (original: welcome shown -> welcome hidden - |
| help | Decrease font size (Cmd+Shift+<) | yes | yes |  |
| help | Increase font size (Cmd+Shift+>) | yes | yes |  |
| palette | Add link | yes | yes |  |
| palette | Arrow | yes | yes |  |
| palette | Bring forward | yes | yes |  |
| palette | Bring to front | yes | yes |  |
| palette | Bucket fill | yes | yes |  |
| palette | Canvas & Shape properties | yes | yes |  |
| palette | Canvas background | yes | no | frames differ (original: welcome shown -> welcome shown, 1 popup; port: welcome shown) |
| palette | Change background color | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden; port: welcome shown -> welcome hidden) |
| palette | Change stroke color | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden; port: welcome shown -> welcome hidden) |
| palette | Clear canvas | yes | yes |  |
| palette | Copy link to object | no | - | writes a link to the system clipboard |
| palette | Copy styles | yes | yes |  |
| palette | Copy to clipboard as PNG | no | - | writes an image to the system clipboard, which the check cannot read back on both sides alike |
| palette | Copy to clipboard as SVG | no | - | writes to the system clipboard, read back unlike on both sides |
| palette | Copy | yes | yes |  |
| palette | Cut | yes | yes |  |
| palette | Dark mode | yes | yes |  |
| palette | Decrease font size | yes | yes |  |
| palette | Delete | yes | yes |  |
| palette | Diamond | yes | yes |  |
| palette | Discord chat | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Draw to shape | yes | yes |  |
| palette | Draw | yes | yes |  |
| palette | Duplicate | yes | yes |  |
| palette | Ellipse | yes | yes |  |
| palette | Eraser | yes | yes |  |
| palette | Excalidraw+ | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Export image... | yes | no | static 0 / 1414 / 0; export preview 0 / 1472; stored elements same / differs (0 elements -> 1) / same |
| palette | Export to Excalidraw+ | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Find on canvas | yes | yes |  |
| palette | Flip horizontal | yes | yes |  |
| palette | Flip vertical | yes | yes |  |
| palette | Follow us | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Frame tool | yes | yes |  |
| palette | GitHub | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Hand (panning tool) | yes | yes |  |
| palette | Increase font size | yes | yes |  |
| palette | Insert image | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| palette | Keep selected tool active after drawing | yes | yes |  |
| palette | Laser pointer | yes | yes |  |
| palette | Lasso selection | yes | no | frames differ (original: welcome shown -> welcome hidden; port: welcome shown) |
| palette | Library | yes | yes |  |
| palette | Line | yes | yes |  |
| palette | Link to object | yes | yes |  |
| palette | Live collaboration... | no | - | live collaboration writes to excalidraw.com and Firebase (blocked in the check, not captured) |
| palette | Lock | yes | yes |  |
| palette | Mermaid to Excalidraw... | no | - | the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com) |
| palette | Minimap | yes | yes |  |
| palette | Paste styles | yes | yes |  |
| palette | Rectangle | yes | yes |  |
| palette | Redo | yes | yes |  |
| palette | Reset zoom | yes | yes |  |
| palette | Save to disk | yes | yes |  |
| palette | Select all | yes | yes |  |
| palette | Selection | yes | yes |  |
| palette | Send backward | yes | yes |  |
| palette | Send to back | yes | yes |  |
| palette | Share | no | - | live collaboration writes to excalidraw.com and Firebase (blocked in the check, not captured) |
| palette | Shortcuts & help | yes | yes |  |
| palette | Sign up | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Snap to objects | yes | yes |  |
| palette | Sticky note | yes | yes |  |
| palette | Switch shape | yes | yes |  |
| palette | Text to diagram... | no | - | the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com) |
| palette | Text | yes | yes |  |
| palette | Toggle grid | yes | yes |  |
| palette | Toolbar hints | yes | yes |  |
| palette | Undo | yes | yes |  |
| palette | View mode | yes | yes |  |
| palette | Web Embed | no | - | embeddables load third-party pages |
| palette | Wrap or unwrap selection | yes | no | static 1770 / 0 / 1770; interactive 2793 / 1002 / 2793; stored elements differs (3 elements -> 2) / same / differs (3 elements -> 2) |
| palette | Wrap selection in frame | yes | no | static 1770 / 0 / 1770; interactive 2793 / 1002 / 2793; stored elements differs (3 elements -> 2) / same / differs (3 elements -> 2) |
| palette | YouTube | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Zen mode | yes | yes |  |
| palette | Zoom in | yes | yes |  |
| palette | Zoom out | yes | yes |  |
| palette | Zoom to fit all elements | yes | yes |  |
| palette | Zoom to fit in viewport | yes | yes |  |
| palette | Zoom to selection | yes | no | static 29073 / 0 / 29073; interactive 4903 / 0 / 4903 |
| context menu | canvas: the menu opened | yes | no | frames differ (original: welcome shown -> welcome shown, menu at 1000,478 -> welcome shown; port: welcome shown -> welcome shown, menu at 1000,478) |
| context menu | rectangle: the menu opened | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 520,99 -> welcome hidden; port: welcome shown -> welcome hidden -> welcome h |
| context menu | arrow: the menu opened | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 520,56 -> welcome hidden; port: welcome shown -> welcome hidden -> welcome h |
| context menu | line: the menu opened | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 520,56 -> welcome hidden; port: welcome shown -> welcome hidden -> welcome h |
| context menu | text: the menu opened | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 515,30 -> welcome hidden; port: welcome shown -> welcome hidden -> welcome h |
| context menu | freedraw: the menu opened | yes | no | interactive 0 / 0 / 1472; frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 520,99 -> welcome hidden; port: welcome shown -> w |
| context menu | two shapes: the menu opened | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 350,125 -> welcome hidden; port: welcome shown -> welcome hidden -> welcome  |
| context menu | group: the menu opened | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 350,82 -> welcome hidden; port: welcome shown -> welcome hidden -> welcome h |
| context menu | locked: the menu opened | yes | no | static 0 / 1414 / 0; interactive 1189 / 1472 / 1190; stored elements differs (#0 locked true->false) / differs (1 elements -> 0) / differs (#0 locked true->fals |
| context menu | sticky note: the menu opened | yes | no | interactive 0 / 0 / 1712; frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 600,99 -> welcome hidden; port: welcome shown -> w |
| context menu | canvas: Paste | yes | yes |  |
| context menu | canvas: Select all | yes | yes |  |
| context menu | canvas: Toggle grid | yes | yes |  |
| context menu | canvas: Snap to objects | yes | yes |  |
| context menu | canvas: Arrow binding | yes | yes |  |
| context menu | canvas: Snap to midpoints | yes | yes |  |
| context menu | canvas: Zen mode | yes | yes |  |
| context menu | canvas: View mode | yes | yes |  |
| context menu | canvas: Minimap | yes | yes |  |
| context menu | canvas: Canvas & Shape properties | yes | yes |  |
| context menu | rectangle: Cut | yes | yes |  |
| context menu | rectangle: Copy | yes | yes |  |
| context menu | rectangle: Paste | yes | yes |  |
| context menu | rectangle: Wrap selection in frame | yes | no | static 1850 / 1414 / 1850; interactive 3076 / 1472 / 3076; stored elements differs (2 elements -> 1) / differs (1 elements -> 0) / differs (2 elements -> 1) |
| context menu | rectangle: Copy styles | yes | yes |  |
| context menu | rectangle: Paste styles | yes | yes |  |
| context menu | rectangle: Add to library | yes | yes |  |
| context menu | rectangle: Send backward | yes | yes |  |
| context menu | rectangle: Bring forward | yes | yes |  |
| context menu | rectangle: Send to back | yes | yes |  |
| context menu | rectangle: Bring to front | yes | yes |  |
| context menu | rectangle: Flip horizontal | yes | yes |  |
| context menu | rectangle: Flip vertical | yes | yes |  |
| context menu | rectangle: Add link | yes | yes |  |
| context menu | rectangle: Duplicate | yes | yes |  |
| context menu | rectangle: Lock | yes | yes |  |
| context menu | rectangle: Delete | yes | yes |  |
| context menu | rectangle: Copy to clipboard as PNG | no | - | writes an image to the system clipboard, which the check cannot read back on both sides alike |
| context menu | rectangle: Copy to clipboard as SVG | no | - | writes to the system clipboard, read back unlike on both sides |
| context menu | rectangle: Copy link to object | no | - | writes a link to the system clipboard |
| context menu | arrow: Edit arrow | yes | no | static 0 / 688 / 0; interactive 353 / 177 / 351; stored elements same / differs (1 elements -> 0) / same; frames differ (original: welcome shown -> welcome hidd |
| context menu | line: Edit line | yes | no | static 0 / 623 / 0; interactive 353 / 177 / 351; stored elements same / differs (1 elements -> 0) / same; frames differ (original: welcome shown -> welcome hidd |
| context menu | text: Copy to clipboard as text | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 515,30 -> welcome hidden; port: welcome shown -> welcome hidden -> welcome h |
| context menu | text: Wrap text in a container | yes | no | static 315 / 143 / 315; interactive 812 / 391 / 812; stored elements differs (2 elements -> 1) / differs (1 elements -> 0) / differs (2 elements -> 1); frames d |
| context menu | two shapes: Group selection | yes | no | interactive 745 / 1002 / 745; stored elements differs (#0 groupIds ["group1"]->[], #1 groupIds ["group1"]->[]) / same / differs (#0 groupIds ["group1"]->[], #1  |
| context menu | group: Ungroup selection | yes | no | interactive 745 / 745 / 745; stored elements differs (#0 groupIds []->["group1"], #1 groupIds []->["group1"]) / differs (#0 groupIds ["group1"]->[], #1 groupIds |
| context menu | locked: Unlock | yes | no | static 0 / 1414 / 0; interactive 0 / 366 / 0; stored elements same / differs (1 elements -> 0) / same; frames differ (original: welcome shown -> welcome hidden  |
| context menu | frame: the menu opened | no | - | frames are not ported |
| tool | selection tool chosen by its button and used | no | - | no journey yet (selection tool, its button, used once) |
| tool | rectangle tool chosen by its button and used | no | - | no journey yet (rectangle tool, its button, used once) |
| tool | diamond tool chosen by its button and used | no | - | no journey yet (diamond tool, its button, used once) |
| tool | ellipse tool chosen by its button and used | no | - | no journey yet (ellipse tool, its button, used once) |
| tool | arrow tool chosen by its button and used | no | - | no journey yet (arrow tool, its button, used once) |
| tool | line tool chosen by its button and used | no | - | no journey yet (line tool, its button, used once) |
| tool | freedraw tool chosen by its button and used | no | - | no journey yet (freedraw tool, its button, used once) |
| tool | text tool chosen by its button and used | no | - | no journey yet (text tool, its button, used once) |
| tool | eraser tool chosen by its button and used | no | - | no journey yet (eraser tool, its button, used once) |
| tool | hand tool chosen by its button and used | no | - | no journey yet (hand tool, its button, used once) |
| tool | lasso tool chosen by its button and used | no | - | no journey yet (lasso tool, its button, used once) |
| tool | stickynote tool chosen by its button and used | no | - | no journey yet (stickynote tool, its button, used once) |
| tool | frame tool chosen by its button and used | no | - | no journey yet (frame tool, its button, used once) |
| tool | laser tool chosen by its button and used | no | - | no journey yet (laser tool, its button, used once) |
| tool | bucketfill tool chosen by its button and used | no | - | no journey yet (bucketfill tool, its button, used once) |
| tool | autoshape tool chosen by its button and used | no | - | no journey yet (autoshape tool, its button, used once) |
| tool | image tool | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| tool | Web Embed tool | no | - | embeddables load third-party pages |
| tool | Wireframe to code (magicframe) | no | - | calls oss-ai.excalidraw.com |
| tool | Text to diagram / Mermaid | no | - | the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com) |
| gesture | wheel scrolls the canvas | no | - | no journey yet (rectangle, the wheel scrolls down and right) |
| gesture | Cmd/Ctrl+wheel zooms at the pointer | no | - | no journey yet (rectangle, Cmd/Ctrl+wheel zooms in at the pointer) |
| gesture | Shift+wheel scrolls sideways | no | - | no journey yet (rectangle, Shift+wheel scrolls sideways) |
| gesture | pinch zooms (touch) | yes | no | frames differ (original: welcome shown -> welcome hidden; port: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden) |
| gesture | two fingers pan (touch) | yes | no | frames differ (original: welcome shown -> welcome hidden; port: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden) |
| gesture | long press opens the context menu (touch) | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 202,264; port: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> |
| gesture | paste of text makes a text element | no | - | no journey yet (text on the clipboard, pasted on the canvas) |
| gesture | paste of copied elements (JSON) | yes | yes |  |
| gesture | paste of an image | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| gesture | drop of a .excalidraw file | no | - | no journey yet (a saved scene dropped on the canvas) |
| gesture | drop of an image file | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| gesture | open a saved scene (menu) | yes | no | frames differ (original: welcome shown -> welcome shown, 1 popup -> welcome shown -> welcome hidden, 1 popup; port: welcome shown -> welcome shown, 1 popup -> w |
| gesture | open a saved scene (Cmd/Ctrl+O) | yes | yes |  |
| gesture | export a PNG | yes | yes |  |
| gesture | export an SVG | yes | yes |  |
| gesture | save to a file (dialog) | yes | yes |  |
| gesture | save to a file (Cmd/Ctrl+S) | yes | yes |  |
| gesture | double-click on the canvas: new text | yes | yes |  |
| gesture | double-click in a shape: its label | yes | yes |  |
| gesture | double-click a group: enter it | yes | yes |  |
| gesture | box selection | yes | yes |  |
| gesture | shape drawn with Shift (square) | no | - | no journey yet (rectangle drawn with Shift: a square) |
| gesture | shape drawn with Alt (from the centre) | no | - | no journey yet (rectangle drawn with Alt: from the centre) |
| gesture | line drawn with Shift (angle locked) | no | - | no journey yet (line drawn with Shift: its angle locked) |

</details>

## 2026-12-05: round 3 continued: the keyboard as the original's ActionManager, menus by selection kind, the 37 missing journeys, flowcharts, frames, lasso

**The largest group, "undo after a setting change", had one cause: the keyboard.** The port's `keyDown` asked a hand-picked list of
actions (the five Preferences toggles, the panel's and the arrange actions) for each key; every other action the original binds a key
to (view mode, text auto-resize, lock, select all, flips, copy and paste styles, wrap) did nothing, so the undo that followed took back
the element drawn before. Keys now go through `ActionManager.handleKeyDown` as the original runs it (`actionForKey` in `menus.ts`): the
registered actions sorted by `keyPriority`, the one whose `keyTest` takes the key (none when two do), and in view mode only an action
marked `viewMode: true`. Undo, cut, link and delete do not run in view mode. Found on the way, each its own cause:

| Differed | Cause | Fix |
| --- | --- | --- |
| Cmd/Ctrl+Shift+G, Shift+H/V by key | `App.onKeyDown` puts a Latin letter's key in Shift's case (a Cmd+Shift chord reports "g"); the port did not | the same normalization (`normalizedKey`) |
| Cmd/Ctrl+Alt+V (paste styles) | the port returned after Cmd+V's paste flag; the original goes on to the actions | it goes on |
| Cmd/Ctrl+F | `actionToggleSearchMenu` not ported | its perform (`searchAction`) |
| undo with the export dialog's switch focused | the port took any input for a writable target | the original's `isWritableElement` (a checkbox is not one) |
| the context menu after undo | undo bypassed `syncActionResult`, which closes it | undo and redo through it |
| G, S, Shift+F and the palette's colour entries | not ported | the panel's trigger pressed (the popover port opens it); a panel popover goes when an undo takes its panel |
| view mode | entering it did not end what was going on or clear the selection; its UI is a state convert had not captured | `handleInteractionStateChange`'s resets, and a declared `view-mode` state |
| Zoom to selection from the palette | fitted scaled down, as fit-in-viewport does | `contain`, as `actionZoomToFitSelection` |

**Context menus by selection kind** (gap 13) are declared in the port's own `states.json` today: an arrow's, a line's, a text's, several
shapes' and a group's menu, each captured with its items; `context-menu.ts` chooses the one `getContextMenuItems` would fill. Group,
Ungroup, Edit line/arrow, Wrap text in a container and Wrap selection in frame run their actions. #800 (variants) will let one
declaration hold them all. A long press's release no longer clicks the item under the finger in the menu it opened (the original's
menu takes no click from the press that opened it).

**The 37 rows without a journey** have one each (every tool by its button, the text editor's keys, Q, a Cmd-held arrow, Space and
middle-button pans, Shift-click, deep selection by Cmd-click and Cmd-drag, copy and paste styles, the wheel with and without
modifiers, a pasted text, a dropped scene, Shift and Alt drawing), each undone and redone. What they found, ported from the original:
Space held pans (`AppPan.setSpaceHeld`); Cmd/Ctrl-click selects deep (`getSelectionStateForElements` with `deep`); a dropped
`.excalidraw` file replaces the scene as one undo step (`loadFileToCanvas`); a pasted text becomes one text element at the pointer
(`addTextFromPaste`; its split into lines and toast not ported); an arrow tool hovering a shape suggests its binding.

**Ported this round from the original's modules (vendored, React-free):** `App.flowchart.ts` (Cmd/Ctrl+arrows add pending nodes,
committed on key up; Alt+arrows walk the chart), `App.wrap.ts` and `actionToggleWrap` (W), `actionTextAutoResize`, `actionBoundText`,
`actionFrame`, `lasso/index.ts`. PgUp/PgDn scroll a screen. **Frames:** the Frame tool draws a frame that takes in what it was drawn
around (`getElementsInNewFrame`, `addElementsToFrame`); hits are clipped by frames (`isClippedByFrameAt`). A frame's name is not shown (gap 17):
`frames.ts` gives the rows of a declared list `frame-names` (each frame in view, placed as `renderFrameNames` places it) and hit tests
read a row's box as the original's `frameNameBoundsCache` does, but declaring the list broke the page, so it is not declared. Not ported yet: a new element drawn inside a frame joining it, elements dragged in or out, a
frame resized taking in or letting go, the name edited by double-click. **Lasso:** the selection button pressed again chooses lasso
(`SelectionToolButton`), and the lasso selects what it encloses as it is drawn (`LassoTrail`); its trail is not drawn (gap 14).

**compare-panel**: a journey that uses the clipboard now runs its two sides one after the other (both sides copied to the one machine
clipboard at once, so one could paste the other's copy: the cut row differed only so).

**Migrator gaps, as PRs against main** (each with a fixture test that does not name the app):

- gap 2 (13 here), the context menu by selection kind: #800, a declared state lists variants, each captured from its own steps, and a
  part shows one by key.
- gap 3 (9 here), a phone toggle whose one tap chooses a tool and opens its popover: #801, the opened popover is a state of its own.
- gap 5 (12 here), the export dialog's file name field and the Open confirmation: #799; the field is shown only by a browser without
  the File System Access API, so a declared state can now load without named window globals; the confirmation needed no change, only a
  state continuing from a drawing.
- gap 6, a popup placed at the pointer: #803, the varying inline place is written as state the part sets in the event that opens it.
- gap 4 (10 here), fonts added through `document.fonts`: #798 (excal-perf). Gap 1 (11 here), the welcome screen on reload: #802
  (excal-perf).

**New gaps.**

14. **A trail an engine draws into a captured container.** `AnimatedTrail` (the lasso's and the laser's) appends an SVG `path` to the
    page's `.SVGLayer` and rewrites its `d` each frame; a part may not add the node. It could be a declared list of one row with `d` as
    a field, or a declared state holding the path with its `d` as state (#803's form).
15. **The eyedropper and bucket fill**: `App.bucketFill.ts` imports the actions index and `EyeDropper.tsx`'s atom (React), and the
    eyedropper's preview is a React overlay; not ported (4 rows).
16. **Image elements** are not ported: insert (`initializeImage`: file id, resize with pica, data URL), the files store the app keeps in
    IndexedDB, the image cache the renderer reads, and the crop editor (7 rows). Markless 0.16 does not change this.
17. **A declared list whose rows sit among other children of the editor's root.** `renderFrameNames` renders the frame names as
    children of `.excalidraw-container`, beside the canvases and the UI layers. Declared with that container (`lists.json`,
    `frame-names`), convert captured one row but rewrote the page without much of the editor (the compact panel, the hints) and the
    editor no longer started, so the list is not declared. `src/convert/declared-lists.ts` (`listChildren`) should keep a container's
    other children as they are, whatever the container.

### The inventory now

Measured on the build of this commit: 400 compare-panel journeys, 365 the same as the original (364 and 294 before this round's second
half). The rows that still differ, by cause: the eyedropper and bucket fill (5, gap 15), the phone popover's one-frame flash after a
touch (3, gap 3, #801), the autoshape tool (1, not ported), a Cmd-held arrow's hover outline (1), redo after a sticky note's or a
freedraw's menu (3), the export preview after an undo (1), the menu Open's frame (1), the cut row (1, the same when run alone), a first
frame recorded late on the original (1).

Total 270, covered 240, same 223, differ 17, not run 30:
- 7: image elements are not ported (no image cache, crop or files in the scene)
- 7: opens an external site or a third-party service (blocked in the check)
- 3: writes an image to the system clipboard, which the check cannot read back on both sides alike
- 3: the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com)
- 2: writes a link to the system clipboard
- 2: writes to the system clipboard, read back unlike on both sides
- 2: live collaboration writes to excalidraw.com and Firebase (blocked in the check, not captured)
- 2: embeddables load third-party pages
- 1: frames are not ported
- 1: calls oss-ai.excalidraw.com

Action registry: 101 actions, 90 run by a row or journey above, 11 not run (each with its reason in deploy/excalidraw/inventory.ts).

<details><summary>The inventory table (270 rows)</summary>

| Source | Interaction | Journey | Same as original | Left out because / what differs |
| --- | --- | --- | --- | --- |
| help | Hand (panning tool) (h) | yes | yes |  |
| help | Selection (v) | yes | yes |  |
| help | Selection (1) | yes | yes |  |
| help | Rectangle (r) | yes | yes |  |
| help | Rectangle (2) | yes | yes |  |
| help | Diamond (d) | yes | yes |  |
| help | Diamond (3) | yes | yes |  |
| help | Ellipse (o) | yes | yes |  |
| help | Ellipse (4) | yes | yes |  |
| help | Arrow (a) | yes | yes |  |
| help | Arrow (5) | yes | yes |  |
| help | Line (l) | yes | yes |  |
| help | Line (6) | yes | no | frames differ (original: welcome shown -> welcome hidden; port: welcome hidden) |
| help | Draw (p) | yes | yes |  |
| help | Draw (7) | yes | yes |  |
| help | Text (t) | yes | yes |  |
| help | Text (8) | yes | yes |  |
| help | Sticky note (n) | yes | yes |  |
| help | Insert image (9) | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| help | Eraser (e) | yes | yes |  |
| help | Eraser (0) | yes | yes |  |
| help | Frame tool (f) | yes | yes |  |
| help | Laser pointer (k) | yes | yes |  |
| help | Bucket fill (b) | yes | no | static 40959 / 1414 / 40959; interactive 0 / 1472 / 1472; stored elements differs (2 elements -> 1) / differs (1 elements -> 0) / differs (2 elements -> 1) |
| help | Pick color from canvas (I) | yes | no | interactive 1472 / 0 / 1472; stored elements differs (#0 backgroundColor "#ffffff"->"transparent") / same / differs (#0 backgroundColor "#ffffff"->"transparent" |
| help | Pick color from canvas (Shift+S) | yes | no | static 1414 / 0 / 1414; interactive 1472 / 0 / 1472; stored elements differs (#0 strokeColor "#ffffff"->"#1e1e1e") / same / differs (#0 strokeColor "#ffffff"->" |
| help | Pick color from canvas (Shift+G) | yes | no | interactive 1472 / 0 / 1472; stored elements differs (#0 backgroundColor "#ffffff"->"transparent") / same / differs (#0 backgroundColor "#ffffff"->"transparent" |
| help | Edit line/arrow points (Cmd+Enter) | yes | yes |  |
| help | Edit text / add label (Enter) | yes | yes |  |
| help | Add new line (text editor) (Enter) | yes | yes |  |
| help | Add new line (text editor) (Shift+Enter) | yes | yes |  |
| help | Finish editing (text editor) (Esc) | yes | yes |  |
| help | Finish editing (text editor) (Cmd+Enter) | yes | yes |  |
| help | Curved arrow (A click click click) | yes | yes |  |
| help | Curved line (L click click click) | yes | yes |  |
| help | Crop image (double-click or Enter) | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| help | Finish image cropping (Enter or Esc) | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| help | Keep selected tool active after drawing (Q) | yes | yes |  |
| help | Prevent arrow binding (Cmd) | yes | no | interactive 1370 / 1370 / 1370 |
| help | Add / Update link for a selected shape (Cmd+K) | yes | yes |  |
| help | Toggle shape type (Tab) | yes | yes |  |
| help | Toggle shape type (Shift+Tab) | yes | yes |  |
| help | Zoom in (Cmd+) | yes | yes |  |
| help | Zoom out (Cmd-) | yes | yes |  |
| help | Reset zoom (Cmd+0) | yes | yes |  |
| help | Zoom to fit all elements (Shift+1) | yes | yes |  |
| help | Zoom to selection (Shift+2) | yes | yes |  |
| help | Move page up/down (PgUp/PgDn) | yes | yes |  |
| help | Move page left/right (Shift+PgUp/PgDn) | yes | yes |  |
| help | Zen mode (Alt+Z) | yes | yes |  |
| help | Snap to objects (Alt+S) | yes | yes |  |
| help | Toggle grid (Cmd+') | yes | yes |  |
| help | View mode (Alt+R) | yes | yes |  |
| help | Toggle light/dark theme (Alt+Shift+D) | yes | yes |  |
| help | Canvas & Shape properties (Alt+/) | yes | yes |  |
| help | Find on canvas (Cmd+F) | yes | yes |  |
| help | Command palette (Cmd+/) | yes | yes |  |
| help | Command palette (Cmd+Shift+P) | yes | yes |  |
| help | Create a flowchart from a generic element (Cmd+Arrow) | yes | yes |  |
| help | Navigate a flowchart (Alt+Arrow) | yes | yes |  |
| help | Move canvas (Space+drag) | yes | yes |  |
| help | Move canvas (wheel drag) | yes | yes |  |
| help | Reset the canvas (Cmd+Delete) | yes | yes |  |
| help | Delete (Delete) | yes | yes |  |
| help | Cut (Cmd+X) | yes | no | static 1309; interactive 1472; stored elements differs (0 elements -> 1) |
| help | Copy (Cmd+C) | yes | yes |  |
| help | Paste (Cmd+V) | yes | yes |  |
| help | Paste as plaintext (Cmd+Shift+V) | yes | yes |  |
| help | Select all (Cmd+A) | yes | yes |  |
| help | Add element to selection (Shift+click) | yes | yes |  |
| help | Deep select (Cmd+click) | yes | yes |  |
| help | Deep select within box, and prevent dragging (Cmd+drag) | yes | yes |  |
| help | Copy to clipboard as PNG (Shift+Alt+C) | no | - | writes an image to the system clipboard, which the check cannot read back on both sides alike |
| help | Copy styles (Cmd+Alt+C) | yes | yes |  |
| help | Paste styles (Cmd+Alt+V) | yes | yes |  |
| help | Send to back (Cmd+Alt+[) | yes | yes |  |
| help | Bring to front (Cmd+Alt+]) | yes | yes |  |
| help | Send backward (Cmd+[) | yes | yes |  |
| help | Bring forward (Cmd+]) | yes | yes |  |
| help | Align top (Cmd+Shift+Up) | yes | yes |  |
| help | Align bottom (Cmd+Shift+Down) | yes | yes |  |
| help | Align left (Cmd+Shift+Left) | yes | yes |  |
| help | Align right (Cmd+Shift+Right) | yes | yes |  |
| help | Duplicate (Cmd+D) | yes | yes |  |
| help | Duplicate (Alt+drag) | yes | yes |  |
| help | Lock/unlock selection (Cmd+Shift+L) | yes | yes |  |
| help | Undo (Cmd+Z) | yes | yes |  |
| help | Redo (Cmd+Shift+Z) | yes | yes |  |
| help | Group selection (Cmd+G) | yes | yes |  |
| help | Ungroup selection (Cmd+Shift+G) | yes | yes |  |
| help | Wrap or unwrap selection (W) | yes | yes |  |
| help | Toggle text auto-resizing (Alt+W) | yes | yes |  |
| help | Flip horizontal (Shift+H) | yes | yes |  |
| help | Flip vertical (Shift+V) | yes | yes |  |
| help | Show stroke color picker (S) | yes | yes |  |
| help | Show background color picker (G) | yes | yes |  |
| help | Show font picker (Shift+F) | yes | yes |  |
| help | Decrease font size (Cmd+Shift+<) | yes | yes |  |
| help | Increase font size (Cmd+Shift+>) | yes | yes |  |
| palette | Add link | yes | yes |  |
| palette | Arrow | yes | yes |  |
| palette | Bring forward | yes | yes |  |
| palette | Bring to front | yes | yes |  |
| palette | Bucket fill | yes | yes |  |
| palette | Canvas & Shape properties | yes | yes |  |
| palette | Canvas background | yes | yes |  |
| palette | Change background color | yes | yes |  |
| palette | Change stroke color | yes | yes |  |
| palette | Clear canvas | yes | yes |  |
| palette | Copy link to object | no | - | writes a link to the system clipboard |
| palette | Copy styles | yes | yes |  |
| palette | Copy to clipboard as PNG | no | - | writes an image to the system clipboard, which the check cannot read back on both sides alike |
| palette | Copy to clipboard as SVG | no | - | writes to the system clipboard, read back unlike on both sides |
| palette | Copy | yes | yes |  |
| palette | Cut | yes | yes |  |
| palette | Dark mode | yes | yes |  |
| palette | Decrease font size | yes | yes |  |
| palette | Delete | yes | yes |  |
| palette | Diamond | yes | yes |  |
| palette | Discord chat | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Draw to shape | yes | yes |  |
| palette | Draw | yes | yes |  |
| palette | Duplicate | yes | yes |  |
| palette | Ellipse | yes | yes |  |
| palette | Eraser | yes | yes |  |
| palette | Excalidraw+ | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Export image... | yes | no | export preview Infinity / 0 |
| palette | Export to Excalidraw+ | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Find on canvas | yes | yes |  |
| palette | Flip horizontal | yes | yes |  |
| palette | Flip vertical | yes | yes |  |
| palette | Follow us | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Frame tool | yes | yes |  |
| palette | GitHub | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Hand (panning tool) | yes | yes |  |
| palette | Increase font size | yes | yes |  |
| palette | Insert image | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| palette | Keep selected tool active after drawing | yes | yes |  |
| palette | Laser pointer | yes | yes |  |
| palette | Lasso selection | yes | yes |  |
| palette | Library | yes | yes |  |
| palette | Line | yes | yes |  |
| palette | Link to object | yes | yes |  |
| palette | Live collaboration... | no | - | live collaboration writes to excalidraw.com and Firebase (blocked in the check, not captured) |
| palette | Lock | yes | yes |  |
| palette | Mermaid to Excalidraw... | no | - | the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com) |
| palette | Minimap | yes | yes |  |
| palette | Paste styles | yes | yes |  |
| palette | Rectangle | yes | yes |  |
| palette | Redo | yes | yes |  |
| palette | Reset zoom | yes | yes |  |
| palette | Save to disk | yes | yes |  |
| palette | Select all | yes | yes |  |
| palette | Selection | yes | yes |  |
| palette | Send backward | yes | yes |  |
| palette | Send to back | yes | yes |  |
| palette | Share | no | - | live collaboration writes to excalidraw.com and Firebase (blocked in the check, not captured) |
| palette | Shortcuts & help | yes | yes |  |
| palette | Sign up | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Snap to objects | yes | yes |  |
| palette | Sticky note | yes | yes |  |
| palette | Switch shape | yes | yes |  |
| palette | Text to diagram... | no | - | the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com) |
| palette | Text | yes | yes |  |
| palette | Toggle grid | yes | yes |  |
| palette | Toolbar hints | yes | yes |  |
| palette | Undo | yes | yes |  |
| palette | View mode | yes | yes |  |
| palette | Web Embed | no | - | embeddables load third-party pages |
| palette | Wrap or unwrap selection | yes | yes |  |
| palette | Wrap selection in frame | yes | yes |  |
| palette | YouTube | no | - | opens an external site or a third-party service (blocked in the check) |
| palette | Zen mode | yes | yes |  |
| palette | Zoom in | yes | yes |  |
| palette | Zoom out | yes | yes |  |
| palette | Zoom to fit all elements | yes | yes |  |
| palette | Zoom to fit in viewport | yes | yes |  |
| palette | Zoom to selection | yes | yes |  |
| context menu | canvas: the menu opened | yes | yes |  |
| context menu | rectangle: the menu opened | yes | yes |  |
| context menu | arrow: the menu opened | yes | yes |  |
| context menu | line: the menu opened | yes | yes |  |
| context menu | text: the menu opened | yes | yes |  |
| context menu | freedraw: the menu opened | yes | no | interactive 0 / 0 / 1472 |
| context menu | two shapes: the menu opened | yes | yes |  |
| context menu | group: the menu opened | yes | yes |  |
| context menu | locked: the menu opened | yes | yes |  |
| context menu | sticky note: the menu opened | yes | no | interactive 0 / 0 / 1712 |
| context menu | canvas: Paste | yes | yes |  |
| context menu | canvas: Select all | yes | yes |  |
| context menu | canvas: Toggle grid | yes | yes |  |
| context menu | canvas: Snap to objects | yes | yes |  |
| context menu | canvas: Arrow binding | yes | yes |  |
| context menu | canvas: Snap to midpoints | yes | yes |  |
| context menu | canvas: Zen mode | yes | yes |  |
| context menu | canvas: View mode | yes | yes |  |
| context menu | canvas: Minimap | yes | yes |  |
| context menu | canvas: Canvas & Shape properties | yes | yes |  |
| context menu | rectangle: Cut | yes | yes |  |
| context menu | rectangle: Copy | yes | yes |  |
| context menu | rectangle: Paste | yes | yes |  |
| context menu | rectangle: Wrap selection in frame | yes | yes |  |
| context menu | rectangle: Copy styles | yes | yes |  |
| context menu | rectangle: Paste styles | yes | yes |  |
| context menu | rectangle: Add to library | yes | yes |  |
| context menu | rectangle: Send backward | yes | yes |  |
| context menu | rectangle: Bring forward | yes | yes |  |
| context menu | rectangle: Send to back | yes | yes |  |
| context menu | rectangle: Bring to front | yes | yes |  |
| context menu | rectangle: Flip horizontal | yes | yes |  |
| context menu | rectangle: Flip vertical | yes | yes |  |
| context menu | rectangle: Add link | yes | yes |  |
| context menu | rectangle: Duplicate | yes | yes |  |
| context menu | rectangle: Lock | yes | yes |  |
| context menu | rectangle: Delete | yes | yes |  |
| context menu | rectangle: Copy to clipboard as PNG | no | - | writes an image to the system clipboard, which the check cannot read back on both sides alike |
| context menu | rectangle: Copy to clipboard as SVG | no | - | writes to the system clipboard, read back unlike on both sides |
| context menu | rectangle: Copy link to object | no | - | writes a link to the system clipboard |
| context menu | arrow: Edit arrow | yes | yes |  |
| context menu | line: Edit line | yes | yes |  |
| context menu | text: Copy to clipboard as text | yes | yes |  |
| context menu | text: Wrap text in a container | yes | yes |  |
| context menu | two shapes: Group selection | yes | yes |  |
| context menu | group: Ungroup selection | yes | yes |  |
| context menu | locked: Unlock | yes | yes |  |
| context menu | frame: the menu opened | no | - | frames are not ported |
| tool | selection tool chosen by its button and used | yes | yes |  |
| tool | rectangle tool chosen by its button and used | yes | yes |  |
| tool | diamond tool chosen by its button and used | yes | yes |  |
| tool | ellipse tool chosen by its button and used | yes | yes |  |
| tool | arrow tool chosen by its button and used | yes | yes |  |
| tool | line tool chosen by its button and used | yes | yes |  |
| tool | freedraw tool chosen by its button and used | yes | yes |  |
| tool | text tool chosen by its button and used | yes | yes |  |
| tool | eraser tool chosen by its button and used | yes | yes |  |
| tool | hand tool chosen by its button and used | yes | yes |  |
| tool | lasso tool chosen by its button and used | yes | yes |  |
| tool | stickynote tool chosen by its button and used | yes | no | interactive 0 / 0 / 1712 |
| tool | frame tool chosen by its button and used | yes | yes |  |
| tool | laser tool chosen by its button and used | yes | yes |  |
| tool | bucketfill tool chosen by its button and used | yes | no | static 40959 / 1414 / 40959; interactive 0 / 1472 / 1472; stored elements differs (2 elements -> 1) / differs (1 elements -> 0) / differs (2 elements -> 1) |
| tool | autoshape tool chosen by its button and used | yes | no | static 1256 / 0 / 1256; stored elements differs (1 elements -> 0) / same / differs (1 elements -> 0) |
| tool | image tool | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| tool | Web Embed tool | no | - | embeddables load third-party pages |
| tool | Wireframe to code (magicframe) | no | - | calls oss-ai.excalidraw.com |
| tool | Text to diagram / Mermaid | no | - | the text-to-diagram dialog is not ported (it calls oss-ai.excalidraw.com) |
| gesture | wheel scrolls the canvas | yes | yes |  |
| gesture | Cmd/Ctrl+wheel zooms at the pointer | yes | yes |  |
| gesture | Shift+wheel scrolls sideways | yes | yes |  |
| gesture | pinch zooms (touch) | yes | no | frames differ (original: welcome shown -> welcome hidden; port: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden) |
| gesture | two fingers pan (touch) | yes | no | frames differ (original: welcome shown -> welcome hidden; port: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> welcome hidden) |
| gesture | long press opens the context menu (touch) | yes | no | frames differ (original: welcome shown -> welcome hidden -> welcome hidden, menu at 202,264; port: welcome shown -> welcome hidden -> welcome hidden, 1 popup -> |
| gesture | paste of text makes a text element | yes | yes |  |
| gesture | paste of copied elements (JSON) | yes | yes |  |
| gesture | paste of an image | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| gesture | drop of a .excalidraw file | yes | yes |  |
| gesture | drop of an image file | no | - | image elements are not ported (no image cache, crop or files in the scene) |
| gesture | open a saved scene (menu) | yes | no | frames differ (original: welcome shown -> welcome shown, 1 popup -> welcome shown -> welcome hidden, 1 popup; port: welcome shown -> welcome shown, 1 popup -> w |
| gesture | open a saved scene (Cmd/Ctrl+O) | yes | yes |  |
| gesture | export a PNG | yes | yes |  |
| gesture | export an SVG | yes | yes |  |
| gesture | save to a file (dialog) | yes | yes |  |
| gesture | save to a file (Cmd/Ctrl+S) | yes | yes |  |
| gesture | double-click on the canvas: new text | yes | yes |  |
| gesture | double-click in a shape: its label | yes | yes |  |
| gesture | double-click a group: enter it | yes | yes |  |
| gesture | box selection | yes | yes |  |
| gesture | shape drawn with Shift (square) | yes | yes |  |
| gesture | shape drawn with Alt (from the centre) | yes | yes |  |
| gesture | line drawn with Shift (angle locked) | yes | yes |  |

</details>

## 2026-12-04: performance: first paint without the engine, input before it kept, and what is left

Measured with Lighthouse 12.8.2 on the phone profile (simulated slow 4G, 4x CPU) against local Cloudflare builds (`cache apply
--prerender`, `NITRO_PRESET=cloudflare-module vp build`), the original at https://excalidraw.com/. Medians of 5 runs, the builds run
round by round. The full diagnosis is in the worker's report; the short of it:

**What LCP waited on.** The LCP element is the welcome heading on both sides. The port paints it from HTML and CSS at first paint,
but LCP moved to the same heading when the engine started:
- the phone root classes came from script, so the heading grew;
- the part hid the welcome screen for one frame on the engine's first update (`showWelcomeScreen` starts false), and Chrome reports
  the re-shown heading as a new candidate.

**Fixed in the part:**
- The first update's rules run before the page is written, so the welcome screen is never hidden for a frame.
- Input before the engine arrives was dropped. `held.ts` now keeps a tool chosen, a shortcut, a context menu and a press on the
  canvas with its moves and release, and the editor does them in order once it has started:
  - a press made before the part's code ran gets its release from the click (a mouse) or the pointerout after it (touch and pen);
  - popovers (layer copies of the container, without a canvas) are not held.
- The editor starts in a task of its own after the engine's modules have run (two shorter tasks instead of one).

**Fixed in the migrator:** #794 (another worker: a class only the phone gives the root is written into the markup) and #798 (a font
the page's script registers and a first screen draws is declared for the first paint; preloads of script fonts no first screen draws
wait for idle). The port's numbers below with them were taken from a scratch reconvert; the reconvert lands once both are on main.

| | Before (afbd9445) | Part changes alone | With #794 and #798 reconverted | Original |
| --- | --- | --- | --- | --- |
| Score | 76 | 83 | 83 | 64 |
| FCP | 2.27 s | 2.29 s | 2.28 s | 5.17 s |
| LCP | 5.89 s | 4.22 s | 4.26 s | 6.47 s |
| TBT | 82 ms | 119 ms | 77 ms | 51 ms |
| CLS | 0.018 | 0.033 | 0 | 0 |
| Bytes before first paint (script) | 115 KB (2 KB) | 115 KB (2 KB) | 82 KB (2 KB) | 759 KB (641 KB) |
| Total | 785 KB | 785 KB | 786 KB | 832 KB |

With Lighthouse's real (DevTools) throttling, the part changes alone take LCP from 7.05 s to 1.77 s and the score from 73 to about 96.
TBT is about the same (144, 172 and one 320 ms run, against 158 to 170). With the reconvert: LCP 1.44 s, score 99, TBT about 100 ms.
The simulated TBT of the part changes alone is higher only because of how the simulation counts: a task that does a layout counts half.
- The welcome fix removed a layout from the engine-start task, so the same work counted twice as much.
- The part changes alone also shift more (0.033): the heading stays and grows when script adds the phone classes, where before it
  was hidden and shown again, which does not count as a shift. #794 removes that.
- So the part changes should land together with the reconvert.

**compare-panel** has a journey that chooses the rectangle tool and draws on Lighthouse's throttling as soon as the page has
painted ("at load, throttled: rectangle chosen and drawn"). Before, the port drew nothing; now it matches the original.

**What is left, and why:**
- Lighthouse's simulated LCP stays near 4.2 s even with the engine blocked. It counts every module script that finishes before
  LCP, and Markless preloads the page's whole resume graph from the head. That includes the render data for every `@if` arm
  (2.7 MB raw), 100% unused at load. This is with Markless (the resume graph, and dynamic imports not preloading their static
  imports, which loads the engine in 3 serial waves).
- Excalifont downloads twice (the CDN preload and the build's `/assets` copy): the part sets `EXCALIDRAW_ASSET_PATH` to this origin
  because the bundler renames the font files.
- A touch stroke begun before the page's code ran is drawn from its press to its release: the moves in between are not handed over
  (Markless replays only events the page root handles).
- Gap 11 (the welcome screen for a frame on a reload with a saved scene) is a convert change, #802:
  - a declared state the old page keeps across visits becomes a `storage()` cell (Markless 0.16) under a pinned key;
  - what it removes is hidden before the page runs by a rule on the cell's `<html>` attribute. Markless's seed sets that attribute
    before first paint but does not swap `@if` arms, and this page is served prerendered.
  - It takes effect when the port is reconverted with it.

## 2026-12-05: on main with #794, #795, #797, #798 and #800, and #804 merged

Merged origin/main and excal-perf's #804 (first screen without the engine, input before it held), reconverted. #800 replaces the
context menu's state per selection kind: the element menu is one declaration with variants (arrow, line, text, shapes, group), and
the part shows one by key (`showDeclared` takes a variant). excal-perf's `held.ts` and editor change were made in the app's
`lib/parts` copy; they are now in `parts/excalidraw/`, which convert copies from.

- compare-panel: 366 of 401 journeys the same as the original (365 of 400 before); the inventory unchanged at 240 covered, 223 same,
  17 differ, 30 not run. The one row that moved is the late first frame (gap 1, #802) passing from Line (6) to Diamond (3).
- check, Lighthouse mobile (median of 5, 4x CPU): original score 54, port 97; FCP 13.48 s -> 1.57 s, LCP 13.75 s -> 1.57 s, SI
  13.75 s -> 1.65 s, TBT 143 ms -> 151 ms, CLS 0.000 -> 0.000. The load stage is green (the CLS of 0.033 is gone with #794).
- check, the rest: drawing green; long 395 red findings (429 before); probes 11 (13 before).

## 2026-12-05: on main with #796, #799 and #802; bucket fill, the eye dropper, redo after menus, frames, the lasso trail, images

Reconverted on main with #796, #799 and #802, and removed the workarounds #799 replaces (the export dialog without the File System
Access API and the menu's Open confirmation are now declared states). New in the part: the bucket fill and the eye dropper; deleted
elements leave the selection after every update (redo after a sticky note's or stroke's menu); new elements join the frame under them
and a drag moves them in or out; the lasso trail in the trail layer the eraser shares; image elements (the image tool and 9, paste,
drop, the crop editor, files kept in IndexedDB and read back at load); dialogs focus their input once its declared markup is on the page.

#802 does not take away the welcome frame at reload here: the declared state's undo button is not kept by the browser, so the state is
judged not saved. #810 (a state the browser restores in part) is the fix; #811 (a declared list among other children) is needed to
declare the frame names.

- compare-panel (Chromium, built port on 4562): 381 of 408 journeys the same (366 of 401 before; the 7 new journeys are the image
  rows, all the same). Fixed this round: bucket fill (2 rows), the eye dropper's three shortcuts, the sticky note's and stroke's menus,
  the sticky note tool. None newly differ. Inventory: 247 covered, 238 same, 9 differ (240, 223, 17 before).
- check (full, no --route, --only or --no-*; original on 4560, port on 4561, the same --block list): / red with 422 findings
  (behaviour 331, a11y 75, responsiveness 7, css 4, assets 2, visual 1, rendered 1, motion 1); drawing same (0 differ); shortcuts 13
  declared, 11 compared, 0 differ; 205 of 213 interactions exercised; 45 controls probed; load green. /manifest.webmanifest and
  /robots.txt green; /sitemap.xml red on its Content-Type (the original serves application/octet-stream).
- Lighthouse mobile (median of 5, 4x CPU): score 54 -> 96; FCP 13.47 s -> 1.57 s, LCP 13.74 s -> 1.57 s, SI 13.74 s -> 1.66 s,
  TBT 145 ms -> 187 ms, CLS 0 -> 0.
- Still differs: the reload welcome frame (#810), the phone popovers (#801), autoshape, the Cmd-held arrow, cut at the pointer, the
  font panel, the phone background picker, the Preferences submenu, the export preview. Not ported: moving an image inside its crop,
  the bucket fill panel.

## 2026-12-06: #801 adopted; the not-ported list; the panel in Firefox and WebKit

Merged main with #801 and reconverted. The phone selection popover is now a page state of its own, and the part tells it whether it is open instead of hiding the second copy: 26 of 29 phone journeys match (about 17 before).

Ported or fixed this round:
- Cut at the pointer. In the panel's Chromium, clipboard writes were refused, so a cut copied nothing and the paste read whatever the machine's clipboard held. The panel now grants clipboard-write on both sides, as a browser lets a keypress write. Read stays refused, as a browser asks first. All 18 clipboard journeys match.
- The Preferences submenu: the journey clicked the hidden phone copy of the trigger; it now clicks the one a visitor sees.
- Cmd/Ctrl turns binding the other way from the preference while held (onKeyDown, onKeyUp, the pointer down and up). The Cmd-held arrow row still differs: on macOS neither side draws the arrow, and only the original then shows the hover outline.
- The font panel: a shape holding a label shows the text rows (declared labelled-shape-selected, a variant per shape).
- Autoshape (AppDrawShape and DrawShapeTrail, vendored). The shape is recognized and committed. The stored seed still differs (the original draws more random numbers during the gesture).
- The phone compact panel for a selected shape (declared phone-shape-selected); its background picker matches. Its Stroke popover is not wired by convert: PR #836 (a control its first state can't use is tried with the next state showing the same markup).
- The export preview and export use the scene as the dialog opened (ImageExportDialog's snapshots).
- Moving an image inside its crop. The crop journeys used fixed points that missed the image's handles on both sides, so they had matched without cropping; they now find the image, and a new journey drags inside the crop. All 6 image journeys match.
- The bucket fill panel, and autoshape's and the frame tool's toolbar and panel (declared extra-tool-active, a variant per tool, the trigger marked selected).

Counts (Chromium, scratch build of 09a55b4d on 4564): 398 of 409 journeys the same (381 of 408 before). Inventory 247 covered, 242 same, 5 differ. Of the 11 left, 7 are the reload welcome frame (#810).

Firefox and WebKit, both sides, first pass in parallel and the differences rerun one at a time (build of 536b565f):
- Firefox: 391 of 407 the same. Firefox-only: the Alt corner drag (a float rounding), the caret of a click on a label, a start arrowhead drawn.
- WebKit: 382 of 407 the same. WebKit-only: the phone main menu and More tools rows (the original's menus do not open on a tap in WebKit), point drags with undo and redo, a click on a label, and the image crop row.

The check's sections by engine: slow network runs in Chromium, Firefox and WebKit (the original's cells read "-" in all three, and WebKit's port cells, 0 kB at 0.3 s, look unmeasured); the iPhone taps run in WebKit (28 red findings); everything else (the long section, probes, drawing, shortcuts, motion, Lighthouse, the Android taps) runs in Chromium only.

### Which check stages take an engine (from src/check/run.ts, the CLI help in src/cli.ts and docs/check.md, at a59ebf55)

check launches one Chromium (run.ts:830) and hands it to every per-route stage; only five stages launch Firefox or WebKit, and each has its own switch. There is no general engine option.

Chromium only, fixed in the code (each stage is called with the one `browser`, run.ts:447-480): the capture and compare of the page (rendered, visual, assets, css, a11y), the behaviour exploration and replays, retime, weight (Chromium's coverage API), the widget probes, drawing, menus, shortcuts, motion, scroll, dialogs, responsiveness (Chromium's CPU throttling), embeds, hash links, the behaviour inventory, media, the clock check, in-place navigation, and page load (Lighthouse is Chromium).

With an engine, each behind its own switch:
- Control parity's pop-up places: Chromium, and WebKit too with `--control-webkit` (off by default; run.ts:843). Not on in this port's runs.
- Touch: an iPhone in WebKit and an Android phone in Chromium (on by default; `--touch iphone|android` keeps one; run.ts:846). Ran here: the 28 iPhone findings.
- Busy CPU: the same controls in Chromium, Firefox and WebKit with every core busy (`--busy-cpu`, off by default; run.ts:849). Not on here.
- Slow network: Chromium, Firefox and WebKit (on by default; `--slow-network-browser` narrows; slow-network.ts). Ran here, but its cells compare nothing (see below).
- Navigation timing: the default six cells include Firefox and an iPhone in WebKit (on by default; nav-timing.ts). Not measured here: the site has one page, so there is no shared navigation to follow.

So for this port, the checks of what the page shows and does ran in Chromium only, by design of check. The touch and slow-network stages are the only ones that ran outside Chromium.

### Why the slow-network cells compared nothing (PR #837)

- The original's "-": each old run stops waiting once the port's latest paint and answer, and a margin, have passed. The verdicts count a stopped run at its stop, but the summary line and the HTML table printed the median of finished runs only, which was empty: the original paints at about 7 s on Regular 3G in Chromium against the port's 1.2 s. #837 shows such a cell as "at least" that bound.
- WebKit's port figures: WebKit on macOS sends most loopback loads past the throttling proxy (0 kB through it, a 0.01 s load event). #837 loads a loopback page in WebKit by a `.test` name only the proxy knows, and fails a run that sent nothing through the proxy. Navigation timing's WebKit cells have the same launch and are left for a follow-up.

### #803 and #811 adopted; frame names wait on #875

Merged main with #803 and #811 and reconverted.

- #803 (inline values that follow the pointer): the context menus now take their place at the pointer from the page. The event that turns a menu on carries its `left` and `top` as `values`, sent once per opening, so the menu Markless inserts is already there. The part no longer writes the place itself.
- The menu observer (followContextMenu) stays. Markless inserts a declared menu when its markup is ready, which can be a task or a frame after the event. Without the observer, the menu painted one frame at the place captured before it was fitted to the editor (1000,650, then 1000,478). The observer now only writes the items and the fitting.
- A values-only event (state already on) turns off variants that have no values in their test, so the part always sends `on` with the variant.
- The canvas menu has a variant captured with a shape drawn (`drawn`). It holds the export items (copy as PNG, copy as SVG) that an empty canvas's menu leaves out.
- Frame names (#811): declared on `.excalidraw-container`, the editor root, they show. But convert then put the list's mmpick onClick and onKeyDown on the editor root. Markless defers the first event that reaches a handler while its runtime loads, so the first key typed into the editor came after its keyup, and the command palette's first letters went to the canvas. Typing "Rectangle" sent `g`, which turned the grid on, and 28 palette rows differed. PR #875 lets a list say `"pick": false`. Built with it, 398 of 409 match with frame names showing, and all the palette rows match. Until #875 merges, frame names are not declared on the port. The entry to add is `{"name":"frame-names","routes":"^/$","steps":[More tools, Frame tool, a drag 400,300 to 700,550],"container":".excalidraw-container","row":".frame-name","fields":{"id":{"attr":"id"},"style":{"attr":"style"},"label":{"text":":scope"}},"pick":false}`.
- Keys typed right after Cmd+/: CommandPalette opens inside the key's event with its input focused, so what is typed next goes into the search. The page inserts the declared palette 40 to 57 ms later on every build. On some builds the main thread stays busy until then, so the typed keys wait. On this build it yields in between, so the first letters reached the canvas as tool keys ("Rectangle" sent `g`, the grid). The part now holds characters typed while the palette is open and its input is not on the page, and writes them into the search as the input is inserted (palette.ts paletteEarlyKey). That brought back the 27 palette rows and the image inserted from the palette.

Counts (Chromium, scratch build of this commit on 4564, PARALLEL=3, load average 12 to 20): 388 of 409 the same. 11 of the 21 are the known ones (7 reload welcome frames for #810, autoshape's seed, the Cmd-held arrow, the export preview, the hex typed). The other 10 are phone rows where the welcome screen hides one frame before the tool popover is inserted. The baseline (the build before this round) differs on the same 10 phone rows at this load, and the build with frame names on 9 of 10, so it is timing, not this change. It is the same kind of late insert as the context menu, and it is next.

### The phone rows' extra frame

On a phone, a tap on a tool group (Rectangle, Draw, Arrow) hid the welcome screen one frame before the tool's popover showed. The original does both in one frame. The part hid the welcome screen from the tap's event (a style written on the arm). The popover's declared state, which is also in the condition of the phone copy's welcome arm, is rendered by Markless a task or a frame later: the welcome arm goes and the popover comes in that one render.

Now, when the same pass sends one of the states that condition holds (the phone tool popovers and panels, phone-shape-selected, phone-scene-drawn), the part hides the welcome screen as Markless renders them: on the first insert or removal in the editor, before that frame paints, or after two frames if nothing is rendered (state.ts afterDeclared). Any other state does not hold it. The first version waited on every state, and the frame tool from More tools then kept the welcome screen a frame after the dropdown closed. Unit tests cover both cases.

Counts (Chromium, scratch build of this commit on 4564, PARALLEL=3): 397 of 409 the same. The 12 left are known: 7 reload welcome frames (#810), the phone Stroke picker (#836), autoshape's seed, the Cmd-held arrow, the export preview, and the hex-typed colour.

### Two of the four known rows

- The export preview from the main menu (an empty scene): the original's preview is its 20 by 20 white background, the port's was transparent because it never drew. The part drew the preview on the frame after the dialog opened, but the page inserts the dialog later than that, and an empty scene gets no other update. The preview is now drawn as its box is inserted (files.ts drawPreviewWhenShown). Port recipe: the late insert is how Markless renders declared states, and the part's effect follows the mount.
- The hex-typed colour: ColorInput's onKeyDown stops every key but Tab at the hex input. For Escape it focuses the eyedropper trigger's ref, which is not attached here, so the picker stays open and the tool is kept. The port sent Escape on to App.onKeyDown (back to the selection tool, the welcome screen shown) and the shared popover layer closed the picker. The picker's Popover.Root only opens on a change, never closes, so Radix's own Escape dismissal does nothing in the original. The part now keeps Escape at the hex input (properties.ts hexInputKeeps, a window capture listener ahead of the layer's document one). Port recipe: whether a captured popover closes on Escape depends on its Root's onOpenChange, which convert cannot see.

Also: my counting script missed "palette: Export image..." (it repeats the export preview field); it was the same all along, so the count before this round was 398 of 409.

### The other two known rows

- The Cmd-held arrow: not about Cmd. The journey starts its drag at 200,390, which is on the arrow tool's properties panel, so the press is the panel's and the release lands on the canvas. Neither side draws. Two things in handleCanvasPointerMove the port lacked:
  - It runs for every move over the canvas, a button held or not. The port skipped any move with a button down, so a press begun on the panel never hovered. Now only the editor's own press keeps its moves (editor.ts hoversCanvas).
  - After the line placing, with the arrow tool and nothing drawn out, a pointer on a shape's outline but outside it sets suggestedBinding to that shape, binding enabled or not (so with Cmd held too), and nothing there clears it. The drag steps through x = 400, the rectangle's edge, so the original shows the outline when Cmd is released. Now in editor.ts suggestOutlineOnHover.
- Autoshape's stored seed: the seed is randomInteger from roughjs's Random, seeded with the frozen Date.now. Counting the generator's draws, the original makes one more before finalize: onPointerUpFromPointerDownHandler normalizes the newElement (the sketch's preview) and calls scene.triggerUpdate (a new sceneNonce) before its autoshape branch runs actionFinalize. The port's release went straight to finalize. Now drawshape.ts does both first.

All four are port recipe fixes. Each started from a failing unit test (test/excalidraw-first-frame, -properties, -editor-part).
- Found by the full panel after the hex fix: "canvas background typed as ffd8a8" started to differ. The canvas background's picker sits in the main menu, and DropdownMenuContent closes on Escape from its own document capture listener, ahead of ColorInput. The part's window listener now leaves Escape alone while a dropdown menu is open (properties.ts escapeStaysInHex).

### The not-ported list: eyedropper, bucket fill, image elements, lasso trail

Everything the panel ran for these matched already, so the gaps were behaviours no journey ran. New journeys, each also undone and redone:
- The eye dropper picking from the canvas: by Shift+G with the rectangle tool, and from the stroke picker's eye dropper button, onto a red rectangle, then a second rectangle drawn with the pick. Both match.
- Bucket fill: B twice then a fill (the colour cycled); Alt held for a pick on a red rectangle, then a fill in a second one. Both match.
- Images: resized by a corner, flipped (Shift+H), duplicated (Cmd/Ctrl+D), exported as SVG. The resize differed: AppSelectionTool's resize is proportional by default with an image in the selection (Shift frees it), and the port only had the sticky note's corner rule (written before images were ported, "no images here"). Fixed in selection.ts proportionalByDefault, with a unit test. All 12 image journeys match.
- The lasso: crossing a rectangle, and around one then dragged. Both match. The lasso trail itself (the SVG path drawn during the gesture, which the panel's canvas comparison does not see) is the same path on both sides mid-gesture, same fill, stroke and dash. The eraser trail's path varies from run to run on each side alike (its width decays with time).

So none of the four is left unported as far as these journeys reach. The crop part's header still said moving the image inside its crop was not ported; it is (bf5d49c9).

The inventory table counted "palette: Export image..." as differing (its pattern did not allow the export preview field repeated); fixed in deploy/excalidraw/inventory-table.ts.

Counts (Chromium, scratch build of 1e1f4545 on 4564, PARALLEL=3): 412 of 419 journeys the same (10 new). The 7 left: 6 reload welcome frames (#810) and the phone Stroke picker (#836). Inventory: 247 covered, 246 same, 1 differs (open a saved scene, the reload welcome frame).

### #872 (with #810 and #836) merged

Merged main (d47ce9ea). #805 moved each unit test file's shard into an entry file of its own, so the port's 10 entries are now scripts/unit-shards/test/excalidraw-*.test.ts.json. Reconverted (b5f7ae72):
- #836: the phone Stroke picker now opens as the page shows it. Same.
- #810: the scene and selection states a reload restores became storage() cells (mm-scene-drawn and others). But the desktop welcome screen's arm still read the plain state, so the reload rows still differed. welcomeBeforeStart stays for now.

Why #810 missed it: it judges each changed element by its whole markup after a reload. scene-drawn changes `.layer-ui__wrapper`, which holds the welcome screen, an Undo button every load starts disabled, and an id the page makes anew on every load (`aria-labelledby="<random>-shapes-title"`, not pinned by the capture's seeded randomness). So it never matched. Fix as a migrator PR, #877: a kept state is judged only on what it changed (the elements it added and removed, by tag, attributes and own text, counted on both reloads). With #877, scene-drawn's welcome arm reads the storage() cell, and "rectangle drawn, then a reload" and "text written, then a reload" are the same.

Two of the rows I counted as reload welcome frames were not: "empty canvas, Open, a saved scene chosen" and "a scene opened from a file, then undone and redone". The original closes the main menu on Open (DropdownMenuItem's select) and opens it again with the loaded scene, because actionLoadScene's result holds the app state of the click, openMenu with it. The port kept the menu open throughout. Port recipe fix (167d2baf): Open on an empty scene closes the menu and, once the scene loads, opens it again with a pointerdown on the shown trigger (the dropdown part opens on pointerdown). Unit test first in test/excalidraw-menus.test.ts. Both rows are now the same.

The one row left with #877: "a saved scene in the old fonts, reloaded". The journey writes the scene straight into localStorage under "excalidraw", so the page's own mm-scene-drawn key is never set and the welcome screen paints for a frame before the part hides it. On the deployed port every scene the port saves sets that key too. The case this leaves is a scene saved by the deploy before this reconvert: its first reload shows the welcome screen for one frame.

Counts (Chromium, scratch builds on 4564, PARALLEL=4):
- b5f7ae72 (main's convert): 414 of 419. The 5 left: 3 reload welcome frames and the 2 Open rows. help: Laser pointer differed once in the first run and matched alone 2 of 2 times (frame timing under load).
- With #877's convert and the Open fix: full panel 416 of 419 before the Open fix, and the file and reload rows rerun after it are 6 of 7 the same. So 418 of 419, the one left being the old-fonts reload.

### Deploy refused: '/' not prerendered (fixed in 620ccd81, interim)

On 09d11051, `cache apply --prerender` wrote "prerender 0, revalidated 0, never cached 1" and gave '/' `private, no-cache`. The cause was the storage() cells b5f7ae72 brought in with #810. Markless writes a storage() cell to a cookie as well, and the server renders it. Cache apply reads `storage(` in a page as a cookie-backed value and never caches that page (docs/deploy.md, asserted in test/cache.test.ts). That rule is right. The wrong part is convert: it wrote a cookie-backed cell for a state the original keeps only in localStorage. Nothing else changed: 93730f7e had no storage() cells, and the cache code and the inventory are the same.

620ccd81 reverts b5f7ae72's page, heads and CSS (the cells and their hiding rules), so '/' prerenders again: prerender 1, never cached 0, index.html in the build. Full panel on that prerendered build: 414 of 419 (4 reload welcome frames and the phone Stroke picker).

The fix goes in the migrator as #882, stacked on #877. A kept state is a plain state(false). Before paint, a head script reads the original's own localStorage key (for Excalidraw, `excalidraw`) and sets the `<html>` attribute the hiding rule reads. So no cookie is involved, the page is the same for everyone and is built ahead, and a visitor whose scene the original saved (same origin) gets the right first frame. Convert finds the key by reloading with each key alone. It reads the storage after a reload, because Excalidraw writes its scene on a timer and flushes on unload. It drops a key that other states' values of it don't confirm. Converted with #877 and #882 and prerendered: 418 of 419, all four reload rows the same (the old-fonts scene written straight into storage too). The one left, Cmd+O with a scene chosen, matched 6 of 6 reruns and 8 of 8 probes. welcomeBeforeStart can go once #882 is in.

### #883 merged (#875, #877, #882): reconverted (2560a0fd)

Merged main (1a00c7f6). Frame names are declared in lib/site/lists.json with `"pick": false` (#875). welcomeBeforeStart and its test are gone. The page has no storage() cells. A head script reads the original's own `excalidraw` key before paint, for scene-drawn and stickynote-label-editing. The reconvert ran in the scratch copy, and only the generated files were copied over, so the worktree's .migrate stayed as it was for the deploy.

cache apply --prerender on the committed app: prerender 1, revalidated 0, never cached 0, and the build has index.html.

Full panel on the prerendered build (Chromium, PARALLEL=4): 416 of 419.
- "context menu: canvas: Canvas & Shape properties" and "image inserted, duplicated with Cmd/Ctrl+D" matched 2 of 2 times each when rerun alone, so that was load.
- "phone: a rectangle by touch, then a reload" really differs: the phone copy of the welcome screen paints for a frame. In this capture convert found no key that decides phone-scene-drawn (the log says so). In #882's trial capture it found `excalidraw`, so the key search is not steady at the phone viewport. That is next, in the migrator.

### The phone reload row: the key search made steady (#905)

On 36eec0d7 (deployed), "phone: a rectangle by touch, then a reload" paints the phone welcome screen for a frame, because that convert found no key for phone-scene-drawn. Repeated captures with a debug log gave three causes:
- Each reload was judged after a fixed 300 ms, and the original sometimes had not restored its scene by then.
- One small element (a toolbar icon count a saved scene changes by 1) depends on the scene's contents. Requiring every element to come back dropped the key under another state's scene.
- Loosening that let `excalidraw-state` through on a 1-count blip.

#905 judges each reload once the page is still, and measures what the state removes (what the head script hides) in both the key search and the cross-check. With it, the nine phone states give the same keys 6 of 6 times. The full panel on a prerendered build converted with it is 416 of 419, and the 3 matched when rerun alone, the phone reload row included. Once #905 lands: reconvert in the scratch copy, copy the generated files, push.

### Reconverted on #920 (#905 merged): 418 of 419, the one left matched on rerun

Main merged in (89bebcfa), converted in the scratch copy and copied over (the worktree's .migrate kept). 19 states read the original's own `excalidraw` key before paint, phone-scene-drawn and phone-shape-selected among them; none read `excalidraw-state`. Two shared parts in lib (radix/dropdown-menu.ts, reveal.ts) brought in line with main's parts.

Counts (Chromium, prerendered scratch build on 4564, PARALLEL=4): cache apply gives prerender 1, revalidated 0, never cached 0. 418 of 419 journeys the same. The one left (help: Draw (p), a welcome frame) matched when rerun alone. The phone reload row and the other reload rows all match.

## 2026-12-08: the full check on '/' (the goal's gate), on df94d2c6

**Run.** The migrator's check, every stage, the `--block` list above, through heavy: original on 4560, this commit's app built
as the deploy builds it (cache apply, prerendered '/') on 4561. '/' red with 391 findings (behaviour 301, a11y 73, responsiveness
7, css 4, assets 2, rendered 2, visual 1, motion 1); /manifest.webmanifest and /robots.txt green; /sitemap.xml red on its
Content-Type (the original serves application/octet-stream). PageSpeed-equivalent lab: 53 -> 96.

**Red rows by cause, and what was done.**
- Off kept states left `data-mm-<name>=""` on `<html>` (rendered, 1): migrator #930.
- A state-hidden child inside a layer shown by its own `display` (the "No shades available" line, 28; the phone swatch taps, 26,
  are the same): migrator #931.
- A popover rendered beside its trigger inside the shape panel written at the end of the body in ancestor copies, so a second
  "Selected shape actions" region and a group appear while it is open (38), and More options could not be declared inside it
  (16): migrator #932; More options declared (arrowhead-start-more, arrowhead-end-more) and toggled by the part as IconPicker's
  shared atom (b059976f).
- id-ID: ShareDialog's headings (labels.liveCollaboration without its dots) and the canvas label after a reload (59): 603f6635.
- Focus (23): a panel popover's close gives it to the container, the lock keeps it, a dropdown closing from inside leaves it on
  the page; Enter, Space and ArrowDown on the main menu and More tools triggers open nothing (82f33e00).
- The canvas background's chosen swatch lost its outline to the font panel's top picks (13): 3cec4da7.
- The phone Text tool's panel popovers were never captured (font picker taps): phone-text-open declared (82f33e00).
- Export to Link on an empty canvas: ErrorDialog (3), declared export-link-error; the minimap announcement key (2): a0619ff4.
- The library link carried the captured token and referrer: it now carries App's id (randomId at start), this page and the
  theme (603f6635). Its value still differs (29 + 10 Library taps): see decisions.

**Left for the owner's decision.**
- Random draws: the original's token is its fourth random draw (Sentry's two session ids, the TTD chat's id, then App's), with the
  analytics script's draws landing between by network timing, so the seeded original itself gives other values run to run.
- Live collaboration's session (17): capturing Start session writes to excalidraw.com's room server and Firebase store.
- The save's clock readings (`version-dataState`, `version-files`; about 67): the still clock jumps to the latest due time of
  any timer that fires, so a save callback a busy thread runs late reads a later time; both pages do it under 6x CPU, the port more
  often under the check's load. Not a difference in what either page saves.
- The phone's first press (6 responsiveness rows): Markless's own first render of the shape panel's arm (about 80 ms of its
  runtime at 4x CPU; 32 ms the second time).

**Not yet looked into:** More tools closed by Escape (4; the port hides the layer and check's visibility filter leaves that change
out), the Zoom menu's item tabindex (3), the hex box's "Not a valid color" alert (2), the eye dropper hidden (2), Dark mode
(2), 6 controls not exercisable on the original, the Share button at 1440 px, the trial link's box, Excalifont's file, a
visual row at 450 px, a motion row, Help's 13.6 kB fetched on first use, and /sitemap.xml's Content-Type.

### Totals for the full check on df94d2c6 (before this round), and what each fix should clear (estimated)

Red before this round: '/' 391 rows, /sitemap.xml 1. On '/', by stage: behaviour 301 (desktop 247, iPhone 28, Android 26), a11y 73,
responsiveness 7, css 4, assets 2, rendered 2, visual 1, motion 1.

Each fix, with the rows it should clear (estimated, not measured; a row can need more than one fix):
- #930 (no attribute for an off kept state): 1 (rendered).
- #931 (state-hidden children inside a layer): about 54 (28 shades rows, 26 phone swatch taps).
- #932 (popovers written in place in the panel) with the More options states: about 54 (38 region rows, 16 More options).
- 603f6635 (Indonesian heading, canvas label after reload): about 59.
- 82f33e00 (focus, menu trigger keys, phone Text panel): about 25, plus 5 font picker taps after a reconvert.
- 3cec4da7 (canvas background swatch outline): about 13.
- a0619ff4 (export error, minimap announcement key): about 5.
- Owner's decisions now being worked: random draws (about 39), Live collaboration up to its blocked request (about 17), the
  frozen clock's readings (about 67), the phone first press (6, measurement first).
Left without a fix yet: about 30 (listed above under "Not yet looked into").

### The phone's first press on Markless 0.16, main and main plus #1422

The same port sources built three ways (0.16 from npm; Markless main a4f191474 with #1420 and #1421; main with #1422 merged in, its
one test conflict taken from #1422), served side by side, with the original. First press of each toolbar button the check flagged,
event duration at 4x CPU on a 390x844 touch phone, median of 5 runs, the builds taken in turn each run:

- Rectangle: original 56 ms, 0.16 120, main 64, main+1422 56
- Text: original 40, 0.16 120, main 56, main+1422 56
- Arrow: original 56, 0.16 120, main 48, main+1422 48
- Eraser: original 32, 0.16 120, main 48, main+1422 56
- Draw: original 56, 0.16 136, main 64, main+1422 56
- Hand: original 32, 0.16 120, main 48, main+1422 56

Main takes away most of the gap (the first render of an @if arm in the browser). What is left, 16 to 24 ms on Text, Eraser and
Hand, is not mostly Markless: on Hand nothing is inserted on either page, Markless's own runtime is about 6 ms of the press, and
the rest is the port's code and a frame that produces a canvas resource. Two port differences add to it: on the phone, Eraser
inserts a HintViewer the original does not show there, and Text renders the whole shape-actions section as a new arm (149
nodes) where the original only adds its items. No Markless reproduction is written yet: none of the remaining time isolates to
Markless.

## 2026-12-08: the full check on '/' after #930 to #935 (batches #933, #937), measured

Reconverted on main (93bf6946 merged) in the scratch copy with `convert --block` for the room and Firestore hosts (no request
reached them), copied over, cache apply prerender 1 (after taking the library link's version from VERSIONS: reading it with
`searchParams.get` made cache apply take the page for one that reads the query), built, original on 4560, this build on 4561.

'/' red with 275 rows (391 before): behaviour 201 (desktop 142, iPhone 28, Android 31), a11y 58, responsiveness 7, css 4,
assets 2, rendered 1, visual 1, motion 1. By viewport: desktop 206, iPhone 28, Android 31, mobile 7, 1440 px 3.
/manifest.webmanifest and /robots.txt green; /sitemap.xml red on its Content-Type. PageSpeed-equivalent lab: 53 -> 97.

#936 (values drawn at random, by shape): 41 rows hold the library link's token; 25 differ only by it (behaviour 24, a11y 1) and
should clear with it.

Groups by text (a row is filed under the first text it names, so a row whose cause moved stays filed by its text): phone taps 59,
"Selected shape actions" 46 (no ancestor copies are left; these differ now in which region a change is counted in and where
focus goes when the arrowhead picker opens), other 40, library token 31, id-ID canvas label after reload 18, save stamps 16 (#935
is in this build), Live collaboration 15 (Start session not yet ported), focus 13, id-ID collaboration heading 9, canvas background
swatch 7, shades 5. The id-ID, tap and focus groups did not clear as estimated: to be looked into row by row.

## 2026-12-08: excal-port-2, rounds 3 and 4

Picked up from the previous session (its account lost access mid-round). Its uncommitted work was a reconvert with four new
declared states (the phone's stroke and background shades, `collab-session`, `tooltip-shown`) and part changes: Start session
up to its requests (a user name, the room id and key in the address, saving paused, the socket), the tooltip, the arrowhead
picker's focus and `active` class, the phone panel's shades. Its last full check (measured, 15:54 build) was 271 rows on '/',
and its `--only load` run found no Largest Contentful Paint on the port in 4 of 5 runs.

**Why the LCP went away (fixed in the migrator, #942).** That reconvert tied `phone-shapes-panel`, `phone-linear-panel` and
`phone-freedraw-panel` to the original's `excalidraw-state` key, with the key's fresh value as convert saw it as "off". That
value holds the file name with the date (`Untitled-2026-01-15-1200`, from the still clock). Every real first visit writes
another date, so on the second load the head script set all three attributes and hid the welcome screen: no LCP for
Lighthouse (it keeps local storage between runs), and the wrong first screen for every returning visitor. #942: convert loads
the page fresh once more with another clock and seed, and drops a key whose fresh value changes. With it no state reads
`excalidraw-state`; the three are states reached each visit, as before.

**Port changes (this commit).**
- Phone dialogs: on a phone Excalidraw's Dialog is full screen with a Close button. Declared `phone-help-open`,
  `phone-save-to-open`, `phone-collab-open`, `phone-library-open` (no dock button, the phone trigger pressed); the part shows
  the phone's state where the phone layout shows (dialogs.ts `PHONE_DIALOGS`, `PHONE_SHARE`, `PHONE_TABS`).
- Phone Text tool: its panel's popovers were captured in `phone-text-open`, but the page showed the toggle's own copy of the
  panel, whose triggers convert could not press (no part). The part now shows `phone-text-open` for the text tool and keeps
  the toggle's choice off it, as it does for the tool groups (phone.ts `PANELS`).
- Live collaboration: the ActiveRoomDialog labels "Your name" and "Link" are English in every language
  (language-keys.ts records the session, with the room hosts blocked); Copy link copies, selects the link and shows the
  copied status for 2 s (its check icon is not ported: a part adds no nodes); the toolbar's Laser pointer chooses the laser;
  the room's dialog comes in at rest rather than fading in as a new Modal (ShareDialog stays mounted upstream); on the
  socket's connect error the room's scene is read as loadFromFirebase does (`documents:batchGet`, the request convert
  recorded at that step).
- Unit tests: the 61 excalidraw tests pass; typecheck passes.

**Round 3, measured** (full check, every stage, through heavy; original on 4560, the prerendered build on 4561, cache apply
prerender 1; converted with #942 applied): '/' red with 242 rows (271 before, 275 at 19b797d7): behaviour 158, a11y 63,
responsiveness 7, motion 6, css 4, assets 2, rendered 1, visual 1. By viewport: iPhone 7, Android 8 (31 before), desktop 11,
mobile 7, 1440 px 3, the rest per journey. Page load green again: LCP in 5 of 5 runs (median 1.58 s against the original's
13.79 s under this machine's load), score 97 against 53, CLS 0. /sitemap.xml still red on its Content-Type.

**Migrator PRs opened.**
- #942 the kept-state key (above).
- #944 Radix's focus guards: the arrowhead picker rows ("Selected shape actions") differ because the original's
  `useFocusGuards` adds two spans at the body's edges, so opening it changes the page; convert dropped them and the layer
  port adds no nodes. Convert now writes the pair once per page, hidden, and the layer port shows it while a layer it was seen
  with is open.
- Phone first press, approach 1 (branch `convert/copy-arms-live-only`): an arm a state inserts inside a viewport copy also
  reads that copy's media state (true at first, set from matchMedia by the copy's `onVisible`), so a phone press no longer
  renders the desktop copy's panel. Pages whose copies hold no arms get nothing. Before (round 3, the check's first-press
  rows, 4x CPU, medians of 7 to 11 runs): Hand 145 ms, Rectangle 162, Arrow 152, Draw 163, Text 160, Eraser 152 (original
  41 to 71). Hand inserts nothing and still costs 145 ms cold and 32 ms the second time, so most of the gap is the first
  resume of the page's handler code, not these arms.

**Round 4, measured** (converted with #942, #944 and #946 applied, plus the part changes above; built prerendered, prerender
1; same check, flags and servers): '/' red with 223 rows (242 in round 3): behaviour 144, a11y 62, responsiveness 7, css 4,
assets 2, motion 2, rendered 1, visual 1. By viewport: iPhone 7, Android 8, desktop 7, mobile 7, 1440 px 3. Page load green
(LCP 5 of 5 runs, 1.58 s; score 97; CLS 0). "Selected shape actions" rows: 22 (46 to 53 before #944). The ones left are a
second press on the arrowhead trigger, which closes the picker on the original (IconPicker's Popover toggles) and does
nothing on the port: a part fix, next. Motion: 2 left (the Start session button's hover transition: the original keeps the
picker up while it loads socket.io, the port swaps at once).

First press at 4x CPU, round 3 / round 4 (measured, medians of 7 to 11 runs): Hand 145 / 147 ms, Rectangle 162 / 152,
Arrow 152 / 152, Draw 163 / 180, Text 160 / 154, Eraser 152 / 145; original 41 to 71. #946 is within the spread: the cold
first resume of the page's handler code is most of it.

**Left, by group (round 4):** the library link's token (#936 compares drawn values by shape; it is CONFLICTING with main and
needs a rebase by its owner), the save stamps (`version-dataState`, owner's decision), the Live collaboration rows whose
values are drawn at random (room id, key, user name: #936), id-ID canvas label text ("Kanvas" appearing in other steps), the
arrowhead trigger's second press, phone first press (Markless's cold resume), and the rest listed under round 3's "not yet
looked into".

### The arrowhead picker's second press (#947)

The 22 "Selected shape actions" rows left after #944 were one cause: a second press on the arrowhead trigger closes the
picker on the original (IconPicker's Popover toggles) and did nothing on the port. The trigger, in markup a state inserted,
keeps `aria-controls="radix-:r19:"` while convert renamed its content's id, so the Radix popover part found no open layer
and opened the one already open. #947 (parts/radix/popover.ts) finds the open layer by the trigger's key too; the copy in
`lib/parts` carries it until the next reconvert. Checked on the built port: the second press closes the picker and focuses
the trigger, as the original does.

### The phone's first press: what it costs (measured 2026-12-09)

Measured with a CDP trace and a 100 µs CPU profile of one tap on a 390x844 touch phone at 4x CPU, 6 s after load, three runs
each (Event Timing's longest event for the tap; JS mapped to source modules through a source-map build of the same tree):

- What is fetched during the tap: nothing, on the local prerendered build and on the deployed preview alike. Every chunk the
  tap runs was preloaded and compiled at load (the chunks carry `allFunctionsCalledOnLoad`); no compile shows inside the tap.
- Hand, the first tap: 176, 144, 152 ms (original 40, 32, 32). Text: 216, 168, 176 ms (original 48, 40, 40). Preview: Hand
  128, 120, 144 ms.
- It is not a first-use cost. Hand after a tap on Selection: 144, 128, 136 ms (preview 96, 112, 104). Hand pressed twice,
  the second tap changing nothing: 16 to 32 ms. Every tool change costs the same, because every tool change flips branches.
- Where the time goes in a Hand tap (mean of 3 profiles, 162 ms sampled in the tap's window, of which 34 ms idle): Markless
  web runtime about 60 ms (evaluator 26 ms, renderer 10, resume locators 7, ssr 4, the rest under 3 each), the browser's
  own work 28 ms ("program"), GC 4 ms, Excalidraw's engine 9 ms, the page's render data 2.5 ms, the port's parts 4 ms
  (editor.ts click). By call path, one stack holds 38 ms: `markupNodes` building markup from the evaluator's `computed`
  values, under the renderer's `renderSsrData`. That is Markless rendering the page's owner from render data to get the
  arm of a branch the tap flipped (the welcome screen's center and the hint line go to their empty arm), as
  ~/reports/markless-arm-flip-repro found.

Smallest reproduction (~/reports/markless-branch-flip-owner-repro, Markless 0.16.0, prerendered): one
`@if (!a) { <div><Logo path={path} /></div> }` and N `<Logo />` outside it; a click sets `a = true`. JS on the click at 4x,
three runs: N = 300: 81, 76, 80 ms; the same with a plain-markup arm: 35, 36, 29 ms; N = 0: 25, 27, 27 ms; N = 1000: 186,
194, 188 ms. Taking one arm away costs about 0.16 ms per instance the owner renders elsewhere, and only when the arm holds a
component. Markless is not changed here; this is for its owner.

So #946 (the copy gate) cannot close the gap: the cost is per branch flip with a component in its arm, not the hidden copy's
panel.

### Round 5, measured (the round-4 conversion with #947's popover part; same check, flags and servers)

'/' red with 222 rows (223 in round 4): behaviour 143, a11y 62, responsiveness 7, css 4, assets 2, motion 2, rendered 1,
visual 1; load green; /sitemap.xml red on its Content-Type. The arrowhead trigger's second-press rows cleared; the 20
"Selected shape actions" rows left are other causes: choosing one of More options' arrowheads changes the picker's dialog
on the original and not on the port (5), and Escape on a panel picker closes only the picker on the original while the
port's Escape also goes back to the selection tool and shows the welcome screen (the rest, with ArrowDown on a picker
trigger). Rows by text, a row counted in each group it names: save stamps (`version-dataState`) 49, the library link's
token 43, id-ID 48, Live collaboration's session 37 (most of it the room id, key and user name drawn at random).

### The branch-flip reproduction on Markless 0.16.0, main and main + #1422 (measured 2026-12-09)

Full table and builds in ~/reports/markless-branch-flip-owner-repro/RESULT.md. JS on the click at 4x CPU, three runs each, the
three builds measured one after another (main c58b7ff3c with #1420 and #1421; main + #1422's branch 4ed0bc500):
- one branch, N = 300, arm holds a component: 0.16.0 98, 75, 74; main 22, 24, 26; main + #1422 22, 24, 22
- one branch, N = 300, plain arm: 34, 32, 37; 23, 26, 23; 25, 20, 22
- one branch, N = 0: 21, 22, 22; 18, 20, 22; 15, 19, 17
- one branch, N = 1000: 145, 153, 141; 38, 34, 43; 37, 39, 32
- three branches in one click, N = 300: 127, 125, 129; 24, 24, 27; 27, 30, 27
- three branches, N = 1000: 298, 304, 305; 41, 45, 34; 37, 42, 41
Main already removes the cost that grew with the owner; #1422 adds nothing measurable on top of main here.

### The save stamps (round 5 checked with #935 in the checker)

Round 5 ran with #935 (timers in due order on the still clock; train #937, in the branch since 93bf6946). Three rows quoted:
- a11y, "menu button keys on button: open with Enter, ... (step 1: focus button and press Enter)": original `changed: (nothing)`,
  port `localStorage version-dataState: "1768478400300" → "1768478400800"` (and version-files alike).
- a11y, "menu button keys on button: open with ArrowDown, close by a click outside, reopen with ArrowUp (step 2: press ArrowUp)":
  original `"1768478400800" → "1768478401300"`, port `"1768478400800" → "1768478401100"`.
- a11y, "menu button keys on button "More tools": ... (step 1: focus button "More tools" and press Enter)": original nothing,
  port `"1768478400300" → "1768478400800"`.
So the pages saved different readings, and the check's clock was not the cause. Traced with the check's own freeze script
(src/check/freeze.ts) and a log of every timer and every write of version-dataState, on both pages:
- The original saves 300 ms (LocalData's debounce) after each App render (componentDidUpdate's onChange). The still clock reads
  the due time of the last timer that fired, and App.scheduleImageRefresh (a 500 ms lodash throttle, called after every
  interactive canvas render) is one of those timers.
- Port cause 1: `layout()` (the ResizeObserver's updateDOMRect) replaced the state with an equal box, so the next repaint
  of any kind (a key's keyup) counted as an update and saved; App.updateDOMRect sets no state when the box is the same.
- Port cause 2: Enter, Space and ArrowDown on the main menu and More tools triggers were kept from the app's keydown (the
  part prevented them and the shortcut handler skips prevented events), but App.onKeyDown does not look at defaultPrevented: an
  arrow there runs its nudge, `scene.triggerUpdate()` with nothing selected, an interactive render, scheduleImageRefresh's
  500 ms timer, and the save then reads 500 ms later.
Both fixed in the port (bedd54c7). With them the three rows' journeys give the same readings on both pages in the trace.

### The pickers (bedd54c7, and the focus fix after round 6)

- Escape and ArrowDown with the focus on a panel picker's trigger: ColorPicker's onFocusOutside sends the focus back into the
  picker's content while it is open, so the keys are the picker's. The port left the focus on the trigger, Escape reached the
  app (back to the selection tool, the welcome screen). Ported (properties.ts keepFocusInPicker); a popover that is closing is
  left alone, so onCloseAutoFocus still gives the focus to the container.
- The picker's keys were not ported at all: colorPickerKeyNavHandler's hotkeys (q to b), Shift+1 to 5 for a shade, and the
  arrows within the section that has the keyboard (properties.ts pickerNavKey).
- More options' arrowheads: the part read an option's value from its index in its own section, so the hidden section's options
  chose nothing; the picker's options are now read in document order across both sections, and the chosen one is marked active.

### The tooltip beside "Kanvas"

Not reproduced outside the check: with the check's steps driven by hand (the language chosen from the menu, the Help button
clicked, Escape), both pages show "Bantuan — ?". The check stores only journey names, not their pointer path, so the exact
path could not be replayed. What could give the encrypted icon's label there: the page renders the tooltip from its declared
state as captured, visible and with the label it was captured with (the encryption link's). The part now writes its own label
and visibility on whatever node the page renders it as, and hides it when its item leaves the page (4f2b0312).

### Round 6, measured (bedd54c7 + 4f2b0312 built prerendered; same check, flags and servers)

'/' red with 202 rows (222 in round 5): behaviour 136, a11y 49, responsiveness 7, css 4, assets 2, motion 2, rendered 1,
visual 1; load green. By text: save stamps 49 → 39, Selected shape actions 20 → 9, "Kanvas" 17 → 14, library token 43 → 42,
Live collaboration 37 → 37, id-ID 48 → 50. New rows: 13, of them 5 the picker closing by Escape leaving the focus on the body
(fixed since: a closing popover is left to onCloseAutoFocus), 2 menu-trigger rows where the original now reads 1300 and the
port 2300 after ArrowDown (the arrow now reaches the app on both; next), the rest id-ID stamp rows that moved.

### Round 7 work (no reconvert; #936, #946, #947, #950, #952 not on main yet)

**Reverted** the hand edit of the generated `lib/parts/layer.ts` and `lib/parts/radix/popover.ts` (0fcf8231): #947 comes in
with the reconvert.

**Replaying a row (#949).** The check does store each route's journeys with their steps (`.migrate/journeys/root.json`; the
check-progress record holds only names, which is what I had looked at). What was missing was a way to run one again: #949
adds `markless-migrate replay --old --new --route --journey <text>`, which replays the stored journeys whose name holds the
text as the behaviour stage does (old twice, new once, judged by `compareJourneys`). With it, the two stamp rows from round 6
("menu button keys on button" and its More tools twin, port 2300 against the original's 1300) match on both pages in three
replays on an unloaded machine: they were timing under the round's load (load average 37 to 49), not the pages.

**The picker rows** (00a66322, measured with `replay`):
- IconPicker's keys in the arrowhead picker were not ported: an option's key binding, Tab, the arrows (down and up by rows of
  4 in the sections shown), Enter and Escape close. Ported (properties.ts iconPickerKey).
- "press Enter / Space on button "Arrow" #2" is the toolbar's Arrow tool, pressed with the picker open: Radix Popover closes
  when the focus moves outside it, and the shared popover part never did. General fix in #950 (parts/radix/popover.ts: focus
  outside, not onto the trigger, closes it; a page keeps it open by preventing `mmfocusoutside`). The port's ColorPicker,
  whose onFocusOutside always prevents, prevents it.
- Escape in the font picker reached the app (back to the selection tool) and left the focus on the body: the font picker's
  Escape now stays there (fontPickerKeyHandler stops it), and a closing panel popover gives the focus to the container as
  PropertiesPopover's onCloseAutoFocus does. Alike panels share a layer key: the trigger is now the open one, not the first.
- Left: the arrowhead trigger's icon does not change with the choice (the trigger shows the chosen option's icon; a part
  adds no nodes, so it needs the icons as page states), and More tools closed by Escape ("changes the page" where the original
  changes region "Shapes").

**css, assets, motion, rendered, visual, /sitemap.xml:**
- css (2): the lock icon's `mask-image: url(#...)` was compared by the referenced element's path, which counted the three
  hidden phone copies before the desktop toolbar (`div:4` against `div:1`). #952: siblings that are not displayed are not
  counted. Measured with `readPage`: main gives the port `div:4>div:2>…`, #952 `div:1>div:2>…`, as the original.
- css (2) and rendered (1) at 1440 px: LiveCollaborationTrigger shows the text "Share" instead of its icon from
  MQ_MIN_WIDTH_DESKTOP (1440) up. Convert captures the desktop at 1280, so the wide variant is not in the page; it needs a
  third width in convert's viewport copies (not done).
- assets (2): the original renders Excalifont from its CDN, the port from its own build's renamed copy (the part sets
  EXCALIDRAW_ASSET_PATH to this origin because the bundler renames the font files). Not done: it needs the build to keep
  the original font file names.
- motion (2): the Start session button's hover transition; the original keeps the picker up while it loads socket.io.
- visual (1): 1143 pixels at 450 px, not looked into yet.
- /sitemap.xml: excalidraw.com serves it as `application/xml`; the local stand-in for the original served it as
  octet-stream (its type table had no `.xml`). Fixed in deploy/excalidraw/serve-old.ts; both now `application/xml`.

**The first press on Markless main** (not committed: the port's sources built against Markless main 17bf363e9 in a scratch
copy, prerendered, served on 4565). First press on a 390x844 touch phone at 4x CPU, Event Timing, 5 runs each, median:
- Hand: original 32, port on 0.16 128, port on main 40 ms
- Rectangle: 48, 136, 40
- Arrow: 48, 120, 40
- Draw: 48, 136, 48
- Text: 32, 128, 40
- Eraser: 24, 128, 48
So six of the seven responsiveness rows should clear on a Markless release with main's changes (within max(16 ms, 10%) of
the original). Eraser stays 24 ms over the original. On a phone it renders the eraser's hint line in the hidden desktop copy
(nothing shows on either page), which #946 stops; this scratch build was made without #946, so that is the next measure. The
seventh row, Help's first interaction on desktop, fetches 13.6 kB of code.

### Round 8 work (no reconvert yet; waiting on #946 and #947)

**assets (2), Excalifont:** both pages render the same file. Measured: the original fetches
`Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2` from the CDN (sha256 e4423b318e11, 24956 bytes). The port fetches that
same CDN file and also its build's copy, which has the same bytes. The row came from the check: `src/check/fonts.ts` finds a font's
file only from `@font-face` rules, and Excalidraw adds Excalifont from script (`new FontFace`, `document.fonts.add`). So the
original's text read `web font Excalifont` and the port's `web font Excalifont (sha256 e4423b318e11)`. #953 records the faces a
page makes from script (an init script; failing test first). Measured on 4560: without it the welcome text reads
`web font Excalifont`, with it `web font Excalifont (sha256 e4423b318e11)`, the port's reading. Should clear 2 rows (estimated).

**motion (2), Start session:** both pages run the button's 150 ms hover transition (measured with computed styles). The difference
is after the click. startCollaboration awaits the room key, then `import("socket.io-client")` (its own chunk) before the dialog
changes, so the pressed button stays up while that chunk loads. The port changes the dialog once the key is ready. I tried moving
the room's socket into its own part module loaded with `import()`. The build put it back into the main parts chunk (only a lazy
init wrapper, no fetch), so the button still went at once; reverted. A real split needs the generated build config (convert),
which I have not done.

**visual (1) at 450 px and rendered (1) at 1440 px: same cause.** The check resizes a 1280 px desktop page to 450 px. Both pages
then show the phone toolbar, but MobileToolBar measures its own width when it mounts and moves Text, Image and Frame out of the
"more" menu above 316, 356 and 396 px. At 450 the original shows Image and Frame, and the port has only the 390 px capture
(measured: 1714 px differ, all in rows 750 to 785, the toolbar). The Share button with text at 1440 px is the same kind of row.
A part cannot add nodes, so both need convert to capture more widths (for example the width edges the check already reads
from the stylesheets) and write a copy where the DOM differs. Not done; it is a convert PR of its own.

**#952 lock:** CI's lock job failed because `datasets.lock` was out of date. I updated it, merged main (the lock conflicted),
updated it again and pushed (83abfa25).

### Round 8, measured (d8721a11: reconverted on main with #942, #944, #946, #947 and #943, built prerendered, prerender 1)

Full check on '/', same flags, block list and servers: 189 red rows (202 in round 6). By stage: behaviour 127 (136),
a11y 45 (49), responsiveness 7 (7), css 4 (4), assets 2 (2), motion 2 (2), rendered 1 (1), visual 1 (1). Load stays green.
3 of 4 routes green. Open PRs that should clear rows once on main (estimated): #952 (2 css mask rows), #953 (2 assets rows).
The 7 responsiveness rows are the Markless 0.16 first press (port 128 to 164 ms against 40 to 72 ms); they wait on a Markless
release with main's branch-flip fix. Help's row fetches 13.6 kB of code on first use.

## 2026-12-09: excal-port-3, round 9

### Why #936 cleared 13 rows and not about 80 (round 8, 189 rows, measured)

#936 did run in round 8: the check replayed 82 journeys on the port with the drawn seed, and the port's library token does change with
the seed (measured: original oMO3Et8805cVWIQlko87V / akvYnhOufbqVebmMu1vmn, port u6hTtTR5wPXoPmOGS-wOL / u7ebqyalNcL6Uqewc0sIV for
the shared and the drawn seed). Token rows fell from 42 to 20. What kept the rest red:
- 19 of the 20 token rows had another difference in the same row: the phone Library tap does not show the sidebar on the port (10),
  the library sidebar is not restored after a reload (6), and others. The one row that differed only by the token stayed red because
  the exploration's own run drew another token than a replay with the same seed (OIhHg7... against oMO3Et...), so the token was not
  taken for a draw, and the noise rule then held it to the characters the old loads happened to show (no `-`, which the port's has).
- The Live collaboration rows (31) were red on four counts at once: the user name ("Incredible Sparrow" against "Dutiful Salmon") was
  held to the length of two draws that happened to be 10 letters; the room key (crypto.subtle, not seeded) fell to the character
  rule, which pins coincidental shared characters; the original's Firebase SDK writes its heartbeat to IndexedDB and the port did not;
  and the room's dialog was written as a second dialog, so the port "does not change dialog (it changes the page)".
Fixed at the causes: the two checker rules in #956; the heartbeat in the port; the dialog in convert (#957).

### Round 8's 189 rows by main cause (a row counted once)
Live collaboration session 31 (checker #956, heartbeat, convert #957, focus while the session code loads); save stamps 38 (32 from
the clock: the port did not run Collab's 33 ms onPointerUpdate throttle nor the hover snap-state update the original runs on every
canvas pointer move, so the still clock moved differently; 6 Export to Link saves); arrowhead More options focus 16; color pickers
15; phone Library taps 10; library tabs 9; responsiveness 7; library sidebar after reload 6; Selected shape actions 6; menus closed
by Escape 6; probes 5; phone Start session taps 4; font picker 4; main menu open after reload 4; Save to, Export 3; Minimap 3; not
exercised 3; 1440 px Share and Try Excalidraw+ 3; theme radio 2; opacity slider 2; id-ID Help 2; css mask 2 (#952); assets 2
(#953); motion 2; library token alone 1; id-ID Enter on Pustaka 1; storage at load 1; 450 px toolbar 1.

### Port changes (parts/excalidraw, copied into the app by convert)
- savePointer: Collab's onPointerUpdate throttle (33 ms) on canvas pointer moves, presses and releases; the hover's snap lines
  (getSnapLinesAtPointer's answer with snapping off: originSnapOffset set once, as App does). Measured with the check's frozen clock:
  hovering the canvas with the Rectangle tool now saves as the original does (original 1696 / port 1729 after the same hover; before,
  the port did not save at all). Snapping to shapes itself is still not ported.
- Firebase heartbeat in IndexedDB where loadFromFirebase initializes the app (a socket closed before it opened counts as connect_error,
  as socket.io's does); excalidraw-library-db and excalidraw-ttd-chats-db read at start as useHandleLibrary and the AI dialog do.
- A reload shows the restored openSidebar; arrows on any input-like control are the control's (the opacity slider moves, 100 -> 90,
  measured); after More options the chosen arrowhead takes the focus (IconPicker's ref); Escape with the focus on a menu trigger
  leaves it there (both triggers measured equal to the original).
- The session keeps the picker's declared state on under it (convert #957 writes the room inside the picker's dialog).

### Migrator PRs
- #956 check: list-picked words at any length (still drawn), all-loads-differ id words compared whole. Red then green tests.
- #957 convert: a declared state whose steps extend another's is written inside that state's markup.
- #959 convert: captures at the widths where the original's markup differs (450 px toolbar, 1440 px Share); controls inside the new
  width copies are not bound yet (follow-up).
Not migrator: the Help row's 13.6 kB is @markless/router's link runtime, which its inline loader imports when focus or the pointer
enters any a[href], external ones included (the Help dialog focuses its blog link); main's fragment-navigation.ts does the same
(`void wake(event)` for any anchor). A part's `import()` cannot be its own chunk: @markless/bundler 0.16 packs every dynamic import
target with its importer (warm-packs planRoutePackGroups) and the router preloads dynamic imports; both for Markless's owner.

### Round 9, measured (735cb99f: main-only conversion of 14914558 with the part changes above, built prerendered, cache apply
--prerender reports prerender 1; checked with a local merge of #956, #957 and #959 for the checker; original on 4560, port on 4561,
same --block list)
'/' red with 171 rows (189 in round 8): behaviour 122 (127), a11y 36 (45), responsiveness 7 (7), css 2 (4), motion 2 (2), visual 1 (1),
rendered 1 (1), assets 0 (2). By viewport: Android 8, iPhone 7, mobile 6, desktop 4, 1440 px 3, the rest per journey. 3 of 4 routes
green. Rows naming: Start session 37 (each now differs by the room's dialog region only in the sampled rows: #957), the library token 13
(was 20), More options 17 (the focus rows cleared; what is left is the arrowhead trigger's icon, a node a part cannot add), id-ID 43.
Note: `cache apply` writes prerender only with `--prerender` now; without it the node build is not prerendered.

### The conversion with #957 and #959 was not kept (measured)
A reconvert with both applied wrote the room inside the picker's dialog (collab-session: 4 changed, 0 added to the body), and in a replay
the Start session rows then differed only in focus. But #959's width copies hold the phone toolbar, whose controls convert does not bind
yet: the full check gave 342 rows, 131 of them phone taps ("tap button Rectangle": old 5 of 5, new 0 of 5), 25 css rows, and the route
stopped at its 2400 s limit (12 of 13 steps; an earlier run under load 50+ stopped at 7 of 8). Measured with that run's own
results; the port went back to the main-only conversion. Next: reconvert with #957 alone once it lands, and #959 once width copies bind
their controls. The room's focus rows need the session code as its own chunk, which Markless 0.16 does not allow (above).

## 2026-12-09: excal-port-4, round 10

### Migrator PRs
- #956 (checker: list-picked words at any length, all-loads-differ id words compared whole) and #957 (convert: a state whose steps extend
  another's is written inside that state's markup) landed. #956's first merge-queue run failed only on Convert budget at 122 s against
  120 s; #956 does not touch convert, and main's own last queue runs read 117, 118, 119 s, so main sits at its convert budget. It was put
  back in the queue once, with that note on the PR. #965 read 124 s on its PR run the same way (rerun once, noted).
- #964 (convert): a phone declared state that adds a child to an element both widths show compared the phone's children with the
  desktop's, so the phone Library sidebar was logged ("changes the children of div ... which the converted page holds otherwise") and
  not written. It now compares with the children the phone shows there. Red then green test.
- #965 (convert): several continuing states that change one element of inserted markup are each written there (the first one on
  decides). Before, only the first was written ("it is written for the first"). This is what lets the arrowhead triggers show every
  choice's icon. Red then green test; one existing test asserted the old "first only" behaviour and now asserts the row shows while
  either state is on.
- #959 (more capture widths): closed with the reason on the PR. Binding controls inside width copies means running the reveal and toggle
  capture again for every width range; round 9 measured 342 rows and a route past its 2400 s limit with it, against about 3 rows it
  would clear (the 450 px screenshot, the 1440 px Share text and its css row, estimated). Note: the Android phone (Pixel 7, 412 px)
  shows Delete and Insert image on the original and not on the port, the same width cause; they are the same in both reads of a tap,
  so they do not make the tap rows red on their own.

### Port changes (parts/excalidraw, lib/site/states.json)
- ColorInput's "Not a valid color" alert: three declared states (Stroke, Background, a sticky note's Text color); the part turns the
  popover's on while the hex box holds something that is not a colour, sets the message changeColor would (the hex-length one for hex
  digits), and keeps what was typed and the focus in the box the state renders again. Replayed: green.
- Excalidraw+ export: a declared state (and its phone twin) with the button disabled and its Spinner, and the firebase heartbeat in
  IndexedDB; the upload itself is never made. Replayed: green.
- Arrowhead triggers: `arrowhead-start-icon` and `arrowhead-end-icon`, each with a variant per arrowhead, reached with IconPicker's own
  keys (an option's key, Tab for the three without one). Needs #965. Replayed (More options then Bar, Triangle): green.
- A reload shows the main menu open when the saved appState's openMenu says so (clearAppStateForLocalStorage keeps it).
- Live collaboration with #957's conversion: the picker's state stays on under the session's; the room's name and link are written
  after the session's state renders; a dialog's focus on mount goes into the shown dialog's island, not a hidden one.
- A pressed sidebar tab keeps the focus (Radix Tabs); the search tab pressed no longer moves the focus to the search box.
- Phone toolbar: a group's or the Text tool's button shows pressed after Markless renders its toggle off (it read unpressed on the port:
  measured with a Pixel 7 tap on both pages).
- id-ID: the hint line is written again after a tool's captured line renders (the eraser hint stayed English); the fill style's
  Hachure label follows the language.
- Typecheck: the pointer throttle held in a typed local (PR #770's Typecheck was red on it).
- Tried and reverted: the font picker's "No fonts found" as a declared state; convert says the popover it opens is in no capture
  ("opens a popover no capture holds"), so nothing is written.

### Round 10, measured (4344db4c: converted with main plus #965 before it landed, built prerendered, cache apply prerender 1; checked
with the same checker; original on 4560, port on 4561; --block now also lists firestore.googleapis.com, firebaseinstallations and
firebase.googleapis.com, so no request or socket reaches a Firebase host from either page)
'/' red with 133 rows (171 in round 9): behaviour 84, a11y 35, responsiveness 7, css 2, motion 2, visual 1, rendered 1, load 1. By
viewport: iPhone 7, Android 7, mobile 7, desktop 4, 1440 px 3, the rest per journey. 3 of 4 routes green. Finished inside the 2400 s
limit (an earlier run the same morning, under load average 60, stopped at 2400 s with 10 of 11 steps and is not counted).
Rows naming (a row can be in several): save stamps 60, id-ID 44, Start session 27, library token 13, arrowhead_ 12 (each of them now a
save-stamp row: the trigger icons match), phone Library tap 10, hex alert 0 (3 before).
New: load, Total Blocking Time on Lighthouse mobile 243 ms against 156 ms (p = 0.003). Not looked into yet; the page gained the arms of
about 30 new declared states this round.

### What is left, by cause
- Save stamps (60): three of round 9's stamp rows replayed green one at a time on this build (arrowhead None, id-ID Open, canvas
  background #ffffff), so the full check's readings move with the machine's load; the still clock does not fully hide a busy thread.
  A checker question, not the port's.
- Start session (27): the drawn values (room id, key, name) that a replay cannot judge, plus one layout row ("216 px up or down" on the
  port, nothing on the original), though both dialogs measure 366,44 548x713 after Start session on both pages. Not resolved.
- Phone Library taps (10): the sidebar now shows on the phone; the rows differ only by the library token, which the touch rounds compare
  literally.
- A clickable matched by its label counts every element with that label, displayed or not (journeys.ts `clickables` and `locate`), so
  the eye dropper and the Minimap (3 rows) resolve to a hidden copy the port keeps in another popover. Counting only displayed ones would
  change the nth of recorded journeys, which needs a journeys dataset bump; not done.
- 1440 px Share and the 450 px toolbar (3): width copies, #959 closed.

### Left to Markless (not the port, not the migrator)
- The 6 phone first-press rows: Markless 0.16 renders the owner of a branch flip whose arm holds a component (about 0.16 ms per instance;
  main already removes it, measured in round 7); they wait on a Markless release.
- Help's 13.6 kB on first use: @markless/router's inline loader imports the link runtime when focus enters any a[href], external links
  included, and the Help dialog focuses its blog link.
- The 2 motion rows: @markless/bundler 0.16 packs a part's `import()` into the importer's chunk and the router preloads it, so the session
  code cannot load late as socket.io does on the original, and the Start session button does not stay up while it loads.

## 2026-12-09: excal-port-4, rounds 11 and 12 (after the planner's order: load row, deploy, stamps, random values)

### The load row
- Round 10's load row (TBT 156 -> 243 ms) had a cause in the port: the 26 arrowhead icon variants each captured the open picker with
  its options marked for that choice, so convert wrote 620 picker buttons instead of 68 (the page's TSRX 1.29 MB, its two big client
  chunks about 900 kB larger). The variant steps now close the picker before the capture (pressing the trigger again: Escape also
  sent the app back to the selection tool). TSRX 1.06 MB. Check's page-load stage, 5 runs: TBT 182 -> 205 ms, no row (measured).
- Round 12 (70788421, reconverted on main after #965 landed): the full check's load row is red again, TBT 127 -> 185 ms (measured);
  the page-load stage alone gave 165 -> 192 (green), 147 -> 198 (red), and at load average 13 to 20: 194 -> 252 (green). The port
  holds steady at 181 to 198 ms in calm runs; the original swings from 113 to 182 ms. The check's main-thread breakdown: port 651 ms
  (unattributable 94, one chunk 87, inline 21) against the original's 569 ms. Plain Lighthouse 12.8.2 (default mobile, 3 runs each)
  reads the port lower (about 104 ms against 159 ms), so the check's calibrated 4x CPU is what makes it borderline.
- What grows with each declared state: Markless's resume data in the page. From round 9 to round 12 the page went 437 -> 458 kB, the
  markless/view block 75 -> 88 kB and markless/state 33 -> 42 kB, while the markup's own tags barely changed. 28 of the 35 new state
  cells are the arrowhead variants: without those two declarations the page is 428 kB (smaller than round 9's). The client chunks
  stay the same size either way. Not yet decided: keep the variants (the trigger icon rows stay green) or show the icon with fewer
  state cells.

### Migrator PRs
- #964, #965 landed. #977 (touch: a drawn value compared by its shape; the first round of taps with the drawn seed; a port constant
  standing in for a draw red), #978 (a still-clock reading is never taken for a draw: 16 of round 10's rows were red with identical
  text on both sides), #979 (the checker's own in-page waits use its own timer: idleBarrier's 1.5 s fallback, and 3 s, 15 s and 50 ms
  waits elsewhere, moved the page's still clock whenever a step took long) are green and in the merge queue.
- Tried and dropped from #979: holding a short page timer while a request the page waits on is out. The race is real (the original's
  id-ID locale chunk answered 1.5 s late moves the next save from 1400 to 1700 ms on the still clock), but holding hid a slow server's
  loading placeholder (interim-views.test.ts). That race is the page's own behaviour under a slow answer.
- Found, not changed: a clickable matched by its label counts hidden copies in its nth (journeys.ts clickables/locate), so the eye
  dropper and the Minimap resolve to a copy the port keeps hidden in another popover; counting displayed ones changes recorded
  journeys' nth (a journeys dataset bump).

### Port changes since round 10
- Sidebar tab press keeps the focus; the share picker's state stays on under the session (with #957); the room's name and link are
  written after the session's state renders, and the name field saves the name; a dialog's focus on mount goes into the shown island;
  phone group and Text buttons pressed after Markless renders their toggle off; id-ID eraser hint and Hachure label; the phone's
  Excalidraw+ export state.

### Round 11 (8f1a5114, the tool's conversion: main plus #965 before it landed) and round 12 (70788421, main), measured
- Round 11: 136 rows (behaviour 92, a11y 31, responsiveness 7, css 2, motion 2, visual 1, rendered 1), no load row.
- Round 12: 145 rows (behaviour 88, a11y 43, responsiveness 7, css 2, motion 2, visual 1, rendered 1, load 1). Stamps 63, Start session
  26, arrowhead 10 (all stamps), phone Library taps 10 (token only: #977), rows with identical text 9 (#978). Neither run has #977 to
  #979 in its checker.

## 2026-12-11: excal-port-6, rounds 14 to 16 (hosted, scratch workflow, #1015 on the scratch branch only)

### Round 14 (aeedc3a9: reconverted on main with #1016, #1018, #1020, #1021, #1022; hosted run 48864980848)
'/' red with 217 rows (207 distinct; 363 in the last hosted run, 112 in round 13 locally). By stage: behaviour 176, a11y 22,
responsiveness 7, css 4, rendered 4, motion 2, visual 1, load 1. The replays finished in about 6 minutes a slice (#1022 ended the
loop that held them for hours). By cause:
- 136 rows: the theme radios' "Shift+Option+D" on a Linux runner where the original reads "Shift+Alt+D" (100 of them id-ID journeys,
  which open the menu first; 9 the phone menu tap, one row repeated). Convert dropped "Option" as a word because it is "Shift" in
  "Cmd+Option+[" and "Alt" elsewhere, and the menu is opened by a reveal, which the platforms kind does not record.
- 9 rows: the Help dialog's keys (one `<kbd>` each). Its capture has 363 texts on a Mac and 366 elsewhere, so it taught nothing.
- 7 rows: the checker's control parity named a control by `textContent`, hidden platform spans included ("OpenCmd+OCtrl+O").
- 1 row: `data-mm-platform` on `<html>`.
- The rest: Live collaboration 18, library tabs 8, zoom menu 5, More tools 3, Minimap 3, font picker 2, focus after Tab 2, pickers 4,
  width copies 4, Markless 10 (responsiveness 7, motion 2, load 1), and singles.

### Migrator PRs
- #1024 (merged): convert learns a platform text or word beside the text or word before it, after it, or both, where it changes
  otherwise in different places; captures of different lengths are paired along their longest common subsequence (28 ms on this
  capture). Measured on the capture: Option beside "[" or "]" is Shift, beside C, V, Z and the rest Alt. Nothing stored goes stale.
- #1025 (merged): the head script inserts only the visitor's hiding rule and sets nothing on `<html>`. Nothing stored goes stale.
- #1026 (green, held for capture-reuse-3's batch): a control is named by the text it shows. It makes check stages busy and parity
  stale on 575 of 575 routes, so it is not queued alone.
- #1027 (queued): the Radix menu part keeps MenuContent's roving tab stop (the focused item tabindex 0, the rest -1, none on reopen);
  the zoom menu's probes read `tabindex=0` on the original.
Each was pushed test first; the first CI run of each failed on main's code (48893392056, 48893363545, 48893374267, 48908443350).

### Port changes
- Export to Link's error opening and closing saves (setErrorMessage renders ExcalidrawApp and so the editor, whose onChange saves).
- Tab with the focus on the container stays there (App.onKeyDown's shape switching prevents it; the conversion panel is not ported).
- Focus the dropdown part gives back to a menu's trigger after Escape or a chosen item goes, as DropdownMenuContent's onCloseAutoFocus
  prevents Radix's return; a trigger pressed to close keeps it. Measured locally: after Escape and after Open the focus is on the body
  on both pages (it stayed on the trigger before: the part gives the focus back a task after the observer looked).
- Starting a session sets the scene's elements again (startCollaboration's updateScene), so the interactive canvas renders again
  and its label is the chosen language's ("Kanvas"); before, it stayed "Drawing canvas".

### Round 15 (hosted run 48895831647: the port with #1015, #1024 to #1026 and the first two port changes)
'/' red with 85 rows (83 distinct): behaviour 47, a11y 22, responsiveness 7, css 4, motion 2, visual 1, rendered 1, load 1.

### Round 16 (hosted run 48908320347: round 15 plus the menu focus and session changes)
'/' red with 68 rows (66 distinct): behaviour 34, a11y 18, responsiveness 7, css 4, motion 2, visual 1, rendered 1, load 1. By cause:
Live collaboration 15 (Copy link's check icon is not ported, 4; Stop session changes the original's dialog, 2; laser pointer and not
exercised, 5; the phone Start session taps show a dialog line the original does not, 4), library tabs 9, id-ID 6 (font picker empty
text, eyedropper title "I or Alt" not learned, picker ArrowDown), More tools 4, Help 3, zoom 2 (#1027), Minimap 2, theme radio 3, font
picker 2, pickers 2, css overscroll 2, width copies 4 (450 px toolbar, 1440 px Share and Excalidraw+), drawing not stored 1, Markless 10.
Load on that runner: TBT 246 -> 341, 266 -> 355, 258 -> 343 ms (waits on a Markless release with #1523).

### Found, not fixed yet
- Library tabs (9): the port switches to the search tab, but the checker reads "changes the page" where the original "changes tablist,
  tabpanel" (replayed locally with `replay`): the port's markup for the search tab replaces more than the tab list.
- More tools closed by Escape (4): replayed locally, the port "changes the page" and not region "Shapes". The written focus guards
  (`data-mm-guards-for`, at the start and end of the page's markup) are hidden again on close and count as the page; the original's
  body-level guards are removed (not connected, not counted).

## 2026-12-12/13: excal-port-7, rounds 24 to 26: only the Markless rows left

### Round 24 (hosted run 49029821298, scratch 4df46936), read by stage and cause
'/' red with 25 open rows, 2 accepted automatically: responsiveness 10 (Markless), 450/451 px 5 (4 css icon paths, the visual row,
117 px), Pick colour 2 (English, id-ID), canvas background keys 1 (#1044, not in this round). The id-ID save timing row was not in it.
The hosted 450 px screenshots (run 49029937576) are byte-identical: they load at 450 px, where both sites show undo, redo, duplicate
and delete. The check's width state resizes the desktop page instead, and there the original shows undo and redo only.

### Causes and port fixes
- 450 px (b29d01bf) and 451 px (3b232786): CompactShapeActions reads the island's width from a ref, empty on the render that mounts the
  island, so an island a resize mounts shows no delete or duplicate until it renders again (a state change or another resize). The
  island the desktop width hides is unmounted on the original; shown again it mounts again. Measured locally: direct 450, desktop to
  450, then 451, a tool chosen, back to desktop and to 450, and desktop to 451 all show the same buttons on both sites.
- id-ID save timing (a6ea2730): InitializeApp sets the detected language before the app first renders, so its first save after a
  reload is at load + 300 ms. The port rendered first and ran App.updateLanguage's setAppState({}) when the locale chunk came, a
  second save when the chunk came after the clock passed 300 ms (round 23's ...600, absent in round 24). Measured with the chunk held
  back 800 ms: original ...400300, port ...400800 before, ...400300 after.
- Pick colour (0c12af2d, 8a1c9c3a): the part never handled a click on ColorInput's eye dropper trigger (only I, Shift+S, Shift+G
  opened the dropper). It now opens or closes the dropper, its pick the picker's onChange, the trigger `selected` while a dropper is
  open. In id-ID the trigger's title is composed as ColorInput composes it (labels.eyeDropper, then "I or Alt").
- Reconverted on main (296b0af1, with #1023, #1037, #1044).

### Round 25 (hosted run 49055243191, scratch e7e2cfda)
26 open: Markless 19 (18 responsiveness, the load row), 451 px css 2, Pick colour 2, drawing 3 ("the canvas changes alike, but
nothing is stored"). The drawing rows were a race in the check: it counted writes a few frames after the canvas held still, before a
debounced save (300 ms after the release on both sites, measured) could land. Fixed in the migrator, #1048 (the count waits for the
page's timers of up to a second), with a red test on main (CI run 49063420415, Unit 1/5).

### Round 26 (hosted run 49063837431, scratch afc6c091: port 8a1c9c3a, main, #1015 and #1048 on scratch only)
'/' red on load and responsiveness only: 18 responsiveness rows and the load row (TBT 301 -> 458 ms), 2 accepted automatically
(the laser pointer under the share dialog's backdrop on both sites). Every one waits on a Markless release with #1523 and #1542
(one-runner comparison run 49029814792: 0 responsiveness rows and the load row green on #1523 plus #1542, 3 of 3 rounds).

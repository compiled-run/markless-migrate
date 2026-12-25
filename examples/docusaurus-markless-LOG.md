# Migration log: docusaurus.io to Markless

The docusaurus.io website (`facebook/docusaurus`, `website/`), its home page, `/docs` (Introduction) and
`/docs/installation`, ported to Markless 0.4.0 (the published packages) by Claude Code and checked against the
unchanged site with `markless-migrate`. Every other route stays on the old site behind the front door.

## What was migrated

| Part | Upstream | Commit | Licence |
| --- | --- | --- | --- |
| Site | [facebook/docusaurus](https://github.com/facebook/docusaurus) `website/`, Docusaurus 4.0.0 (canary) | `7b6826b` | MIT (`LICENSE-docusaurus`), docs content CC BY 4.0 (`LICENSE-docusaurus-docs`) |
| Search | DocSearch 4.7.0 (`@docsearch/js`, the build of the same version the site uses through `@docsearch/react`) | | MIT |

The old site is built as its own `build:fast` script does (`BUILD_FAST=true docusaurus build --locale en`, Node
24.22 and pnpm 12.3.4 as the repo pins): one locale and only the current docs version, so the build takes about
two minutes instead of an hour. That is the reference both apps are compared to; the version dropdown it shows
(only "Canary") and the English-only locale come from that, not from the port.

## Running it locally

```bash
cd ../mm-upstreams/docusaurus && pnpm install && pnpm build:packages
cd website && BUILD_FAST=true pnpm build --locale en
pnpm docusaurus serve --port 4201 --host 127.0.0.1       # old site
cd examples/docusaurus-markless && node tooling/import.mjs http://127.0.0.1:4201   # re-import (only when the old site changes)
npm run build && PORT=4202 node .output/server/index.mjs # new app
node ../../src/cli.ts plan --old http://127.0.0.1:4201 --source ../../../mm-upstreams/docusaurus/website --limit 20
node ../../src/cli.ts check --old http://127.0.0.1:4201 --new http://127.0.0.1:4202 --route / --route /docs \
  --route /docs/installation --source ../../../mm-upstreams/docusaurus/website --new-source .
```

No roles: the site has no sign-in.

## How the port is built, and why

The old pages are what Docusaurus's React theme renders from MDX once its scripts have run: CSS-module class names
(`codeBlockContainer_jDV4`), Prism token spans with inline colours per colour mode, a sidebar whose collapsed
categories have no items in the DOM until opened, a navbar drawer that exists only below 997px, and so on. The
check compares that DOM, its computed styles and its screenshots, so the port has to produce the same DOM.

- `tooling/import.mjs` loads each old route in a browser (light and dark, desktop and mobile), and writes the
  rendered `#__docusaurus` subtree as TSRX (`components/generated/*.tsrx`), every route's `<head>`
  (`lib/head-slots.json`, rendered by `document.tsrx`), the dark-mode Prism styles (`lib/code-themes.json`), the
  lazily rendered sidebar categories (`lib/sidebar-categories.json`), the mobile-only drawer and the lazy images'
  loaded markup (`lib/responsive.json`), and copies the images and fonts the pages load into `public/`.
- `lib/site.ts` is what the theme does in the browser, read from the theme's source and checked against the old
  site click by click: the three-way colour mode toggle (with the code blocks' Prism colours), npm2yarn tabs that
  stay in step and persist (`docusaurus.tab.npm2yarn-189`), copy and word-wrap buttons, sidebar categories with
  `autoCollapseCategories`, the collapsible sidebar, `<details>`, navbar dropdowns (Enter and Space), skip to
  content, the announcement bar (dismissal persisted as the old site does), the hideable navbar, the TOC
  highlight, back to top, the window-size switch at 996px, and the home page's ideal-image avatars (a Waypoint
  that starts an XHR on enter and cancels it on leave).
- `lib/search.ts` loads DocSearch's vanilla build only when search is opened (click, Ctrl/Cmd+K), with the old
  site's Algolia app, index, Ask AI assistant, facet filters and translations, and moves the modal to the
  body's first child where Docusaurus puts it.

So the page markup is static TSRX that Markless renders on the server and ships no code for; one boot handler
(`onBoot`, fired on `load`) installs the behaviour. Markless MDX could not be used for the doc content (see the
limitations), which is why the content arrives through the importer rather than as `.mdx` pages.

## Iterations

| # | Result (3 routes) | What it caught |
| --- | --- | --- |
| 1 | 0 green | `/img/*` and `/assets/ideal-img/*` not served; lazy avatars captured before loading; dropdowns navigated on Enter; skip link followed the hash; sidebar categories empty when opened; JSON-LD unparseable |
| 2 | 0 green | JSON-LD text entity-escaped by Markless (fixed in a Nitro plugin); mobile-only navbar drawer and desktop-only sidebar/TOC missing; word-wrap button exists only while code overflows; sidebar's announcement-bar margin on scroll |
| 3-6 | 0-1 green | lazy avatars loaded differently on each side (old: Waypoint + XHR + cancel on leave); TOC highlight; search modal missing |
| 7 | 0 green | DocSearch modal in place; placeholder, labels and its position in the body differ |
| 8-9 | 2 green | fonts attributed to the wrong elements and computed styles read mid-animation (tool bugs, fixed); Algolia's shuffled host order compared in order (tool, fixed) |
| 10-12 | 2 green, home red only on a link into an unported route | DocSearch (500 kB) module-preloaded on every page; now imported by URL on demand |
| 13 | 3 of 3 green, 2 accepted | |

## Results

`check --route / --route /docs --route /docs/installation`: **3 of 3 routes green**, two accepted differences, all
three switched to the new app on the front door.

| Route | Result |
| --- | --- |
| `/` | green, 2 accepted (the `Showcase` link, below) |
| `/docs` | green |
| `/docs/installation` | green |

## Accepted differences

| Failure | Why it cannot match |
| --- | --- |
| `/` behaviour `click link "Showcase"` and a11y `press Enter on link "Showcase"` (`0a17e5ace4`, `e07cf60dbf`) | `/showcase` is not part of this migration, so in the check the link lands on the new app's 404; through the front door it reaches the old site, whose showcase page makes the same image requests |

Kept in `deploy/docusaurus/accepted.json` (a copy of `.migrate/accepted.json`, which is not committed).

## Deployed

| What | URL |
| --- | --- |
| Front door (index and report at `/_migrate/`) | https://mm-docusaurus.vercel.app |
| Old site | https://mm-docusaurus-old.vercel.app |
| New app | https://mm-docusaurus-new.vercel.app |
| The port on Cloudflare (Worker `mm-docusaurus-new`, files alone; from 2026-12-22) | https://mm-docusaurus-new.long-wildflower-ecf7.workers.dev |

`deploy/docusaurus/deploy.sh old|new|front` builds and deploys each. The deployed old site is the same build with
its two Google Analytics `<script>` tags removed (so this copy does not report to docusaurus.io's analytics); the
check ran against the local build, where `check` blocks those requests anyway.

## Weight

JavaScript per route, uncompressed (old Docusaurus/React -> new Markless):

| Route | On the wire | Run at load |
| --- | --- | --- |
| `/` | 1267.6 kB -> 366 kB | 565 kB -> 92 kB |
| `/docs` | 1573.9 kB -> 551 kB | 705 kB -> 83 kB |
| `/docs/installation` | 1594.3 kB -> 791 kB | 697 kB -> 83 kB |

What runs at load drops by 84-88%. Most of what is still downloaded is each page's "render data", its static
markup as a JavaScript module (200 kB for the home page, 390 kB for `/docs`, 640 kB for `/docs/installation`),
which Markless module-preloads although nothing runs it at load; DocSearch is fetched only when search opens.

## Markless limitations hit (0.4.0, the published packages)

1. **MDX cannot reproduce a Docusaurus page.** The router's MDX supports only top-level default imports from
   `.tsrx` files and static markdown children: no component mapping for headings or code blocks (so no anchors,
   ids, Prism tokens or copy buttons), no raw HTML, no nested components (a code block inside an admonition or a
   tab stays a plain `<pre>`), and comment expressions like `{/* #requirements */}` (Docusaurus's explicit heading
   ids) are dropped. The Markless website gets highlighting by rewriting the router's emitted module after the
   fact (`website/tooling/highlight-mdx.ts`).
2. **The `docs` starter does not build**: `create-markless --starter docs` writes
   `pages/docs/[...slug].mdx` with named imports (`import { Sidebar } from ...`), which the MDX transform rejects
   ("default imports from .tsrx files only").
3. **`document.tsrx` cannot render a child component or use control flow**: a component in the document fails at
   render (`MARKLESS_SSR_DATA_CHILD_RENDER_MISSING: component-edge:1`), and the router reads `document.tsrx` as
   plain JSX, so `@switch`/`@if` fail to parse. A per-route `<head>` is a fixed list of elements whose attributes
   come from data; a route without an element renders it empty.
4. **`<br />` is written `<br></br>`** and **script text is entity-escaped**, as in the RealWorld log. Here both
   are repaired in the HTML response by a Nitro plugin (`server/void-elements.ts`), because every code line ends
   in `<br>` and the JSON-LD must parse.
5. **Event handlers cannot call `preventDefault()` conditionally on the target** (the sync policy may read only
   graph state, constants and simple event fields), so a delegated handler cannot cancel a dropdown's Enter or a
   skip link; the behaviour is installed as native listeners from one boot handler.
6. **`onVisible` needs the runtime awake first**, the `<Html>` attributes are ignored, and the page is wrapped in
   `<div data-async-container>` (as in the RealWorld log).
7. **Every lazy chunk is module-preloaded on every page**: a dynamic `import('@docsearch/js')` behind a click
   still put its 500 kB on every page's wire (it is now imported by URL from `public/vendor/`), and each page's
   render data (its whole static markup as a module) is preloaded though it does not run.
8. **The client bundle embeds the build machine's absolute paths**: the render-data chunks carry
   `filename:"/Users/<you>/.../components/generated/installation.tsrx"`, so a production build publishes local paths.

## Tool bugs found and fixed

See the RealWorld log: the fixes to font attribution, animation timing, lazy-loader settling, request order and
webpack chunk hashes came from this site.

## Tool problems not fixed

- `config --vercel` reads asset paths out of page text too: the installation page's inline code
  `/docusaurus.config.js` and `/sidebars.js` became rewrites to the new app (harmless, nothing serves them).

- `plan --source` does not recognise Docusaurus (`framework not recognised`), so routes come from the crawl only
  and the 289 crawled pages include no docs page in the first 20; the routes were named with `--route`. Fixed in dd2be12.
- A journey that follows a link to a page the new app does not have (`Showcase`) is compared against the new
  app's 404; through the front door that link reaches the old site. Fixed in 70ef676.

## Markless 0.5.0 (2026-10-17)

Rebuilt on the published 0.5.0 packages (`@markless/*` 0.5.0, `vite-plus` 0.3.1).

### Workarounds removed

| Workaround (0.4.0 limitation) | Now |
| --- | --- |
| 4: `server/void-elements.ts`, a Nitro plugin that deleted `</br>` and un-escaped `<script>` text (JSON-LD) in every response | removed: void elements have no closing tag and script text is written as is |
| 6: `<Html>` attributes ignored, so `public/mm-init.js` set `dir` and `class` (and two Docusaurus runtime markers, since removed) from a per-route table | `document.tsrx` writes them on `<Html>` from `lib/document-init.json`; the theme script is inline again, as on the old site (one request fewer) |
| 6: `onVisible` needed the runtime awake, so `public/mm-boot.js` dispatched a `boot` event on `load` to a `data-boot` element | `onIdle={() => siteBoot()}`; `mm-boot.js` and the `data-boot` attribute are gone |
| every link a document load | links between the three ported pages swap in place through the router, as Docusaurus's React Router does; the per-route set-up (window-size parking, tabs, colour mode, lazy avatars, TOC) reruns on the router's `marklessrouterrendered` event |

`tooling/import.mjs` writes the new `document.tsrx` and `lib/document-init.json`. New behaviour found by the stricter checks: the version dropdown's "Canary" link (to the page already shown) keeps the page as React Router does instead of reloading it; DocSearch's code loads at idle, so opening search fetches no code (Docusaurus loads it when the pointer reaches the button); the navbar and footer logos follow the colour mode (ThemedImage); clicking the npm2yarn tab already selected no longer saves it; DocSearch shows Docusaurus's "See all N results" footer.

The three pages are kept on Vercel's CDN (`isr: true`: rendered once per deploy, served as `x-vercel-cache: HIT`). Nitro's `prerender: true` was tried first: it renders every Markless page as a 404 at build time (Markless finding).

### Check (against the deployments)

`check --concurrency 1 --route / --route /docs --route /docs/installation`, old https://mm-docusaurus-old.vercel.app, new https://mm-docusaurus-new.vercel.app. With the default concurrency the journeys' page loads timed out after 30 s on this machine (both apps); one route at a time they did not.

| Route | Result | Interactions exercised | JS on the wire (uncompressed) | JS run at load |
| --- | --- | --- | --- | --- |
| `/` | red: visual, assets, a11y, behaviour, responsiveness | 55 of 62 | 357.6 → 188.6 kB | 564.5 → 196.2 kB |
| `/docs` | red: a11y, behaviour, responsiveness | 169 of 174 | 433.5 → 187.5 kB | 699.3 → 187.7 kB |
| `/docs/installation` | red: a11y, behaviour, responsiveness | 131 of 133 | 438.3 → 187.6 kB | 704.0 → 187.7 kB |

(0.4.0 downloaded 366 / 551 / 791 kB on these pages: packing and the smaller render data roughly halve it.)

Responsiveness (slowest each side): first interaction old 64 ms → new 120 ms at 4x CPU (desktop 64 → 64 ms); navigation old 121 ms → new 164 ms at 4x CPU (desktop 48 → 61 ms).

What keeps the routes red:

1. Journeys into pages that are not ported (the sidebar's other docs, blog, community): the checker serves the old page to the new side as the front door would, but there the old page logs `registerSW failed ... reading 'waiting'` where on its own host it logs `window.gtag is not a function`, and some of those links cannot be clicked within the step's 3 s. These differences come from the checker's front-door emulation, not from the port; through the real front door those links reach the old site.
2. Responsiveness: navigation between the ported pages at 4x CPU is 105-164 ms against 59-80 ms (the router's link script spends one 58-109 ms task swapping in a docs page); the sidebar's first category toggle is 40-48 ms against 16 ms on desktop.
3. Search: the results footer reads "See all 0 results" in the check, where the old one shows the count.
4. One external avatar (unavatar.io) did not load on the new side in one run.

Routes switched: none (they had been switched under 0.4.0). The front door (https://mm-docusaurus.vercel.app) serves the old site everywhere; checked in a browser: styles load and the sidebar navigates in place.

## Old-framework markers removed (2026-10-18)

The port no longer carries what Docusaurus writes into its pages for itself: `data-has-hydrated` on `<html>`, react-helmet's
`data-rh` attributes on `<html>` and the head tags, and `<meta name="generator" content="Docusaurus ...">`.
`tooling/import.mjs` leaves them out of the imported heads (using the checker's own list), and `lib/site.ts` no longer
sets the flag after load. Nothing in the port read them: no rule in the copied stylesheet
(`public/assets/css/styles.73b9aeb138.css`) or in `public/mm-site.css`, and no script in `lib/` or `public/vendor/`
selects on the flag or on `data-rh`. Upstream, no theme stylesheet reads the flag either; Docusaurus's own blog uses
it to tell a visual-regression tool the page has finished starting up. The checker now fails a port that serves one of these markers.

## Every route (2026-10-18)

The port now serves every route the old site serves, not three: all 288 sitemap routes, plus the routes the sitemap
leaves out (the dogfooding test docs, blog and pages under `/tests`, the debug panel under `/__docusaurus/debug`), the
not-found page, the feeds, `sitemap.xml`, `robots.txt`, the client redirects and the static files. The old site is built
with one locale (English) and only the current docs version, so there are no other locales or versions to port.

| | Old site | New app |
| --- | --- | --- |
| Sitemap routes | 288 | 288, each with the old `<title>` and first `<h1>` |
| Page routes in all (Docusaurus's own route list) | 484 | 484 |
| Routes `plan` lists (sitemap, crawl, feeds, hreflang, source, endpoints) | 575 | coverage: 491 of 491 the old site answers present |

### How the pages are made

Nothing is written by hand. `tooling/import.mjs` loads the old site as `docusaurus build --locale en` does
(`loadContext` and `loadPlugins` from `@docusaurus/core`, with the build's `BUILD_FAST`, `NODE_ENV` and
`DOCUSAURUS_CURRENT_LOCALE`), so it gets the same route list, sidebars, blog posts, front matter and plugin data the
build gets. Each route is then rendered by the template for its theme component:

| Template (theme component) | Routes | Made from |
| --- | --- | --- |
| `@theme/DocItem`, `DocCategoryGeneratedIndexPage`, `DocTagsListPage`, `DocTagDocListPage` (`tooling/templates/docs.jsx`) | docs, generated category pages (`/docs/category/*` built from the sidebars' `link: {type: 'generated-index'}`), doc tags | the docs plugin's MDX (compiled by the plugin's own loaders) and sidebars |
| `@theme/BlogPostPage`, `BlogListPage`, `BlogTagsListPage`, `BlogTagsPostsPage`, `BlogArchivePage`, `Blog/Pages/BlogAuthors*` and the changelog's (`tooling/templates/blog.jsx`) | posts, pagination, tags, authors, archive, changelog | blog posts and their front matter |
| `@theme/MDXPage`, `@theme/SearchPage`, `@theme/NotFound`, the site's own `src/pages/*.tsx` (`tooling/templates/pages.jsx`) | MDX pages, `/search`, the 404 page, home, showcase, versions, community pages | the pages plugin's files; the site's own React pages run unmodified against the ported theme |
| the debug plugin's own theme components | `/__docusaurus/debug*` | the plugin's compiled theme, run unmodified against the ported theme, with the config, global data and metadata as the client gets them |

The theme (theme-classic, theme-common, search, live code blocks, mermaid, ideal image) is ported in `tooling/theme/`
and renders static markup. The site's own components run from its sources unless a port exists in `tooling/ports/`
(where they need browser behaviour). Plugins' `postBuild` hooks write the sitemap, feeds and client redirects from the
rendered pages, as the build does. Assets get the old build's names (xxhash64 of the content).

What the old pages do in the browser is in `lib/`: `site.ts` (colour mode, tabs, sidebar and drawer, collapsibles,
TOC highlight, progress bar, zoom, ideal images, version preferences), `search.ts` and `search-page.ts` (DocSearch and
`/search`), `playground.ts` (the live code editor and preview, with no React: its runtime loads only on pages that have
a playground), `showcase.ts`, `color-generator.ts`, `image-zoom.ts` and `json-view.ts`.

### Bugs fixed

- `<details>` ("Alternative installation commands" on `/docs/installation`): the theme cancels the browser's toggle and
  animates; `open` comes off only after the close animation. The content now shows.
- Console errors from journeys into unported pages, and links into unported pages: every page exists now; the crawl
  of every same-site link on the new app finds no address that fails there but not on the old site.
- The search footer: "See all N results" with DocSearch's hit count (and Docusaurus's own `{count}` placeholder when
  there is no count).

### Interactive elements, compared side by side

`tooling/interactions.mjs` runs each interactive element on both sites (local old build vs the new app) and compares
the transitions and animations each step starts (property, duration, easing) and the DOM the step leaves.

| Element | Result |
| --- | --- |
| Sidebar categories (expand, collapse, caret, auto-collapse of siblings, nested categories, toggling during an animation) | fixed: height animated with the theme's duration rule and `ease-in-out`, caret rotation, link fades |
| Sidebar across navigations | fixed: the sidebar keeps its open categories and scroll as Docusaurus's does; the active link's colour fade runs by script with the stylesheet's own timing (the browser drops hover on the re-inserted sidebar) |
| Collapse / expand the whole sidebar | fixed: width transition first, then the sidebar hides |
| Navbar mobile drawer (open, secondary menu, back, close, backdrop, categories, versions dropdown) | fixed: slide transitions run, the drawer is kept across navigations so a link click slides it out |
| `<details>` | fixed |
| Tabs (click, keyboard, groupId sync, localStorage, queryString) | same |
| Code blocks (copy, word wrap) | same |
| Colour mode toggle (three states, storage, code colours, themed images) | same |
| Navbar dropdowns (hover, click, Enter, Space; version and locale) | same; version links keep `?query#hash` and save the preferred version as the theme does |
| Search modal (open, type, results, footer, Escape) | same; result counts come from live Algolia |
| `/search` page | same |
| TOC highlight | fixed: ported from `useTOCHighlight` |
| Mobile TOC ("On this page") | same |
| Back to top, hideable navbar, announcement bar | same |
| Pagination, blog sidebar | same |
| Live code editor | ported: editing, highlighting, preview, reset, errors, dark mode |
| Showcase filters, colour generator, image zoom, ideal images, changelog authors, debug JSON trees | ported and compared, same |
| Progress bar on slow navigations | fixed: theme-classic's nprogress module (`nprogress` itself) |
| Mermaid diagrams, showcase checkboxes | still different: element ids come from React's `useId`, which depends on React's whole component tree |
| DocSearch input | still different: DocSearch's vanilla build sets `autofocus` on the input, the React build does not |

### Markless findings (0.5.0)

- Namespaced attributes (`xlink:href`, `xml:space`, `xmlns:xlink`) are dropped from markup. The importer writes a
  script as the element's first child that sets them while the page is parsed.
- A `<style>` element inside page markup is taken as the component's scoped CSS. An SVG's own `<style>` is written as a
  script that puts it in place.
- A page file whose name has an apostrophe cannot be bundled, and a request path is matched without decoding. Such
  pages (`beginner's guide`, folders with spaces, `æøå`) are written under `_` names and served at their own address
  by a route rule (`lib/route-aliases.json`).
- Nitro answers `/api/**` itself with a plain-text 404; a route rule sends those paths to the not-found page.
- The build needs about 32 GB of heap for 484 pages (`NODE_OPTIONS=--max-old-space-size=32768`).
- `onIdle` alone boots the page late on a busy machine (the scheduler's background priority has no deadline); the root
  boots on `onVisible` as well.

## Markless 0.8.0 (2026-10-21)

Rebuilt on Markless 0.8.0 with the toolchain `create-markless` 0.8.0 writes (vite-plus 1.3.0, nitro 3.0.260903-beta). It
is checked on the published 0.8.0 packages and deployed on Markless main packed locally (`fbb80634`, which keeps the
theme script across in-place navigations) until 0.9.0 is on npm. markless-migrate
is rebased on main (the corrected `cache apply` and `cache check`).

### The new parser

0.8.0 parses TSRX with `@tsrx/yuku` 0.8.0, which reads two things in the imported markup differently, so the importer writes
them another way:

| What the parser does now | Where it hit | The importer writes |
| --- | --- | --- |
| `//` after a tag, and `/*` anywhere, start a comment among template children | code tokens such as `//thisweekinreact.com` (the YAML sample on `/blog/releases/3.5`): the comment ran to the end of the one-line page and the file stopped parsing | a `/` before `/` or `*` in text as `&#47;` |
| a code block renders one node | `document.tsrx`'s `@if` branches (several head tags each) and the static HTML pages (text and elements side by side) | each branch and each static page body in a fragment |

### Workarounds removed

| Workaround (a Markless bug this port found) | Now |
| --- | --- |
| page files written under `_` names (`beginner_s_guide`, `folder_with_space`, `___`) and served at their own address by route rules, since a page name with an apostrophe did not bundle and a request path was matched undecoded | each page file is named as its address (`beginner's guide.tsrx`, `folder with space/doc 1.tsrx`, `æøå.tsrx`); `lib/route-aliases.json` keeps only the two static HTML files' own addresses |
| a script as the first child of every element with `xlink:href`, `xml:space` or `xmlns:xlink`, which Markless dropped | the attributes are in the markup |
| a box-less `<span>` around a page that is only text | the text itself |

The sidebar compares the current address with its links, which are written decoded (`/tests/docs/tests/ascii/æøå`); with
the real names it now decodes `location.pathname` first, as Docusaurus does.

### What else changed

- DocSearch's dialog (with Ask AI) and the live code editor's runtime are built as modules of their own
  (`lazy.config.ts`, into `public/lazy/`) and imported by URL when first needed: DocSearch when the pointer, focus or a touch
  reaches its button or on Ctrl/Cmd+K and `/`, as theme-search-algolia does; the editor only on a page with a playground.
  Bundled with the app, Markless module-preloaded both on every page (128 kB and 64 kB compressed), which put
  `/blog/releases/3.3` over its JavaScript budget.
- The sidebar kept across navigations moves its page hints with it (`hints is not defined` on every docs page's link clicks,
  since the hints moved into their own module).
- `<noscript>` content stays text after an in-place navigation (a Markless bug, below).
- Links to the old site's static HTML files (`/pure-html`, `/dogfooding/javadoc`) load the document, as on the old site: they
  are not pages of its app.
- The agent runs (`run --agent claude` on `/`, `/tests/docs/tests/ascii/æøå` and `/docs/advanced/routing`): a click before
  the theme's listeners exist is handled through the root's `onClick` as the old listeners would; ideal images are timed as
  `@slorber/react-ideal-image` does; Mermaid diagrams carry React's `useId` ids (worked out per layout) and their tooltip
  element in `<body>`, and switch to their dark drawing on a colour mode change.
- Deploy: the catch-all `/$1.html` rewrite `deploy/docusaurus/build.ts` put after the filesystem step ran ahead of Nitro's
  ISR routes and sent every page to the uncached function (`cache check`: every page MISS, MISS). Each static HTML file now
  gets its own route.

### Checker fixes

- Motion (`/`, the theme toggle): the search button's `⌘` and `K` keys take their colour from the button, whose colour
  transition starts theirs again each time theirs ends, so one interaction recorded a different number of `color`
  transitions on each side, and the extra ones read as motion only the new page has. Transitions of one property on one
  element in one interaction are now one motion (`test/checker-noise.test.ts`).
- CSS: Mermaid draws shapes through rough.js, which puts a straight edge's cubic control points at random places on the
  line. A computed `d` now compares by the shape it draws (`src/check/svg-path.ts`, `test/svg-path.test.ts`).

### Layout flicker on in-place navigation (Markless b58d7000)

On Markless `fbb80634` an in-place navigation painted the next page while it was still being inserted: the table of
contents and footer were missing for one frame on desktop and two on mobile (`/docs/installation` -> `/docs/configuration`),
and the sidebar column was 4147 px tall instead of 7809 px. The router inserted a long page 800 elements per frame and this
app's container is `<body>`, so everything went through it. Markless #84 keeps the leaving page on screen until the next
one is complete. The port is deployed on Markless main packed locally at `b58d7000`, which contains it; nothing in the
app changed. markless-migrate's swap-frames check now fails a frame whose layout is neither page's (#32).

## Markless 0.9.0 (2026-10-22)

The app is on Markless 0.9.0 from npm (core, router, analyzer, typescript-plugin) instead of the main build packed
locally at `b58d7000`; the overrides that pinned every Markless package to those packs are gone. Nothing else in the
app changed: the importer reran as part of the build and rewrote only the debug content page (the build data it
prints). The build guard is green (3453 script and HTML files; prismjs kept, loaded by the live editor).

Production before this was `mm-docusaurus-cjf6kw6ij` (the `b58d7000` build of 2026-10-21 22:52, the commit above);
the embeds deploy of 2026-10-22 06:56 had been rolled back to it. It is now `mm-docusaurus-220a2bz9c`.

### Check against the deployments, before and after

`check --route / --route /docs --route /docs/installation --concurrency 2 --timeout 1800 --no-psi`, old
https://mm-docusaurus-old.vercel.app, new https://mm-docusaurus-new.vercel.app, on the `b58d7000` deployment and then
on 0.9.0 once deployed (run twice: the first ran while the machine's load average was over 20, and 39 controls were
not exercised or timed out):

| | `b58d7000` | 0.9.0 |
| --- | --- | --- |
| Routes green | 0 of 3 | 0 of 3 |
| Failures, not counting "not exercised" | 17 (3, 8, 6) | 10 (3, 4, 3) |
| "Not exercised" | 9 | 10 |

Gone on 0.9.0: the extra motion when the Internationalization category expands after Guides, the colour-mode button's
`⌘` key moving, the `<html>` class changing during the in-place swap from `/` to `/docs/installation`, and `/docs`'s
lab First Contentful Paint. New: one click on an unnamed avatar block on `/` whose lazy images load in a different
order on each side. Red on both: going back to `/` after an in-place navigation restores it with the navbar 32 px up
and the other colour mode's background, the Deployment category's extra motion after Guides, and the in-place
navigation from "best Docusaurus sites" at 4x CPU.

## Embeds: the intro video and the star button as Markless components (2026-10-22)

`run --agent claude --only embeds` on `/`: the react-lite-youtube-embed facade keeps its markup and gets Markless
activation (it had none: a click on the play button did nothing on the port), and the ghbtns.com star frame becomes a
component drawn from GitHub's REST answer, both placed by the importer. Deployed on its own project,
https://mm-docusaurus-embeds.vercel.app, so the production demo stays as it was. The embed step against
https://mm-docusaurus-old.vercel.app: the video is the same in all 12 pictures and both ways of activating it (the
player loads in place and plays); the star button is the same in every picture but its count, which GitHub moved since
the data was read (accepted automatically), and Enter on it leads where the old one does; a click on its exact middle
does not: the old frame's middle is empty space in its 160x30 box, the component's is its count link. PageSpeed
Insights (mobile, median of 5), this port without and with the change: 407 -> 316 kB, FCP 1.82 -> 1.36 s, LCP 2.52 ->
2.06 s, score 94 -> 97. https://mm-embeds-evidence.vercel.app.

## Every control used like a person would, side by side (2026-10-23)

The checker had passed dead controls on another port, so every control on 25 views of 22 routes was used on the
original and on this port side by side. That covered 19 desktop views (10 with a Linux platform) and 6 mobile views,
both sites served on the Mac: the original's `docusaurus build` output and this app's Vercel build. Each control was
clicked, hovered or typed into, and what a person could see change was compared: the URL, `<html>`'s attributes, the
text, ARIA state, menu and dialog layers, scroll, frames and the clipboard. The harness is
/tmp/port-audit/chrome-witness/witness.mjs.

| | before | after |
| --- | --- | --- |
| Controls that work as on the original | 779 of 792 | 759 of 766 |
| Real defects | 6 (below) | 0 |

The 7 left after are noise in the harness: the code-blocks page's live `Clock` example ticks every second, and the
YouTube player adds one `aria-hidden` element the original's player does not. The video plays on both sides.

What was wrong, and where it is fixed:

- **Mobile drawer: Versions and Languages never opened.** The chevron turned but the list never appeared:
  `mobileDropdown()` left out the list of a dropdown that starts collapsed, so there was nothing to open. Fixed in
  lib/site.ts, now lib/drawer-markup.js.
- **Mobile drawer: the logo closed it on the page it names.** The original leaves it open there.
- **Search button keys.** The button said "⌘ K" and "Search (Meta+k)" on every platform. On Windows and Linux the
  original says "Ctrl K" and "Search (Control+k)". Fixed on docusaurus-all-routes by #65; this branch had the same fix
  and kept #65's.
- **Back hid the navbar.** Going Back to `/` restored a scroll that lib/site.ts read as the reader scrolling down, so
  the hideable navbar slid away. `useHideableNavbar` shows it on every location change and hides it for a `#hash`, and
  so does lib/site.ts now.
- **A navbar menu stayed open after choosing an item.** With the router keeping the navbar's nodes across a swap
  (#185), the menu stayed open under the pointer. React remounts the navbar there, so the menu now closes until the
  pointer moves.
- **The colour toggle and the drawer waited for lib/site.ts.** On an emulated slow phone (6x CPU, Slow 4G), a tap right
  after load took effect after 3.6 to 3.9 s for the toggle and 1.4 s for the drawer. Both now answer in the tap's own
  frame through inline scripts the theme template writes:
  - The toggle script sets the colour mode, its stored choice and the toggle's name. It reads the storage namespace
    from Docusaurus's own `loadContext`.
  - The drawer script is the source of `drawerMarkup()` (lib/drawer-markup.js), the same function lib/site.ts calls,
    so there is one drawer builder.
  - Each script adds about 1 kB gzip to a page. lib/site.ts adopts what they did when it starts.

| slow phone, tap right after load | original | port before | port now |
| --- | --- | --- | --- |
| colour toggle | 194–206 ms | 3,554–3,926 ms | 109–126 ms |
| mobile drawer opens | 224–261 ms | 2,379–2,397 ms | 154–175 ms |

Tapped as soon as the control is painted, the original drops the drawer tap (React has not hydrated yet), while the port
opens the drawer about 0.1 s later.

Speed, measured locally:

- **Client navigation**, desktop, median of 5, original vs port: Docs 43 vs 36 ms, Installation 21 vs 9, Docs again
  14 vs 6, Installation again 14 vs 6. On 0.9.0 the last link was a tie.
- **"best Docusaurus sites"** (`/docs` to `/showcase?tags=favorite`), 4x CPU, mobile: 96 vs 81 ms; it was 140 ms. The
  page's `pageInit` read `window.innerWidth` while every showcase card was still in the page, which forced a layout of
  all of them. The filter now runs first.
- **Idle download** after landing on `/docs`: 160 kB, 69 kB of it the 530 kB `/showcase` page, which the original never
  downloads. With Markless #188 the idle tier stops at 256 KiB and leaves that page to a hover: 103 kB now.

Checker reds that were the checker, not the port:

- **First-interaction "Close" at 4x CPU** (184 vs 64 ms in CI). Tapped 2.5 s or more after load, both sides take
  32 ms. The port fires `load` earlier, so a tap at a fixed time after load lands inside the same 2 s hero-logo
  animation the original has already finished.
- **About 30 controls "not exercised"**: they ran past the 120 s journey budget.

Built on Markless main with #185 (the in-place navigation reland), #186 (prefetch once) and #188 (the idle byte budget),
packed locally into `.markless-local/` until a release carries them.

What is generic now: markless-migrate#70 adds these lessons to the migrator's Docusaurus theme features and obligations
(src/usage), so every Docusaurus migration's agent and checker get them. The importer (tooling/) and the theme runtime
(lib/site.ts, lib/drawer-markup.js) still live in this example. The owner approved extracting them into a reusable
Docusaurus theme-classic kit after the launch.

### DocSearch: the shared platform keys, the port's own dialog (2026-10-23)

**Keys.** The search button's platform keys now come from markless-migrate's shared DocSearch part, made
version-aware in #78:

- The importer writes DocSearch 4's button with `data-mm-docsearch-keys` and the ⌘, Ctrl and K keys from
  `CTRL_KEYS[4]` and `APPLE_KEY`.
- `document.tsrx` runs `PLATFORM_KEYS_SCRIPT` in the head, before the first paint.
- #65's own copy (the inline SEARCH_KEYS script and `searchKeys()` in lib/site.ts) is gone.
- lib/page-hints.ts now leaves the part's attributes on the page, because the head script reads them after boot.
- The part relabels a button that an in-place navigation keeps and rewrites.

**Dialog.** It stays this port's Markless implementation (lib/docsearch.ts, DocSearch 4 with Ask AI). The shared part
(#74) loads `@docsearch/js@3` from a CDN. That would change the dialog to version 3's, drop Ask AI, and bring back the
Preact runtime this port removed. After the launch, the shared part is to be rebuilt from lib/docsearch.ts and replace
#74's CDN load for every port.

### The checker's last reds from #65: the sidebar's requests and search's first click (2026-10-24)

- **Sidebar.** #65 fetched each docs sidebar's items as JSON when a page needed them. That made 25 behaviour and a11y
  reds: following a docs link, or expanding a category, made a request the original never makes, sometimes three in
  one journey. Each docs page now carries its own sidebar's items inline, as `<script type="application/json"
  class="mm-sidebar-items">` in the aside, and lib/site.ts reads them from there. No navigation and no expand makes a
  request. The page grows by about 2 kB gzip.
- **Search's first click.** It fetched the dialog's code: /lazy/docsearch.js and the Ask AI chunk, 362 kB. That took
  85 ms against the original's 43 on desktop, and 114 against 64 at 4x CPU on mobile.
  - A head script now loads docsearch.js once the page is idle, or sooner on the first pointer, focus or touch on the
    button, or a held Ctrl/⌘. It also preloads the Ask AI chunk, which now has a stable name
    (lazy/docsearch-ask-ai.js) and runs when the dialog opens.
  - The click fetches nothing, and both of the checker's first-interaction checks pass.
  - The idle download after load is now 207 kB, 97 kB of it this code. The port's total is 371 kB against the
    original's 383 kB at load, and the code run at load is unchanged.

The checker on `/`, `/docs` and `/docs/installation` now shows only:
- the dark-mode background after Back, which is identical locally in every frame (both pages have `transition: all`
  on `<html>`);
- controls not exercised within the journey budget, or occluded on both sides.

The witness agrees: every control works like the original, apart from the YouTube player's extra `aria-hidden`.
Navigation, desktop, original vs port: 51/22/14/14 vs 36/10/8/8 ms.

## Markless 0.25.0, on Cloudflare (2026-12-22)

The app is on Markless 0.25.0 from npm, from 0.9.0, with the toolchain its starter writes: TypeScript 7.1.1-rc, Vite+ 1.3.0, `@tsrx/content-mapper` and `@tsrx/oxc`. The build of 474 pages takes 2 minutes and 14 GB on a Mac, with a 10 GB heap where 0.9.0 asked for 32 GB. `typecheck` covers the app's own code, not the generated pages (finding 5).

**The original stays pinned** at facebook/docusaurus `7b6826b` (2026-10-16). docusaurus.io has changed since: 64 commits touched `website/` up to 2026-12-22. The checks compare with the pinned build; the numbers below are taken beside the live site.

The port goes to Cloudflare Workers as files alone. `deploy/static-port.mjs` takes the `cloudflare-module` build, asks its Worker once, on the build machine, for the not-found page, writes that and the redirects as files, and removes the code. The two static HTML files answer at both of their addresses. There is no function for a request to run, so none can be billed: Cloudflare serves static files free and without a limit ([billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), read 2026-12-22). A push to `preview/docusaurus` builds and deploys it on GitHub (`.github/workflows/preview-static-ports.yml`).

**Pages stay as committed.** The original's footnote and diagram ids come from the folder and the moment it was built in, and the committed pages carry them. `KEEP_PAGES=1` takes the files the import copies and leaves the pages alone.

### What changed in the port

| Before | Now |
| --- | --- |
| Built on 0.25.0 as it was, 476 pages threw `SyntaxError: Unexpected string` at load: the inline script that opens the phone menu early was served in quotes (finding 2) | the importer writes `&` in a script's text as `\u0026`; all 13,220 inline scripts of the build parse |
| A press on a link waited for its page to be fetched; Docusaurus fetches the page of every link in view | `router({ prefetch: { viewport: 'all' } })` does the same |
| Opening search moved the page 8 px sideways: the scrollbar was measured after it was hidden | it is measured first, and its width kept free (`lib/docsearch.ts`) |
| A link to the page it is on did nothing (finding 8) | it goes to the top and drops the address's `#hash` |
| A link into another section of the docs left both sections open in the sidebar | the section left closes, as in the original |
| "Expand sidebar" answered a click only | any key pressed on it opens the sidebar, as in the original |
| Choosing a tab moved the page when a group of the same name above it changed height (146 px on /docs/blog) | the pressed tab stays where it is |
| A playing video kept its button's name and its place in the Tab order | both go to the player, as in the original |
| "Scroll back to top" used the browser's smooth scroll, 1.2 s from the foot of a page | it scrolls as the original does, in 0.7 s |
| The version menu's label did nothing on a page it links to | it goes to the top of the page |
| Choosing a tab hid the top bar when the page moved to keep the tab in place | the bar stays |
| The debug pages' JSON trees | A tree reached by a link from another debug page did not open or close: the router keeps the tree's element, and the port took it for one already set up. It is now set up again when it gets new data. |
| "Toggle word wrap" in closed details | A page reached by a link had no such button on long code lines inside a closed `<details>`; the original has one there, because it measures the code before it closes them. The port now measures them too. On a fresh load neither site has the button, but for details inside tabs, where both have it. |
| A sidebar section closed by a link into another one | Its links could still be reached with Tab, unseen: the page changed as the closing began, and the last step, which takes them out, never came. It now comes in any case |
| Two tab groups that read the same name in the address (/docs/markdown-features/tabs) | Choosing a tab in one left the other as it was, unless both had the same `groupId`. The other now follows, as in the original |
| `?docusaurus-theme=dark` in the address, as in the two frames of /blog/releases/2.4 | The page turned light again as soon as the port's script ran. The address's choice now holds until the reader makes one |
| The arrows of the picture carousels in the 2.0 announcement | They did nothing: the port had no code for them, only for sliding by hand. They now move a carousel by its width, as in the original. A list of every kind of button in the port's pages shows no other without code |
| "Try again" after "Boom!" on /docs/docusaurus-core | The contents list kept the section marked before the crash; it now marks the one the reader is at |
| The blog's feeds: the script of the colour button was in the text of two posts | The importer leaves it out of the feeds, as the original's have none |
| The search page asked 300 ms after the last key | it asks 300 ms after each key, as in the original: about 170 ms sooner when typing "ann" |
| The not-found page's own address was one the build had asked for | it is `/404.html`, as in the original |
| `/docs/playground` showed "404. Image not found" for StackBlitz: GitHub's image library packs that picture 6 bytes larger, under another name than the committed page asks for | the build gives a remade picture the name its page asks for, and stops when one is missing (`namePictures`, `deploy/docusaurus/build.ts`) |
| A tab in a code block came out as one space | a tab typed in markup is served as a space, as JSX from Babel is; the importer writes such text as a string, `{"\tc^2"}` (`tooling/source/h.mjs`) |
| The two diagrams of `/tests/pages/diagrams` that cannot be drawn showed the first line of Mermaid's message | the whole message |
| Three buttons of `/tests/pages/markdown-tests-mdx` did nothing | they alert and switch as in the original |
| A sidebar kept from page to page lacked the unlisted page the reader had come to | the page's link comes and goes with it (`syncUnlisted`, `lib/site.ts`). Not copied: when such a section goes, the original opens the next one by accident |
| "Reset code to original" of a live example took its colours away until twelve files had come, one after another: 3.7 s with 300 ms added to each request | the editor's file holds the highlighter, as the original's does: the colours stay, and nothing is fetched for them (`lib/prism-tsx.ts`; tried in three browsers) |
| Cloudflare sent `/docs/api/plugins/@docusaurus/...` on to `%40docusaurus`, one more trip and another address in the bar | a rule in `_redirects` with status 200 answers it in place (`deploy/static-port.mjs`) |

### The check (2026-12-23)

`check.yml` compared the files of the Cloudflare build with the pinned original in Chromium, Firefox and WebKit: [the full run](https://github.com/compiled-run/markless-migrate/actions/runs/51225202028) on build `7c8e51e3`. The build now deployed, `c4705cb4`, fixes the faults that run found, each marked "it was a fault" below. Two shorter runs on the build before it, `f2b63658`, took the pages with the most fixes again ([13 pages](https://github.com/compiled-run/markless-migrate/actions/runs/51384768096)) and the files the full run had no time for in Chromium ([14 files](https://github.com/compiled-run/markless-migrate/actions/runs/51384841892)); one on `c4705cb4` itself took the page it changed ([run](https://github.com/compiled-run/markless-migrate/actions/runs/51389342268)). In Chromium the test page of diagrams ran out of its hour in the run of 13 pages; the full run had finished it.

All 576 routes of the pinned docusaurus.io are moved, and each has a verdict in all three browsers. 440 redirects and 11 other addresses are compared as well.

- "Of the 576 routes of docusaurus.io, all are moved, and 11 pass every check in Chromium; 10 of those pass in Chromium, Firefox and WebKit."
- Firefox and WebKit: 16 routes each, all of them files.
- In Chromium the 11 are ten files (the feeds of the blog and the changelog, the sitemap, the manifest, a picture and a data file) and one HTML page, `/tests/pages/ideal-image`, which the reports of the other two mark as different without naming a difference: it is not counted there.

An HTML page fails when one row of the hundreds it is compared on is red. What is red, and why:

| Red | Where | Why |
| --- | --- | --- |
| "SearchCtrlK" is not on the page | 549 pages | The port's markup holds the key names of both a Mac and other computers and shows one of them; the original writes the one it needs. The visitor sees the same |
| The "Canary" menu: "control: gone" | 363 pages | The label is also a link: on the original a press goes to its page, or to the top of the page it is on. The port did nothing on its own page; fixed in the deployed build. What stays red: after the press the original has made a new button, and the port has kept the old one |
| A second press, or Back, "before the page has arrived" | 425 pages | The port's page has arrived already: it was fetched when its link came into view. Where it has not, Back leaves the page (finding 6) |
| An animation of a list is missing | 182 pages | The original's lists fade from the browser's default colour while its stylesheet arrives; the port's first paint has the colour |
| Canonical, `og:url` and `hreflang` of an unknown address | 85 pages | The checker's local server writes the asked address into the not-found page. docusaurus.io itself writes `/404.html`, as the port does |
| An unknown address with `@` answers 307, then 404 | 27 pages | Cloudflare writes `@` as `%40` in any address before it answers. Addresses that exist are answered in place |
| The first press fetches a file of links | 19 pages | Markless's list of link targets, 30 kB, asked for when a finger or pointer first comes to a link |
| A page with a diagram has another height, by 1 to 18 px, or other letters in a Git graph | `/docs/advanced/routing`, `/blog/releases/3.0`, `/tests/pages/diagrams` and two more test pages | The diagram is drawn once, when the pages are made, with that computer's fonts, instead of by Mermaid in each browser; with other fonts its size differs a little (on the page of test diagrams up to 160 px for one diagram in WebKit). Mermaid makes up new commit numbers for a Git graph each time. `/docs/markdown-features/diagrams` is the same height in all three browsers |
| `/changelog/authors`: the check stopped, "Invalid string length" | 1 page | The checker's own limit: the text it compares is too long for it. The route is not counted as passed |
| A link of the sidebar opens a section and leaves the other open | pages whose links lead into another section | It was a fault; fixed in the deployed build |
| The top bar hides when a tab is chosen | `/docs/blog` | It was a fault; fixed in the deployed build |
| `/community/canary` is yellow where the original is green | 1 page | Both are yellow until npm's registry answers, then green; the check compared them on two sides of that moment |
| A person's picture is there on the port and broken on the original | `/changelog` pages | GitHub refused some of the original's requests for pictures |
| `/tests/docs/dummy.html` ends at `/tests/docs/dummy` | 1 link | Cloudflare leaves `.html` out of addresses |
| A press on a link shows its page later on a processor 4x slower: by 18 to 88 ms (usually about 165 ms, the original 140 ms); the "Content" link of `/__docusaurus/debug` 976 ms, the original 523 ms | 23 pages | Slower, and left so: Markless's code for links is started by the first press, and the new page is put in place in one piece. By hand on the live sites, medians of 5 on a computer's processor slowed 4x: "Content" 246 ms, the original 218 ms; "Registry" 111 and 194 ms; "Routes" 81 and 96 ms |
| The first press on Search answers after 66 ms on a desktop and 139 ms on a phone, the original after 16 and 38 ms | `/` and its shared header | Slower, and left so: the search box's code, 109 kB, is fetched when a pointer, focus or finger reaches the button, not at load |
| "collapse JSON" does nothing after a link from another debug page | `/__docusaurus/debug` pages | It was a fault; fixed in the deployed build |
| No "Toggle word wrap" in opened details after a link | `/docs/advanced/routing`, `/docs/migration/v3` | It was a fault; fixed in the deployed build |
| "Toggle word wrap" is there on the Yarn tab after a reload, and not on the original | `/docs/typescript-support` | The original measures the line while npm's tab still shows, so its long Yarn line has no button until the window changes size. The port's has one, and it works |
| One tab group follows and the other does not | `/docs/markdown-features/tabs` | It was a fault; fixed in the deployed build |
| A frame that asks for the dark theme is light | `/blog/releases/2.4` | It was a fault; fixed in the deployed build |
| Two posts of the feeds hold a script | `/blog/rss.xml`, `/blog/atom.xml` | It was a fault; fixed: the deployed feeds are the original's, byte for byte |
| A section left open in the sidebar's list | `/docs/advanced` | It was a fault: closed for the eye, open for the keyboard; fixed in the deployed build |
| Focus is on the link or the button that was pressed, where the original has it nowhere | `/__docusaurus/debug` pages, "Reset code to original" | The original makes the element again and loses the focus; the port keeps it |
| "Skip to main content", "Copy code", a tab or a theme press "changes" the page on the original only, in WebKit or Firefox | most pages in WebKit, some in Firefox | Tried by hand in both browsers on ten pages: both sites scroll, focus and change alike. What the checker saw move is the homepage's logo, which grows in for two seconds, or the scroll of the step before |
| Files of JavaScript asked for on a press by the original only, in WebKit | many pages | Docusaurus fetches the next pages' code as their links come into view; the port has fetched the pages already |
| `/assets/js/98889….js` is not there | 3 pages | A file of the original's own diagram code, under the original's name; the port has no use for it |
| `*.html` in a link's address is gone after the press | `/tests/blog/page/3` and its kind | Cloudflare leaves `.html` out of addresses |
| A picture `/[object Object]` is not there | `/tests/blog/2021/10/08/...` | The original's own fault, carried over: it is missing there too |
| Two pictures come late and move the page by 362 px, and that hides the top bar | `/tests/pages/markdown-tests-md` | A test page. Both sites mark the pictures as lazy, and they have no size. The original loads them at once, because the clock on that page makes React build the page again in the browser; the port loads them as the reader comes near |
| The arrows of a carousel do nothing | `/blog/2022/08/01/announcing-docusaurus-2.0` | It was a fault; fixed in the deployed build |
| The contents list marks another section after "Try again" | `/docs/docusaurus-core` | It was a fault; fixed in the deployed build |
| Total Blocking Time 524 ms, the original 307 ms; Lighthouse score 86, the original 91 | `/changelog/authors` | Slower by that measure, and left so. It is the site's largest page, 11,000 elements. Its largest text comes sooner (1.7 s, the original 2.0 s) and the page takes less work in all (2.0 s, the original 2.7 s), but more of it comes in one piece after the first paint |
| A clock on a test page shows another second | `/tests/pages/markdown-tests-md` | It is a clock |
| 2 kB of JavaScript on a page that had none | `/dogfooding/javadoc` and its kind | Markless's code for links |
| "Scroll back to top" takes longer | `/docs/blog` | It was a fault; fixed in the deployed build |
| `/search` downloads 264 kB of JavaScript, the original 254 kB, by the checker's count | 1 page | The checker leaves out what the original fetches ahead |
| 488 to 573 pixels differ, a few letters by a shade | `/blog/archive`, `/__docusaurus/debug` | React splits a line of text with `<!-- -->` and the port does not, so some letters start a fraction of a pixel elsewhere |
| "404. Image not found" in place of StackBlitz's picture | `/docs/playground` | It was a fault; fixed in the deployed build |
| A tab in code is one space; "Toggle word wrap" missing on a phone | `/tests/pages/code-block-tests` | It was a fault; fixed in the deployed build |
| Only the first line of a diagram's error | `/tests/pages/diagrams` | It was a fault; fixed in the deployed build |
| Buttons do nothing | `/tests/pages/markdown-tests-mdx` | It was a fault; fixed in the deployed build |
| The unlisted page the reader is on is not in the sidebar after a link | 4 unlisted test pages | It was a fault; fixed in the deployed build |
| The site's green is another green after a press on the theme button and a link | 7 pages | The original does the same, on docusaurus.io too: its theme button puts the colour generator's green in place of the site's. The checker compared the page with a fresh load |
| "Loading..." for about 0.15 s where a live example will be, after a link, in WebKit | `/docs/markdown-features/code-blocks` | The code editor is fetched when the page needs it. The original shows a gap there for about 0.2 s. The longer times in the report are the page's own clock, which ticks |
| Enter or Space on a summary, or Ctrl+K, "changes nothing" or changes less, in WebKit | `/docs/search`, `/tests/docs/tests/import-bad-package` and six more | Tried by hand on both live sites in WebKit and Firefox: the summary opens and closes to the same height, and the search box opens with the focus in it, alike |
| Taps on a phone: "the old page answered 5 of 5 taps, the new page 0 of 5" | 28 on `/docs/markdown-features/code-blocks`, 12 on `/docs/deployment/github-pages`, 19 on six test pages | The checker counts a tap as answered when every changed line is the original's. The first page has a clock whose seconds are in those lines; `/tests/pages/diagrams` has drawings the original makes in the browser; `x/y/z.html` loses its `.html`. Tapped by hand as an iPhone in WebKit and an Android phone in Chromium: "Yarn", "tab-b" and "GitHub action files" change the same lines on both sites, but for the clock |
| A section of the sidebar "jumps" or moves other parts; a picture of the homepage is 208 px wide, not 200 | `/docs`, `/docs/advanced`, `/` | Measured frame by frame on both sites: the sections open and close over the same 270 to 390 ms, at the same heights to a few pixels. The picture bounces in, on both, and was measured on the way |
| The sidebar's other section is closed after a link, and open on a fresh load | `/docs/advanced/architecture`, `/docs/playground` | So it is on the original: a link into another section closes the one that was open |
| `/someFile.xyz` downloads on the port only, in WebKit | `/tests/pages/markdown-tests-mdx` | Pressed by hand three times each on the port, docusaurus.io and the pinned original: the file downloads every time, on all of them |
| A Word file, a PDF and `someFile.xyz` have another type | `/assets/files/...` | The checker's local server of the original names no type for them. docusaurus.io itself and the port send the same types and the same bytes |
| Footnote links in the test blog's feeds end in another id | `/tests/blog/rss.xml`, `/tests/blog/atom.xml`, `/tests/blog/feed.json` | Left so: Docusaurus makes the id from the folder a site is built in. The port's pages were made in one folder and its feeds in another, so from a feed reader such a link opens the right post at its top, not at the footnote. Three posts of the test blog; the feeds of the blog and the changelog have no footnotes |

**The feel stage** ran in Chromium over twelve pages of build `9171db10` ([run](https://github.com/compiled-run/markless-migrate/actions/runs/51235361611)): 169 findings; and over the homepage of build `d719568d` ([run](https://github.com/compiled-run/markless-migrate/actions/runs/51358897463)): 11, of the same kinds. The 169:

- 72: Back fetches the page again or waits for the network, where the original keeps it.
- 54: the page has arrived before the second press, so that press meets the new page and not the old one.
- 25: while two presses follow each other, a picture's place is empty or the first page shows for up to 0.5 s on the way; or a page comes in more steps than the original's.
- 6: "Home page", then another link at once, on a phone: the homepage is there before the second tap, so its pictures are still arriving when the original has already gone on. The checker counts them as up to 0.7 s later.
- 4: "Reset code to original" took a live example's colours away for up to 3.8 s on a slow network. It was a fault; fixed in the deployed build.
- 3: the first tap on a tab or "Copy code" fetches a file of Markless's first (one round trip).
- 3: the logo in the phone's top bar is made again when the page changes.
- 2: Back, pressed while a page loads, leaves the site (finding 6).

On the deployed build it ran once more for `/docs/markdown-features/code-blocks` ([run](https://github.com/compiled-run/markless-migrate/actions/runs/51389420180)): 8 findings, where that page had 15. "Reset code to original" now changes the page 53 to 86 ms after the press; it still asks for one file first. The other findings are Back, one picture that comes in another step, and one tap on a tab that answers 90 ms later.

### Numbers (2026-12-23, build `c4705cb4`)

Taken from the Cloudflare address beside https://docusaurus.io itself, by the same script on the same GitHub runner, in turns: `node deploy/live-numbers.mjs https://docusaurus.io https://mm-docusaurus-new.long-wildflower-ecf7.workers.dev <route> <out.json> --runs 9` ([run](https://github.com/compiled-run/markless-migrate/actions/runs/51387731445), 17:09 to 17:09 UTC). Medians of 9 visits, of 3 for JavaScript. The paints and the menu are a phone's, with a 4x slower processor and 1.6 Mbit/s; the JavaScript is a desktop visit's, until 3 s after load, from the site's own address.

| Page | | docusaurus.io | The port |
| --- | --- | --- | --- |
| `/` | JavaScript run at load | 1,078.4 kB | 119.3 kB |
| | JavaScript downloaded | 701.7 kB | 253.4 kB |
| | first text or picture, slow phone | 1,404 ms | 764 ms |
| | largest text or picture | 1,404 ms | 764 ms |
| | page loaded | 3,877 ms | 1,597 ms |
| | menu tapped as soon as it shows | never answered, 9 of 9 | 53 ms |
| | menu tapped on a settled page | 49 ms | 49 ms |
| `/docs` | JavaScript run at load | 1,211.7 kB | 120.2 kB |
| | JavaScript downloaded | 766.3 kB | 273.8 kB |
| | first text or picture | 1,412 ms | 772 ms |
| | largest text or picture | 1,412 ms | 836 ms |
| | page loaded | 4,091 ms | 1,552 ms |
| | menu tapped as soon as it shows | never answered, 9 of 9 | 41 ms |
| | menu tapped on a settled page | 52 ms | 51 ms |
| `/docs/installation` | JavaScript run at load | 1,210.3 kB | 123.8 kB |
| | JavaScript downloaded | 942.0 kB | 276.6 kB |
| | first text or picture | 1,256 ms | 760 ms |
| | largest text or picture | 1,256 ms | 816 ms |
| | page loaded | 3,919 ms | 1,061 ms |
| | menu tapped as soon as it shows | never answered, 9 of 9 | 43 ms |
| | menu tapped on a settled page | 51 ms | 51 ms |

"Never answered" is no open menu within 8 s of the tap: the tap comes before Docusaurus's code does, and is not kept. docusaurus.io also fetches 184 kB from Google Tag Manager, its analytics, which the port does not carry. It is not in the table's JavaScript, but it does take part in the original's times; the original without it was not measured.

On a settled homepage the menu answers equally fast on both: in six runs on this day the port was 2 ms later, 1 ms later, 2 ms sooner, 1 ms later, and twice the same.

To quote:

- "At load the Markless port of docusaurus.io's homepage runs 119 kB of JavaScript, where docusaurus.io runs 1,078 kB."
- "The homepage downloads 253 kB of JavaScript, where docusaurus.io downloads 702 kB."
- "On a slow phone the port's homepage shows its first content in 0.76 s, where docusaurus.io takes 1.40 s."
- "A menu button tapped as soon as it shows on a slow phone opens in 53 ms; on docusaurus.io all nine such taps were lost."

### Markless 0.25.0 findings

1. **A new app does not install with npm.** `npm create markless@0.25.0` ends in `ERESOLVE`: the starter asks for `typescript` 7.1.1-rc, and Vite+ 1.3.0 takes `^7.0.0`, which leaves a release candidate out. This port was installed with `npm install --legacy-peer-deps`; Its lockfile leaves two peers out, so `npm ci` refused it until `.npmrc` said `legacy-peer-deps=true`.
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

8. **A link to the page it is on does nothing.** On a tall page at `/same`,

   ```tsx
   <a href="/same">This page</a>
   ```

   pressed at the page's foot leaves it scrolled there, and at `/same#top` the address keeps its `#top`; a browser alone, and an app router, goes to the top. The port's `followToTop` (`lib/site.ts`) does it.

### To take down on Vercel once the docs point here

Nothing was taken down or changed. Neither port asks a Vercel address for anything. Each of these answered 200 on 2026-12-22:

- https://mm-docusaurus-new.vercel.app: the October port.
- https://mm-docusaurus-old.vercel.app: the copy of the original.
- https://mm-docusaurus-embeds.vercel.app: the embeds' trial.
- https://mm-docusaurus.vercel.app: the front door, with the report at `/_migrate/`; this one goes last.

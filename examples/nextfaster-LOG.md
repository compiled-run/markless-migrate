# Migration log: NextFaster to Markless

Status: **every page and action in scope works on Postgres and on SQLite, and speed is measured beside the original** (2026-12-22). This port is
not publicly listed: it stays out of the README's "Ports so far" table and every showcase until the owner says otherwise.
Nothing is deployed.

## What is migrated

| Part | Upstream | Commit | Licence |
| --- | --- | --- | --- |
| Old app | [ethanniser/NextFaster](https://github.com/ethanniser/NextFaster), a shop made to be fast (Next.js 15 canary with partial prerendering and React's compiler, Drizzle on Neon Postgres, Upstash, Vercel Blob, Tailwind 3, Radix, sonner) | `cc38b9983aa2b80f71c8a50e6440cca83deebc6e` | MIT |

`deploy/nextfaster/fetch-old.sh` clones that commit into `deploy/nextfaster/old` (gitignored). It is never edited. The new app
is `examples/nextfaster-markless`, written by hand the way the Markless docs show, on Markless packed from
`origin/integration/ready` (9ed31dbe8, which still calls itself 0.25.0). "Released" below means 0.25.0 from npm.

## Scope

In: home, collections, categories, subcategories (shelves), products, search as you type, cart add, change and remove, sign-up,
sign-in, sign-out, order page, order history.

Out, by the brief: generating products with AI, analytics (Vercel's two scripts).
Out, not part of the shop: `/scan` (a load generator that opens every page) and `/api/debug`.

Changed in form: the original's `<Link>` asks `/api/prefetch-images/<page>` once per link for the pictures of its page. The port
asks once for all links on the screen (`/api/pictures-of`, `lib/ahead.ts`). Link previews have the original's words, sizes and
layout; their picture comes from `/api/preview`, drawn with sharp.

## Running both on this machine

```bash
deploy/nextfaster/fetch-old.sh           # clone and install the original
(cd deploy/nextfaster && npm ci)         # pg and sharp for the scripts
deploy/nextfaster/local.sh data          # a Postgres cluster of its own (port 55462), 103,861 made-up products in both databases and in SQLite
deploy/nextfaster/local.sh old-build && deploy/nextfaster/local.sh old        # http://localhost:47370
deploy/nextfaster/pack-markless.sh <folder of a Markless checkout at 9ed31dbe8>   # into examples/nextfaster-markless/vendor (gitignored)
(cd examples/nextfaster-markless && npm install && npm run build)
deploy/nextfaster/local.sh new postgres  # http://localhost:47380
deploy/nextfaster/local.sh new sqlite    # http://localhost:47381
deploy/nextfaster/local.sh stop && deploy/nextfaster/local.sh db-stop
```

- The original talks to Neon, Upstash and Vercel Blob. `local-services.cjs`, loaded with `--require`, answers all three inside
  its process (the local Postgres, counters in memory, 48 local pictures) and refuses every other host. No hosted service was used.
- `LOCAL_FONTS=1 local.sh old` is for comparing pictures only: the original inlines its styles, and the font addresses in them
  then point at nothing, so as built it downloads its two Geist fonts and never shows them.
- The original keeps its cached queries across builds; `old-build` clears them, or new data would not show.

## What is proved

**a. A shared page never holds a visitor's own things.** Every shared page is the same bytes for everybody; the header asks
`/api/visitor` (private, no-store) for the name and the count. `test/shared-pages.test.ts`, on both databases: 120 visitors at
once, half signed in, each with a cart of their own, ask for the same uncached pages at the same moment, as pages and as the
parts Markless fetches in place. Every answer is the same, sets no cookie, and holds none of the 60 names, tokens or
signatures; each visitor's `/api/visitor`, `/order` and `/order-history` show their own and only their own. The control: a
page under the same cache rule that reads the visitor with `useRequest()` does leak (finding 4), so the test can fail.

**b. Cart changes keep up.** `test/cart.test.ts`, on both databases, every change slowed by 100 to 200 ms: ten presses in one
task add ten; six presses in each of two windows at once are all kept; add and move on at once; the same remove pressed twice,
and removes in two windows; two adds and Sign Out in one task (signing out waits its turn, so nothing comes back after it);
wrong password, then signed in again with an empty cart; and add and remove with scripts off. The cart is one cookie, so
changes take turns through the browser's own lock, shared by all windows; presses made while waiting go in one request.

**c. Speed.** See "Speed" below.

**Looks.** Nine views at 1280 and 390 wide against the original (with its fonts working): three are the
same to the pixel; the other six differ in 0.002 to 0.42% of their pixels, and by more than 10 of 255 levels in at most 0.012%. Repeated on
the measured build. The words, links and pictures of 42 pages are the same but for the count below.

**Feel.** The feel check (`--feel-quick`: desktop size, each page's first controls, 0 and 300 ms added to every request) on
six kinds of page, beside the original:

| Page | Presses compared | Worse than the original | What |
| --- | ---: | ---: | --- |
| Order | 11 | 0 | – |
| Order history | 12 | 2 | Back |
| Product | 14 | 2 | Back |
| Category | 15 | 3 | Back |
| Shelf | 15 | 3 | Back |
| Home | 12 | 2 | Back; a category's pictures end 376 ms later |

The full form (desktop and phone, all kinds of press, two fast presses, 0 and 300 ms) on the same six pages: order and order history
have nothing worse (order history was looked at signed out). On the other four, 25 of 84 presses are worse:

| What | Presses | Why |
| --- | ---: | --- |
| Back, once the next page is there | 11 | Finding 9: about 300 ms, the original at once |
| **Back while the next page is still loading** | 9 | Finding 9 again for five of them. **In the other four, on the home page (ORDER and ORDER HISTORY, both sizes), the visitor leaves the site**: the address only moves when the next page shows, a round trip after the press (finding 12), so Back starts from the page before. The original has moved within 50 ms |
| A second link tapped while the first loads, on a phone | 2 | The original is already on the first link's page, so the second tap lands there; the port still shows the old page and goes to the second link (finding 12) |
| "Add to cart" twice in a row | 2 | The count goes to 1 at 338 ms and to 2 at 638; the original shows 2 at 621. Kept: the first answer comes sooner |
| Home, a category's pictures | 1 | 370 ms later, see below |

- Back: Markless finding 9, one round trip on the first Back of a visit.
- The home page's pictures: over HTTP/1.1, as the check runs, six files travel at once and the code of finding 12 is ahead of them.
- What the check found and the port mends: "Loading..." flashing between two search answers; searches that read the whole table;
  pictures only asked for after the page; moving on when the mouse comes up instead of when it goes down; on a shelf, whose name
  stands in the search box, what that name finds was not there at the first key. The shelf was checked again
  after that, and only Back is left.

## Speed

Harness of `bench/epic-navigation` with this shop's journeys (`deploy/nextfaster/speed`), both on the same Postgres data, HTTP/2 to the
browser, on one machine (Apple M5 Pro). 666 samples, all on the right page. Medians in ms, from the press (or the address) to the
frame that shows the answer; **bold** where the 95% interval of the difference leaves out zero. The mouse rests 200 ms on a link
before it presses, one second after the page appeared, unless a row says "at once". All tables:
[none and 4G](../deploy/nextfaster/speed/results/full.md), [slow 3G](../deploy/nextfaster/speed/results/slow.md),
[slow 3G, urgent files first](../deploy/nextfaster/speed/results/slow-urgent.md).

| Original / port | No delay | 150 ms, 9 Mbit/s (4G-like) | 400 ms, 400 kbit/s (slow 3G-like) |
| --- | ---: | ---: | ---: |
| First load: home | **46** / 58 | 588 / 588 | 1,520 / 1,524 |
| First load: shelf | 52 / 56 | 514 / 584 | **1,476** / 1,532 |
| First load: product | 52 / 52 | 592 / 588 | **1,476** / 1,524 |
| Category to shelf | 29 / 19 | 336 / **38** | 3,871 / 2,687 |
| Category to shelf, at once | 58 / 39 | **315** / 409 | – |
| Shelf to product | 22 / 24 | 140 / **21** | **3,955** / 7,714 |
| Shelf to product, at once | 35 / 38 | 303 / 316 | – |
| Search, first letter | 30 / 34 | 167 / 176 | 5,375 / 6,260 |
| Add to cart, "Item added" | 115 / 116 | 266 / 264 | **3,318** / 6,052 |
| Add to cart, count in the header | 111 / 117 | 270 / **262** | – |
| Product to order | 24 / 40 | 136 / 193 | – |

Whole visits, everything loaded ahead included, original / port: a product page 196 / 97 requests and 1,128 / 813 kB; category to
shelf to product 323 / 155 and 2,123 / 1,368 kB (no delay), 330 / 152 and 1,952 / 1,272 kB (4G), 168 / 108 and 1,361 / 756 kB (slow
3G). The port asks for less in every condition.

**Where the original wins, and why.**

- **Slow 3G, add to cart (3.3 s against 6.1 s).** One second after the page appears neither side's code has arrived. The original's
  form is then an ordinary form: the browser posts it and drops every unfinished download. Markless takes the press and holds it
  until the page's code is there: about 160 kB, on a line shared with two fonts of 115 kB. Traced request by request. Sending urgent
  files first does not help (5.8 s against 0.9 s), so pictures are not the reason. The port's form has an address and works with
  scripts off, but nothing lets it go that way while the code is still coming (finding 13).
- **Slow 3G, shelf to product (4.0 s against 7.7 s).** The original again opens a whole new document and drops what was loading. The
  port's router is awake, stays in place and asks for 20 kB of page, which shares the line equally with the fonts and code still
  coming. With urgent files first it is 0.9 s against 0.8 s: most of the loss is the sharing.
- The fonts weigh on the port alone at this point: the original asks for its two only after its script has run.
- **First load on slow 3G (about 50 ms).** The heading comes 10.7 kB into the port's compressed page and 7.7 kB into the original's:
  more inlined styles (31 kB against 22 before compression) and a list of code files. 3 kB is 60 ms on this line.
- **First load of a shelf on 4G with urgent files first (508 against 590), category to shelf at once on 4G (315 against 409), home
  with no delay (46 against 58).** On a first load the heading is in both documents at the same moment (469 and 471 ms on that
  shelf), but Chromium draws the original's sooner. Why is not known.
- **Shelf to product with a processor 4x slower (46 against 71).** Not traced. Both have everything by then, so it is work at the press.

On 4G the port wins the two presses that matter most in a shop, because the next page is there before the press; the original still
asks for the full page then. Two processes of one build differ by 0 to 3 ms in six of eight comparisons; the others are 15 ms (the
port, category to shelf, no delay) and 50 ms (the original, shelf to product, 4G), with zero inside every interval.
The machine was shared: 17 of the 35 runs of the first table started above the wanted 30% load. Versions of one journey always ran one right after the other.

## Differences on purpose

- A category with an empty shelf: the original counts that shelf as one product (902, where 901 exist). The port says 901.
- A sign in a search only parts words. The original hands it to `to_tsquery` as typed: "abc!" answers 500.
- Searches on Postgres go by the index on the names. The original's query reads the whole table for a word nothing has (173 ms
  with 103,861 products, 2 ms here); like the original, the port keeps each answer for two hours.
- SQLite has no English word list, so it finds words Postgres leaves out as too common ("her").
- Missing pages answer 404. The original answers 200.
- A forged or broken session token is nobody; the original's page fails. Without `AUTH_SECRET` nobody can sign in; the original
  signs with an empty key.
- A form pressed too often says so; the original's answer is an object React cannot show.
- Products that do not exist cannot be added; a cart too big for a cookie says "Your cart is full" instead of losing everything.
- Cart, sign-in and sign-out work with scripts off, and cross-site posts are refused.

## Markless problems found

Each was tried in a small app on released 0.25.0 too; "both" means it does the same there. The port goes around those that
stopped it, and each such place names its number.

| # | What an author sees | Cause, where known | Where |
| --- | --- | --- | --- |
| 1 | `{count} {count === 1 ? 'Product' : 'Products'}` inside an `@if` inside a `@try` shows `901 ` : the second value is silently missing | The server computes the joined text for the arm but never the second slot's own value | both |
| 2 | **A page under a Nitro cache rule can be dead for everybody.** The page and its in-place version (`/_markless/fragment/<page>`) share one cache key. If a link's prefetch comes first, everyone who opens the address gets the in-place version as the whole page: no press works | The router moves the request to the page's path before Nitro's cache makes its key. Value requests skip that cache; page parts do not. CDNs key on the full address and are safe | both |
| 3 | A page under a cache rule goes out uncompressed (251 kB instead of 26) | Nitro answers a cached route before later middleware, and Markless compresses in one | both |
| 4 | A page under a cache rule that reads `useRequest()` shows the first visitor's cookie to all | Nitro strips cookies from the request it hands the page, but `useRequest()` still gives the original. The docs warn about CDNs, not about this cache | ready; released refuses the direct call |
| 5 | A file in `server/` that imports only `nitro/context` stops the build with "Node-only code is reachable from the browser … keep Node work in server-only files", though it is one. Adding any `node:` import makes it build | Not looked into | ready |
| 6 | **A change saved after the visitor moved on is lost.** Press a button that waits and then writes app-wide `shared()` state, follow a link: the next page never gets the write, nor does the first page on return. In the same way the page moved to is not read again when a save from the page before it lands | Not looked into | both |
| 7 | **A dead button.** In a component, a child with a callback prop two `@if`s deep: pressing it throws `Unknown async symbol bound:…` and nothing happens. In a page itself it works | Not looked into | both |
| 8 | Giving state to a server function (`computed(async () => load(asked))`) says "Node-only code is reachable from the browser". It does not say that the argument is the reason. And there is no way to ask a value again by hand | – | ready |
| 9 | **The first Back waits for the server.** Back to the page a visit began on takes a round trip (about 310 ms with 300 ms added); every later Back or Forward takes 4 ms, and so does the original's | Pages reached in place are kept, the page the visit landed on is not | both |
| 10 | `{found.term === asked ? 'ready' : 'loading'}`, where `found` is a loading async value, stays "ready" after `asked` changed: an expression that mixes both is held as a whole | – | both |
| 11 | **Wrong words.** In a component, a list's `@empty` text shows a value of the page around it once the list has been filled and emptied: the search box said "901 Products" | `composition.ts:928` and `instance-scope.ts:1187` give a list's row slots the component's own ids, and forget `emptyArm`, so its ids name the page's values | both |
| 12 | **A page already fetched ahead still waits a round trip at the press.** With `prefetch: { viewport }` or the idle six: 58 ms while no `shared()` state has woken, about 325 ms (300 ms added) once anything has. Here the cart count wakes it on every page | The modules that carry `shared()` values over (`shared-swap`, `kept-swap`, 7.6 kB) are asked for only by a pointer resting on the link or the press (`preloadCode`, "a guess never"), and `fragment-entry.ts` awaits `import('@markless/web/shared-swap')` before it shows the page. A guess could fetch them once: they are the same for every page. It also makes Back leave the site: with 100 ms added, Back within 60 ms of the press goes to the page before the shop, every time; the original never does | both |
| 13 | **On a slow line, a form pressed early waits for the page's code.** `<form method="post" action="…" onSubmit={…}>` pressed before the code has come: with scripts 3 s late it is answered after 3,000 ms, where the same form without `onSubmit` posts after 45 | Holding a press until its code is there is how Markless works; the docs name no way to let a form post by itself until then | both |
| 14 | **The build refuses the most ordinary form handler.** A page whose only state is written by `onSubmit={(event) => { event.preventDefault(); said = 'handled'; }}` stops with `"./inline/sync-policy-core-lazy" is not exported … from package @markless/web` | For a handler this small the bundler writes `import('@markless/web/inline/sync-policy-core-lazy')` into the code (`source-module.ts:2475`), and `packages/web/package.json` exports only `./inline/resumer`. A handler that does more takes another way and builds. The bundler's own test asks for the id but never builds against the packed package | both |

Refused with a clear message, and easily written another way: `picture(x).src` in an attribute (a call may not be read from;
`pictureSrc(x)` is fine), and an address built from `params` passed as a prop and read in a handler (read `location` there).

<details><summary>The small examples</summary>

1 (`pages/case.tsrx`; `load` answers `{ products: 901 }`):

```tsx
const category = computed(async () => load());
<main>
	@try {
		@if (category === null) { <p>none</p> } @else { <h1>{category.products} {category.products === 1 ? 'Product' : 'Products'}</h1> }
	} @catch { <p>Error</p> }
</main>
```

2: a page with `let n = state(0)` and `<button onClick={() => n++}>pressed {n}</button>`, and `routeRules: { '/case': { swr: 7200 } }`.
Ask for `/_markless/fragment/case`, then open `/case` and press.

4: `whoIsThis = async () => useRequest().headers.get('cookie')` in `server/`, shown with `computed(async () => whoIsThis())` on a
page with `swr`. Ask with `cookie: name=ann`, then with `name=bob`: both read ann.

6: `counter = shared(() => { const box = state({ count: 0 }); return { ...box, set(n: number) { box.count = n; } }; }, { scope: 'app' })`;
page one has `<button onClick={() => void setTimeout(() => box.set(5), 400)}>` and a link to page two; both show `{box.count}`.
Press, follow the link within 400 ms: page two shows 0, and page one after it too.

7:

```tsx
export function Child({ onDone }: { readonly onDone: () => void }) @{ <button onClick={() => onDone()}>send</button> }

export function Parent() @{ // used by a page
	let panel = state('gone');
	let member = state(false);
	<div>
		<button onClick={() => (panel = 'open')}>open</button>
		@if (panel !== 'gone') {
			<div>@if (member) { <p>member</p> } @else { <Child onDone={() => (panel = 'closed')} /> }</div>
		}
	</div>
}
```

10: `let asked = state('a'); const found = computed(async () => find(asked));` (`find` answers `{ term }` after 500 ms), a button that
sets `asked = 'b'`, and in a `@try` `<p>{found.term === asked ? 'ready' : 'loading'}</p>`.

13 and 14: a page with `let said = state('nothing')`, `<p>{said}</p>` and the form of 14: does not build. With
`onSubmit={(event) => { event.preventDefault(); void Promise.resolve('handled').then((word) => { said = word; }); }}` it builds; hold every
`.js` answer for 3 s and press.

9 and 12: two pages, each with a link to the other and a header component holding `counter()` from 6 and
`<button onClick={() => box.set(box.count + 1)}>set {box.count}</button>`. Open one, press the button, wait until the page is
idle, add 300 ms to every request, press the link: two code files are asked for at the press and the page shows after 325 ms.
Without the button press: 58 ms. Then Back: 315 ms. Forward and Back again: 4 ms each.

11:

```tsx
export function List() @{
	let items = state<string[]>([]);
	let loading = state(false);
	<div>
		<button onClick={() => (items = ['one'])}>fill</button>
		<button onClick={() => (items = [])}>clear</button>
		@for (const item of items; key item) { <p>{item}</p> } @empty { <p>{loading ? 'Loading...' : 'Nothing found'}</p> }
	</div>
}
// the page: let count = state(901); <h1>{count === 1 ? 'one product' : 'many products'}</h1> <List />
// fill, clear: the list says "many products".
```

</details>

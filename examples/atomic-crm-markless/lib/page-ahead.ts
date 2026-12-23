// A page is there before its link is pressed. An answer of the router's is nine parts Markless' own records and one part what
// is seen, it asks for six links at most, and forgets them after 30 s. So the browser keeps what is seen of the pages it was
// sent, and asks for that alone of the contacts and companies whose links are in view, a few in each request
// (middleware/request.ts `shownOf`). Pressed, a page is shown from it at once; the page itself follows, with the handlers,
// and takes over what was done meanwhile. (The original does as much: react-query shows what it has and asks again.)
import { ahead, atRest, showTab } from './at-once.ts';
import { handOver, withoutMarks } from './drawn.ts';
import { listAddress } from './list-memory.ts';
import { cutMain, shownPath } from './only-rows.ts';
import { keepPlace, takePlace } from './place-kept.ts';

const TOGETHER = 6;
const AT_ONCE = 2;
/** Asked for again when in view or pointed at, and not shown any more. What was written here is dropped at once. */
const OLD = 300_000;
const MOST = 80;
const ROUTERS = 29_000;
/** The pages that may be shown so. A deal's dialog has its own way (lib/deal-ahead.ts). */
const PAGES = /^\/(?:$|(?:contacts|companies|deals|sales)$|(?:contacts|companies)\/\d+\/show$)/;
const RECORD = /^\/(?:contacts|companies)\/\d+\/show$/;

interface Held {
	/** The page's <main>, as the server wrote it. */
	readonly html: string;
	readonly at: number;
	/** This browser's last write when it was asked for (server/http.ts). */
	readonly written: string | undefined;
	/** The router asked for it, and has it, or the browser has: for 30 s its page is there as soon as this would be. */
	readonly routers: boolean;
}
const held = new Map<string, Held>();
const onTheWay = new Map<string, Promise<unknown>>();
/** Asked for by itself, and not there yet. */
const alone = new Set<string>();
/** All that may still bring it. */
const asks = new Map<string, Promise<unknown>[]>();
let writes = 0;
let started = false;
/** Takes away what is shown ahead of its page. */
let shown: (() => void) | undefined;

const written = () => /(?:^|; )atomic_written=(\d+)/.exec(document.cookie)?.[1];
function of(address: string): Held | undefined {
	const one = held.get(address);
	if (!one) return;
	const now = written();
	if (Date.now() - one.at < OLD && (!now || now === one.written)) return one;
	held.delete(address);
}
function keep(address: string, html: string, asked: { writes: number; written: string | undefined }, routers = false): void {
	if (!html || asked.writes !== writes) return;
	held.delete(address);
	held.set(address, { html, at: Date.now(), written: asked.written, routers });
	if (held.size > MOST) held.delete(held.keys().next().value!);
}
const nowAsked = () => ({ writes, written: written() });

/** What the router asks for itself, seen on its way (lib/build.ts `sayBuild`). */
function fromRouter(url: string, answer: Promise<Response>): void {
	const { pathname, search } = new URL(url, location.href);
	const path = pathname.replace('/_markless/fragment', '') || '/';
	if (!PAGES.test(path) || search.endsWith('&')) return;
	const asked = nowAsked();
	void answer.then(async (response) => {
		if (response.ok && !response.redirected) keep(path + search, cutMain(await response.clone().text()), asked, true);
	}).catch(() => {});
}

function ask(paths: readonly string[], priority: RequestPriority): void {
	const asked = nowAsked();
	const answer = (async () => {
		const response = await fetch(`${shownPath()}?of=${paths.join(',')}`, { credentials: 'same-origin', priority });
		if (!response.ok || response.redirected) return;
		for (const [path, html] of Object.entries((await response.json()) as Record<string, string>)) keep(path, html, asked);
	})().catch(() => {});
	for (const path of paths) {
		if (paths.length === 1) alone.add(path);
		const mine: Promise<unknown> = answer.then(() => {
			if (paths.length === 1) alone.delete(path);
			if (onTheWay.get(path) === mine) onTheWay.delete(path);
		});
		onTheWay.set(path, mine);
		const all = asks.get(path) ?? [];
		all.push(mine);
		asks.set(path, all);
		void mine.then(() => asks.get(path) === all && all.splice(all.indexOf(mine), 1) && !all.length && asks.delete(path));
	}
}
const want = (path: string, now = false) => {
	// Pressed: not after the others it was asked for with.
	if (RECORD.test(path) && path !== location.pathname && !of(path) && !(now ? alone : onTheWay).has(path)) ask([path], 'high');
};

/** Goes with its page: the router keeps the elements two pages share, but never the state of the one left. */
const stateOf = () => document.querySelector<HTMLElement>('script[type="markless/state"]');

/** A hidden page says nothing: what looks a text up finds it once, in the page shown. The call it gives puts the texts back, also
 * those of elements the next page keeps. */
function withoutText(page: HTMLElement): () => void {
	const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
	const texts: [Text, string][] = [];
	while (walker.nextNode()) {
		const text = walker.currentNode as Text;
		if (text.data.trim() && !/^(?:SCRIPT|STYLE|TEXTAREA)$/.test(text.parentElement?.tagName ?? '')) texts.push([text, text.data]);
	}
	for (const [text] of texts) text.data = '';
	return () => {
		for (const [text, data] of texts) if (!text.data) text.data = data;
	};
}

/** Under the bars, until the page itself is there. The page being left is only hidden, and this one stands after all of it: Markless
 * finds the parts of a page it has yet to wake by counting its nodes. */
function show(address: string, html: string): void {
	const root = document.querySelector<HTMLElement>('#root');
	const main = root?.querySelector<HTMLElement>(':scope > main');
	const drawn = new DOMParser().parseFromString(html, 'text/html').querySelector('main');
	const state = stateOf();
	if (!root || !main || !drawn || !state) return;
	shown?.();
	const { body } = document;
	const next = withoutMarks(drawn);
	// From its top, but not scrolled there: how far the page left was scrolled is still to be kept, for Back.
	const { scrollY } = window;
	if (scrollY) {
		for (const el of [root, next]) el.style.cssText = `position: relative; top: ${scrollY}px;`;
		body.style.minHeight = `${scrollY + innerHeight}px`;
	}
	main.hidden = true;
	const textBack = withoutText(main);
	const tabBack = showTab(root.querySelector('header'), address.replace(/\?.*/, ''));
	body.append(next);
	const stop = handOver(next, next, state, () => {
		tidy();
		return location.pathname + location.search === address ? document.querySelector<HTMLElement>('#root > main') : null;
	});
	function tidy(): void {
		stop();
		next.remove();
		main!.hidden = false;
		textBack();
		root!.removeAttribute('style');
		body.style.minHeight = '';
		if (shown === undo) shown = undefined;
	}
	function undo(): void {
		tidy();
		tabBack();
	}
	shown = undo;
}

const linkOf = (event: Event): HTMLAnchorElement | undefined => {
	const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
	return link && link.origin === location.origin && !link.target && !link.hasAttribute('download') && !link.hash ? link : undefined;
};

/** Nothing behind the sign-in is asked for any more. */
const signedOut = (event: Event) => (event as CustomEvent<string>).detail === '/api/auth/logout';

/** How many pages of the links in view are asked for whole, and how long the browser keeps an answer (middleware/request.ts). */
const WHOLE = 8;
const BROWSER_KEEPS = 28_000;
const wholeAsked = new Map<string, number>();
const inView = (el: Element) => {
	const box = el.getBoundingClientRect();
	return box.width > 0 && box.bottom > 0 && box.top < innerHeight;
};
/** A phone's pages have more than their <main>, and nothing rests on a link before it is pressed: the pages of the bar, and those
 * of the first links in view. */
function phoneAddresses(): string[] {
	const bar = [...document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="CRM navigation"] a[href]')].map((link) => listAddress(link.pathname));
	const links = [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].filter((link) => /^\/(?:contacts|companies)\/\d+\/(?:show|notes\/\d+)$/.test(link.pathname) && inView(link));
	return [...bar, ...new Set(links.slice(0, 40).map((link) => link.pathname))].slice(0, bar.length + WHOLE);
}
/** The forms one may go on to, whose fields cannot be shown before the page itself is there; and a user's row, which is no link. */
function formAddresses(): string[] {
	const links = [...document.querySelectorAll<HTMLAnchorElement>('main a[href], [data-slot="dialog-content"] a[href]')].filter((link) => /^\/(?:contacts|companies|deals)\/\d+$/.test(link.pathname) && inView(link)).map((link) => link.pathname);
	const rows = [...document.querySelectorAll<HTMLElement>('tr[data-ahead]')].filter(inView).map((row) => row.dataset.ahead!);
	return [...new Set([...links, ...rows])].slice(0, WHOLE);
}
const code = new Set<string>();
/** The code a page is waited for with. Its files keep their names for good, so the browser has each from then on. */
async function codeOf(page: string): Promise<void> {
	const files = [...page.matchAll(/<link rel="modulepreload" href="(\/build\/[^"]+)"/g)].map((link) => link[1]!).filter((file) => !code.has(file));
	for (const file of files) code.add(file);
	await Promise.all(files.map((file) => new Promise<void>((done) => {
		const link = Object.assign(document.createElement('link'), { rel: 'modulepreload', href: file, crossOrigin: 'anonymous', fetchPriority: 'low' });
		link.onload = link.onerror = (event) => {
			if ((event as Event).type === 'error') code.delete(file);
			link.remove();
			done();
		};
		document.head.append(link);
	})));
}
/** The router's own code for changing pages has been asked for: it fetches that with the first page it is asked for ahead. */
let routerReady = false;
/** Asked for one after another once the page is at rest: the router finds them in the browser's cache. */
function wholePagesAhead(addresses: () => string[]): () => void {
	let gone = false;
	let timer = 0;
	const look = async () => {
		if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData || document.hidden) return;
		for (const address of addresses()) {
			if (gone) return;
			if (address === location.pathname + location.search || Date.now() - (wholeAsked.get(address) ?? 0) < BROWSER_KEEPS) continue;
			wholeAsked.set(address, Date.now());
			if (!routerReady) {
				routerReady = true;
				ahead(address);
				continue;
			}
			await fetch(`/_markless/fragment${address}`, { credentials: 'same-origin', priority: 'low' }).then((page) => page.text()).then(codeOf).catch(() => wholeAsked.delete(address));
		}
	};
	const soon = (ms: number) => {
		clearTimeout(timer);
		timer = window.setTimeout(() => void look(), ms);
	};
	const scrolled = () => soon(300);
	const wrote = (event: Event) => {
		wholeAsked.clear();
		if (!signedOut(event)) soon(1500);
	};
	addEventListener('scroll', scrolled, { passive: true });
	addEventListener('atomicwrote', wrote);
	const still = atRest(() => soon(0), 400);
	return () => {
		gone = true;
		still();
		clearTimeout(timer);
		removeEventListener('scroll', scrolled);
		removeEventListener('atomicwrote', wrote);
	};
}

/** On the layouts' root. */
export const pagesAhead = (_root: HTMLElement) => {
	if (matchMedia('(max-width: 767px)').matches) return wholePagesAhead(phoneAddresses);
	if (!started) {
		started = true;
		(window as { atomicPiece?: typeof fromRouter }).atomicPiece = fromRouter;
		addEventListener('atomicwrote', () => {
			writes++;
			held.clear();
			onTheWay.clear();
		});
	}
	let timer = 0;
	let gone = false;
	const look = async () => {
		if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData || document.hidden) return;
		const paths = [...new Set([...document.querySelectorAll<HTMLAnchorElement>('main a[href$="/show"]')]
			.map((link) => ({ path: link.pathname, box: link.getBoundingClientRect() }))
			.filter(({ path, box }) => RECORD.test(path) && path !== location.pathname && box.width && box.bottom > 0 && box.top < innerHeight * 1.5)
			.sort((a, b) => a.box.top - b.box.top)
			.map(({ path }) => path))];
		for (let i = 0; i < paths.length && !gone; i += TOGETHER * AT_ONCE) {
			const some = paths.slice(i, i + TOGETHER * AT_ONCE).filter((path) => !of(path) && !onTheWay.has(path));
			for (let j = 0; j < some.length; j += TOGETHER) ask(some.slice(j, j + TOGETHER), 'low');
			await Promise.all(some.map((path) => onTheWay.get(path)));
		}
	};
	const soon = (ms = 150) => {
		clearTimeout(timer);
		timer = window.setTimeout(() => void look(), ms);
	};
	let hover = 0;
	const over = (event: Event) => {
		clearTimeout(hover);
		const link = linkOf(event);
		if (link) hover = window.setTimeout(want, 40, link.pathname);
	};
	const down = (event: Event) => {
		const link = linkOf(event);
		if (link) want(link.pathname, true);
	};
	const press = (event: MouseEvent) => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = linkOf(event);
		if (!link) return;
		const address = link.search ? link.pathname + link.search : listAddress(link.pathname);
		const another = PAGES.test(link.pathname) && address !== location.pathname + location.search && link.pathname !== location.pathname;
		if (another) keepPlace();
		takePlace(link);
		if (!another) return;
		const there = of(address);
		if (there?.routers && Date.now() - there.at < ROUTERS) return;
		if (there) {
			show(address, there.html);
			// A press that another listener stopped is not the router's either: no page comes, and this one goes again.
			setTimeout(() => {
				if (reached !== event) shown?.();
			});
			return;
		}
		const from = location.href;
		const state = stateOf();
		for (const one of asks.get(address) ?? []) void one.then(() => {
			const late = of(address);
			// Unless the page itself was first, or something else was pressed.
			if (late && latest === address && !shown && state?.isConnected && (location.href === from || location.pathname + location.search === address)) show(address, late.html);
		});
	};
	let latest = '';
	let reached: Event | undefined;
	const reach = (event: Event) => {
		reached = event;
	};
	const pressed = (event: MouseEvent) => {
		const link = linkOf(event);
		if (link) latest = link.search ? link.pathname + link.search : listAddress(link.pathname);
	};
	const back = () => {
		latest = '';
		shown?.();
	};
	const scrolled = (event: Event) => {
		if (!signedOut(event)) soon();
	};
	const stopForms = wholePagesAhead(formAddresses);
	addEventListener('click', pressed, true);
	addEventListener('click', press, true);
	document.addEventListener('click', reach, true);
	addEventListener('popstate', back, true);
	addEventListener('scroll', scrolled, { passive: true });
	addEventListener('atomicwrote', scrolled);
	document.addEventListener('pointerover', over, { passive: true });
	document.addEventListener('pointerdown', down, { passive: true, capture: true });
	document.addEventListener('focusin', over);
	soon(30);
	return () => {
		gone = true;
		stopForms();
		clearTimeout(timer);
		clearTimeout(hover);
		removeEventListener('click', pressed, true);
		removeEventListener('click', press, true);
		document.removeEventListener('click', reach, true);
		removeEventListener('popstate', back, true);
		removeEventListener('scroll', scrolled);
		removeEventListener('atomicwrote', scrolled);
		document.removeEventListener('pointerover', over);
		document.removeEventListener('pointerdown', down, { capture: true });
		document.removeEventListener('focusin', over);
	};
};

import { navigate } from '@markless/router';
import { pictureSet } from './pictures.ts';

const fetched = new Set<string>();

function fetchPicture(srcset: string): void {
	if (!srcset || fetched.has(srcset)) return;
	fetched.add(srcset);
	const img = new Image();
	img.fetchPriority = 'low';
	img.decoding = 'async';
	img.srcset = srcset;
}

/** The original fetches the big picture of every product card on the page, last in line. Here only of the cards on the screen. */
export function fetchAhead(cards: HTMLElement): () => void {
	const seen = new IntersectionObserver((entries) => {
		for (const { isIntersecting, target } of entries) {
			if (!isIntersecting) continue;
			seen.unobserve(target);
			fetchPicture((target as HTMLElement).dataset.picture ?? '');
		}
	});
	for (const card of cards.querySelectorAll('[data-picture]')) seen.observe(card);
	return () => seen.disconnect();
}

/** The small pictures at the top of the pages this document has links to, by address. */
const picturesOf = new Map<string, string[]>();
const LINKS = 'a[href^="/"]:not([data-picture], [href^="/order"], [href="/"])';

async function learnPictures(paths: string[]): Promise<void> {
	for (const path of paths) picturesOf.set(path, []);
	const query = new URLSearchParams(paths.map((path) => ['of', path]));
	const response = await fetch(`/api/pictures-of?${query}`, { priority: 'low' });
	if (!response.ok) return;
	const lists = (await response.json()) as string[][];
	for (const [i, path] of paths.entries()) picturesOf.set(path, lists[i] ?? []);
}

/**
 * What the original's own <Link> adds to a link. Its page's pictures start once the pointer is over it: which ones is asked
 * when the link has been on the screen for 300 ms, here in one request for all of them. And the page moves on when the mouse
 * goes down, not when it comes up.
 */
export function quickLinks(shell: HTMLElement): () => void {
	const done = new AbortController();
	const { signal } = done;
	const inView = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
	const seen = new IntersectionObserver((entries) => {
		for (const { isIntersecting, target } of entries) {
			const path = new URL((target as HTMLAnchorElement).href).pathname;
			if (isIntersecting && !picturesOf.has(path)) inView.add(path);
			else inView.delete(path);
		}
		clearTimeout(timer);
		if (inView.size === 0) return;
		timer = setTimeout(() => {
			const paths = [...inView].sort();
			inView.clear();
			void learnPictures(paths).catch(() => {});
		}, 300);
	});
	if (!saving) for (const link of shell.querySelectorAll(LINKS)) seen.observe(link);

	const linkOf = (event: Event) =>
		(event.target as Element).closest<HTMLAnchorElement>('a[href^="/"]');
	// Only a pointer that rests: one passing over a list of links should not load every page's pictures.
	let resting: ReturnType<typeof setTimeout> | undefined;
	const picturesFor = (link: HTMLAnchorElement | null) => {
		for (const image of (link && picturesOf.get(link.pathname)) || [])
			fetchPicture(pictureSet(image, 48));
	};
	shell.addEventListener(
		'pointerover',
		(event) => {
			clearTimeout(resting);
			const link = linkOf(event);
			if (link) resting = setTimeout(() => picturesFor(link), 50);
		},
		{ signal },
	);
	let gone: HTMLAnchorElement | null = null;
	shell.addEventListener(
		'mousedown',
		(event) => {
			gone = null;
			if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
				return;
			const link = linkOf(event);
			if (!link || link.pathname === location.pathname) return;
			gone = link;
			void navigate(link.pathname);
			// After the page's own code, which would wait in line behind them.
			clearTimeout(resting);
			resting = setTimeout(() => picturesFor(link), 20);
		},
		{ signal },
	);
	// The click that ends the press has nothing left to do.
	shell.addEventListener(
		'click',
		(event) => {
			if (gone && linkOf(event) === gone) event.preventDefault();
			gone = null;
		},
		{ signal, capture: true },
	);
	return () => {
		done.abort();
		seen.disconnect();
		clearTimeout(timer);
		clearTimeout(resting);
	};
}

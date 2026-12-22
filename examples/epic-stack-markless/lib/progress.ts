// The original's EpicProgress (app/components/progress-bar.tsx): a bar across the top and a spinner while a navigation
// or a form's submit takes longer than 600 ms, shown for at least 400 ms. The element is the document's own
// (document.tsrx), so it stays while the page under it changes.
import { MARKLESS_ROUTER_RENDERED_EVENT, navigate } from '@markless/router';
import sprite from '../assets/sprite.svg?url';
import { askAgain } from './again.ts';
import { leaveMenu } from './menu.ts';
import { searchAnswered, searchSent } from './searching.ts';
import { watchToasts } from './toast.ts';

type Phase = 'idle' | 'submitting' | 'loading';
const DELAY = 600;
const MIN_DURATION = 400;
const base = 'bg-foreground h-full';
const pace = 'duration-500 ease-in-out';

let phase: Phase = 'idle';
let shown = false;
let complete = true;
let timer: ReturnType<typeof setTimeout> | undefined;
let least = 0;
let run = 0;

function draw() {
	const bar = document.querySelector<HTMLElement>('body > [role="progressbar"]');
	const fill = bar?.firstElementChild;
	if (!bar || !fill) return;
	if (shown) {
		bar.removeAttribute('aria-hidden');
		bar.setAttribute('aria-valuetext', 'Loading');
		if (!fill.nextElementSibling) {
			fill.insertAdjacentHTML(
				'afterend',
				`<div class="absolute flex items-center justify-center"><svg class="size-5 inline self-center text-foreground m-1 animate-spin" aria-hidden="true"><use href="${sprite}#update"></use></svg></div>`,
			);
		}
	} else {
		bar.setAttribute('aria-hidden', 'true');
		bar.removeAttribute('aria-valuetext');
		fill.nextElementSibling?.remove();
	}
	fill.className =
		phase === 'idle'
			? complete
				? `${base} w-0 ${pace} transition-none`
				: `${base} ${pace} w-full opacity-0 transition-all`
			: shown
				? `${base} ${pace} ${phase === 'submitting' ? 'w-5/12' : 'w-8/12'}`
				: `${base} w-0 ${pace}`;
}

function setShown(next: boolean) {
	if (shown === next) return;
	shown = next;
	if (shown) complete = false;
	draw();
	const fill = document.querySelector('body > [role="progressbar"]')?.firstElementChild;
	void Promise.allSettled((fill?.getAnimations() ?? []).map(({ finished }) => finished)).then(() => {
		if (shown || complete) return;
		complete = true;
		draw();
	});
}

function setPhase(next: Phase) {
	const was = phase;
	phase = next;
	draw();
	if (next !== 'idle' && was === 'idle' && !shown) {
		clearTimeout(timer);
		timer = setTimeout(() => {
			least = Date.now() + MIN_DURATION;
			setShown(true);
		}, DELAY);
	} else if (next === 'idle') {
		clearTimeout(timer);
		if (shown) timer = setTimeout(() => setShown(false), Math.max(0, least - Date.now()));
	}
}

/** Shows the bar as submitting while `work` runs; a navigation it ends in goes on as loading. */
export async function submitting<T>(work: Promise<T>): Promise<T> {
	const mine = ++run;
	setPhase('submitting');
	try {
		return await work;
	} finally {
		// The page the answer sends to is asked for next: the bar goes on from submitting to loading.
		setTimeout(() => run === mine && setPhase('idle'), 50);
	}
}

/** The page is loading until `work` ends or the router has shown the next page. */
function loading(work?: Promise<unknown>) {
	const mine = ++run;
	setPhase('loading');
	void work?.catch(() => {}).then(() => run === mine && setPhase('idle'));
}

/** Goes to a page in place, with the bar. */
export function go(href: string) {
	const work = navigate(href);
	loading(work);
	return work;
}

let watching = false;
/**
 * Follows the router's navigations. For a link press it fetches the next page first, navigates after, and announces when
 * that page is on the screen; a search form, back and forward fetch during the browser's own navigation. Every page's
 * layout asks for this; the first starts it.
 */
export function watchNavigation() {
	if (watching) return;
	watching = true;
	// The page shown as the press begins: one fetched ahead is shown, and is in the address, before the listener below runs.
	let shownAt = location.pathname + location.search;
	let rendered = '';
	let traversing = false;
	addEventListener(
		'click',
		(event) => {
			shownAt = location.pathname + location.search;
			traversing = false;
			rendered = '';
			const item = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('[role="menu"] a[href]');
			if (item && elsewhere(new URL(item.href))) leaveMenu(item);
		},
		true,
	);
	watchToasts();
	const elsewhere = (url: URL) => url.origin === location.origin && url.pathname + url.search !== shownAt;
	addEventListener('click', (event) => {
		const anchor = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
		// The router has taken the press when it is prevented; the user menu's trigger is a link that opens a menu.
		if (!anchor || !event.defaultPrevented || anchor.hasAttribute('aria-haspopup')) return;
		const url = new URL(anchor.href);
		// A page fetched ahead can be on the screen already: nothing is loading then.
		if (elsewhere(url)) rendered !== url.pathname + url.search && loading();
		// A link to the page already shown: the router keeps the page; the original's loads it again and goes back to its top,
		// but for a link that keeps the scroll position (<Link scroll={false}>, the original's preventScrollReset).
		else if (url.origin === location.origin && !url.hash) {
			askAgain();
			if (anchor.dataset.marklessRouterScroll !== 'manual') scrollTo(0, 0);
		}
	});
	// The same search once more. Read before the router takes the submit.
	addEventListener(
		'submit',
		(event) => {
			const form = event.target as HTMLFormElement;
			const words = new FormData(form).get('search');
			if (words === null || form.method !== 'get') return;
			searchSent();
			if (new URL(form.action).pathname !== location.pathname) return;
			if (words === (new URLSearchParams(location.search).get('search') ?? '')) askAgain();
		},
		true,
	);
	const { navigation } = window as unknown as { navigation?: EventTarget & { transition: { finished: Promise<unknown> } | null } };
	const autofocus = () => document.querySelector('[autofocus]');
	let focused: Element | null = null;
	let field: Element | null = null;
	navigation?.addEventListener('navigate', (event) => {
		traversing = (event as unknown as { navigationType: string }).navigationType === 'traverse';
		focused = document.activeElement;
		field = autofocus();
		// The transition is there once every listener has run.
		setTimeout(() => {
			if (navigation.transition && rendered !== location.pathname + location.search) loading(navigation.transition.finished);
		});
	// A press called off by Back or Forward shows no new page: the bar ends with the navigation. One called off by another press
	// goes on, for that one.
	const over = () =>
		setTimeout(() => {
			if (phase !== 'loading' || navigation?.transition) return;
			run++;
			setPhase('idle');
		});
	navigation?.addEventListener('navigatesuccess', over);
	navigation?.addEventListener('navigateerror', () => traversing && over());
	});
	document.addEventListener(MARKLESS_ROUTER_RENDERED_EVENT, () => {
		// The router moves the focus to the page's autofocus field. The original does so for a field that is new on the page;
		// one that was there already (the box of a search) leaves the focus where it was, on the button pressed.
		rendered = location.pathname + location.search;
		searchAnswered();
		const kept = focused as HTMLElement | null;
		focused = null;
		if (kept?.isConnected && kept !== document.body && field && document.activeElement === field && kept !== field) kept.focus({ preventScroll: true });
		// The user menu's item that led here is gone with its menu: the focus goes back to the menu's button, as when it closes.
		if (kept && !kept.isConnected && kept.matches('[role="menuitem"]') && document.activeElement === document.body) document.getElementById('user-menu-trigger')?.focus({ preventScroll: true });
		if (phase !== 'loading') return;
		run++;
		setPhase('idle');
	});
}

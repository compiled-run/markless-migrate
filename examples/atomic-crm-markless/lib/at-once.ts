// Behaviour on the layouts' root: a control that asks the server for the next page looks, from the press on, as that page
// will show it, as the original's does while its data is on the way: the tab of the bars, a filter, a page number, a
// company's tab. What it leads to is asked for from the moment the pointer rests on it (`data-ahead`: its address), as
// the router does for links. The page that comes draws the same again.
import { listAddress } from './list-memory.ts';
import { button } from './ui.ts';

const tokens = (of: string, not: string) => of.split(' ').filter((t) => !not.split(' ').includes(t));
const [ON, OFF] = [button('secondary', 'sm'), button('ghost', 'sm')];
const FILTER = [tokens(ON, OFF), tokens(OFF, ON)] as const;
const PAGE = [tokens(button('outline', 'icon'), button('ghost', 'icon')), tokens(button('ghost', 'icon'), button('outline', 'icon'))] as const;
const CROSS = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m15 9-6 6"></path><path d="m9 9 6 6"></path></svg>';

function dress(el: Element, on: boolean, [whenOn, whenOff]: readonly [string[], string[]]): void {
	el.classList.remove(...(on ? whenOff : whenOn));
	el.classList.add(...(on ? whenOn : whenOff));
}
const SOON = 'data-soon';
/** The mark put in at the press goes in the moment the list's own is there: its page may stay and change only what differs. */
function markSoon(filter: Element): void {
	filter.insertAdjacentHTML('beforeend', CROSS);
	const mark = filter.lastElementChild!;
	mark.setAttribute(SOON, '');
	const own = new MutationObserver(() => {
		if (mark.isConnected && !filter.querySelector(`.lucide-circle-x:not([${SOON}])`)) return;
		mark.remove();
		own.disconnect();
	});
	own.observe(filter, { childList: true, subtree: true });
}
function setFilter(filter: Element, on: boolean): void {
	if (filter.classList.contains('bg-secondary') === on) return;
	dress(filter, on, FILTER);
	const cross = filter.querySelector('.lucide-circle-x');
	if (cross?.hasAttribute(SOON) && !on) cross.remove();
	else if (cross) (cross.parentElement!.matches('span') ? cross.parentElement! : cross).toggleAttribute('hidden', !on);
	else if (on) markSoon(filter);
}
/** The pressed link gets the look of the one that has it now, which gets the other look. */
function trade(pressed: Element, all: Element[], isOn: (el: Element) => boolean): void {
	const on = all.find(isOn);
	if (on && on !== pressed) [pressed.className, on.className] = [on.className, pressed.className];
}

/** The header's tab of an address looks as the one shown; the call it gives puts it back. */
export function showTab(header: Element | null, path: string): () => void {
	const tabs = [...(header?.querySelectorAll(':scope nav a[href]') ?? [])];
	const on = (a: Element) => a.classList.contains('text-secondary-foreground') && !a.classList.contains('border-transparent');
	const was = tabs.find(on);
	const next = tabs.find((a) => a.getAttribute('href') === `/${path.split('/')[1]}`);
	if (!was || !next || was === next) return () => {};
	trade(next, tabs, on);
	return () => trade(was, tabs, on);
}

/** Asks for a page ahead, as the router does when a link to it gets the focus. */
export function ahead(href: string): void {
	const link = document.createElement('a');
	link.href = href;
	link.hidden = true;
	document.body.append(link);
	link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
	link.remove();
}

/** So long after the page has come to rest: a press that wakes it goes first. The call it gives lets it be. */
export function atRest(run: () => void, ms: number): () => void {
	let gone = false;
	let wait: ReturnType<typeof setTimeout> | undefined;
	const rest = () => {
		if (!gone) wait = setTimeout(run, ms);
	};
	if ('requestIdleCallback' in window) requestIdleCallback(rest, { timeout: 1000 });
	else rest();
	return () => {
		gone = true;
		clearTimeout(wait);
	};
}

/** On the link to what a page is most often left for, a record's form: asked for ahead, as the original has the record already. */
export const askedAhead = (link: HTMLAnchorElement) => atRest(() => ahead(link.href), 100);

/** A tab whose panel the server sends is marked chosen as it is pressed. False for the one chosen already: a press on that does nothing. */
export function chooseTab(id: string): boolean {
	const choice = document.getElementById(id);
	if (!choice || choice.getAttribute('aria-selected') === 'true') return false;
	for (const one of choice.closest('[role="tablist"]')!.querySelectorAll('[role="tab"]')) {
		one.setAttribute('aria-selected', String(one === choice));
		one.toggleAttribute('data-active', one === choice);
		one.setAttribute('tabindex', one === choice ? '0' : '-1');
	}
	return true;
}

/** How long after leaving a page it is asked for, so that this does not compete with the page the visitor is waiting for. */
const AFTER = 500;
const address = () => location.pathname + location.search;
let shown = '';
let leaving: ReturnType<typeof setTimeout> | undefined;
/**
 * The page being left is there at once when the visitor comes back to it, as in the original: the browser keeps it for 30 s
 * (middleware/request.ts), and one it no longer has, or never had because it came as a whole document, is asked for now. Called
 * where a page may be left; the router may have written the new address by then, so the one shown is kept here.
 */
function keepLeft(tries = 40): void {
	clearTimeout(leaving);
	leaving = setTimeout(() => {
		const left = shown;
		shown = address();
		// The address changes when the next page is there, which takes as long as the connection does.
		if (left === shown) return tries ? keepLeft(tries - 1) : undefined;
		if (!left || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
		fetch(`/_markless/fragment${left}`, { credentials: 'same-origin', priority: 'low' }).then((page) => page.text()).catch(() => {});
	}, AFTER);
}
const back = () => keepLeft();

/** Leads to where one is. */
const CHOSEN = '[role="tab"][aria-selected="true"]';

export const atOnce = (_root: HTMLElement) => {
	const press = (event: MouseEvent) => {
		// The router goes to a page by a click on a link, also from code.
		if ((event.target as Element).closest?.('a[href]')) keepLeft();
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const target = event.target as Element;
		const tab = target.closest('header nav a[href], nav[aria-label="CRM navigation"] a[href]');
		if (tab) trade(tab, [...tab.closest('nav')!.querySelectorAll('a[href]')], (a) => (tab.closest('header') ? a.classList.contains('text-secondary-foreground') && !a.classList.contains('border-transparent') : !a.classList.contains('text-muted-foreground')));
		const filter = target.closest('[data-filter]');
		if (filter) {
			const on = !filter.classList.contains('bg-secondary');
			// One of its group at a time.
			for (const other of filter.parentElement!.querySelectorAll('[data-filter]')) setFilter(other, on && other === filter);
		}
		const page = target.closest('[data-pagination] a');
		if (page) {
			const numbers = [...page.closest('ul')!.querySelectorAll('a[data-active]')];
			const at = numbers.findIndex((a) => a.getAttribute('data-active') === 'true');
			const step = { 'Go to previous page': -1, 'Go to next page': 1 }[page.getAttribute('aria-label') ?? ''];
			const next = step ? numbers.find((a) => Number(a.textContent) === Number(numbers[at]?.textContent) + step) : page;
			if (next && next !== numbers[at])
				for (const [a, on] of [[numbers[at], false], [next, true]] as const) {
					if (!a) continue;
					dress(a, on, PAGE);
					a.setAttribute('data-active', String(on));
					if (on) a.setAttribute('aria-current', 'page');
					else a.removeAttribute('aria-current');
				}
		}
	};
	let resting: ReturnType<typeof setTimeout> | undefined;
	const over = (event: PointerEvent) => {
		clearTimeout(resting);
		if (event.pointerType !== 'mouse') return;
		const el = (event.target as Element).closest<HTMLElement>('[data-ahead], header nav a[href]');
		if (!el || el.matches(CHOSEN)) return;
		// A bar's tab leads to its list as it was left (lib/list-memory.ts); the router asks ahead for the bare address only.
		const to = el.dataset.ahead ?? listAddress((el as HTMLAnchorElement).pathname);
		if (to !== el.getAttribute('href')) resting = setTimeout(() => ahead(to), 65);
	};
	const reach = (event: Event) => {
		const el = (event.target as Element).closest?.<HTMLElement>('[data-ahead]');
		if (el && !el.matches(CHOSEN)) ahead(el.dataset.ahead!);
	};
	shown ||= address();
	addEventListener('popstate', back);
	document.addEventListener('click', press, true);
	document.addEventListener('pointerover', over);
	document.addEventListener('pointerdown', reach);
	document.addEventListener('focusin', reach);
	return () => {
		clearTimeout(resting);
		removeEventListener('popstate', back);
		document.removeEventListener('click', press, true);
		document.removeEventListener('pointerover', over);
		document.removeEventListener('pointerdown', reach);
		document.removeEventListener('focusin', reach);
	};
};

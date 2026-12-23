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
function setFilter(filter: Element, on: boolean): void {
	if (filter.classList.contains('bg-secondary') === on) return;
	dress(filter, on, FILTER);
	const cross = filter.querySelector('.lucide-circle-x');
	if (cross) (cross.parentElement!.matches('span') ? cross.parentElement! : cross).toggleAttribute('hidden', !on);
	else if (on) filter.insertAdjacentHTML('beforeend', CROSS);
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

export const atOnce = (_root: HTMLElement) => {
	const press = (event: MouseEvent) => {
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
		const choice = target.closest('[role="tab"][data-ahead]');
		if (choice)
			for (const one of choice.parentElement!.querySelectorAll('[role="tab"]')) {
				one.setAttribute('aria-selected', String(one === choice));
				one.toggleAttribute('data-active', one === choice);
				one.setAttribute('tabindex', one === choice ? '0' : '-1');
			}
	};
	let resting: ReturnType<typeof setTimeout> | undefined;
	const over = (event: PointerEvent) => {
		clearTimeout(resting);
		if (event.pointerType !== 'mouse') return;
		const el = (event.target as Element).closest<HTMLElement>('[data-ahead], header nav a[href]');
		if (!el) return;
		// A bar's tab leads to its list as it was left (lib/list-memory.ts); the router asks ahead for the bare address only.
		const to = el.dataset.ahead ?? listAddress((el as HTMLAnchorElement).pathname);
		if (to !== el.getAttribute('href')) resting = setTimeout(() => ahead(to), 65);
	};
	const reach = (event: Event) => {
		const el = (event.target as Element).closest?.<HTMLElement>('[data-ahead]');
		if (el) ahead(el.dataset.ahead!);
	};
	document.addEventListener('click', press, true);
	document.addEventListener('pointerover', over);
	document.addEventListener('pointerdown', reach);
	document.addEventListener('focusin', reach);
	return () => {
		clearTimeout(resting);
		document.removeEventListener('click', press, true);
		document.removeEventListener('pointerover', over);
		document.removeEventListener('pointerdown', reach);
		document.removeEventListener('focusin', reach);
	};
};

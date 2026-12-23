// The original's toaster (sonner 2.0.7, top-center, with a close button), one for the whole document, so a toast stays while
// the page under it changes. Every page has the place for them and brings its toast in an attribute (components/toaster.tsrx). As
// sonner: it comes in on the next frame, goes after four seconds, waits while the pointer is on it or the tab is hidden,
// stacks (three in view, spread out under the pointer), goes at its close button or a swipe up, each with its animation.
import type { Toast } from '../server/toast.ts';

const LIFETIME = 4000;
const UNMOUNT = 200;
const GAP = 14;
const SWIPE = 45;
type Shown = { toast: Toast; li: HTMLLIElement; left: number; since: number; timer?: ReturnType<typeof setTimeout>; height: number; offset: number; removed: boolean };

let shown: Shown[] = [];
let expanded = false;
let holding = false;
let stack: HTMLOListElement | undefined;
const met = new Set<string>();

const icons: Record<string, string> = {
	success: 'M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z',
	error: 'M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z',
};
const host = () => document.querySelector<HTMLElement>('section[aria-label^="Notifications"]');
const element = <T extends HTMLElement>(html: string) => {
	const t = document.createElement('template');
	t.innerHTML = html;
	return t.content.firstElementChild as T;
};

/** Before a toast goes in: its close button would fade over from no colour. */
const colour = (ol: HTMLElement) => (ol.dataset.sonnerTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light');

function list(): HTMLOListElement {
	const section = host()!;
	const there = section.querySelector('ol');
	if (there) return there;
	const ol = element<HTMLOListElement>(
		'<ol dir="ltr" tabindex="-1" class="toaster group" data-sonner-toaster="true" data-y-position="top" data-x-position="center" style="--width:356px;--gap:14px;--offset-top:24px;--offset-right:24px;--offset-bottom:24px;--offset-left:24px;--mobile-offset-top:16px;--mobile-offset-right:16px;--mobile-offset-bottom:16px;--mobile-offset-left:16px"></ol>',
	);
	const spread = (next: boolean) => {
		if (expanded === next) return;
		expanded = next;
		draw();
	};
	ol.addEventListener('mouseenter', () => spread(true));
	ol.addEventListener('mousemove', () => spread(true));
	ol.addEventListener('mouseleave', () => !holding && spread(false));
	colour(ol);
	section.append(ol);
	stack = ol;
	return ol;
}

/** Writes what each toast's place in the stack is, and runs or holds the time each has left. */
function draw() {
	const ol = host()?.querySelector('ol');
	if (!ol) return;
	colour(ol);
	const staying = shown.filter((s) => !s.removed);
	ol.style.setProperty('--front-toast-height', `${staying[0]?.height ?? 0}px`);
	let above = 0;
	staying.forEach((s, i) => {
		s.offset = i * GAP + above;
		above += s.height;
	});
	const still = expanded || holding || document.hidden;
	shown.forEach((s, index) => {
		const { li } = s;
		Object.assign(li.dataset, { index: String(index), front: String(index === 0), visible: String(index < 3), expanded: String(expanded) });
		for (const [name, value] of [['--index', index], ['--toasts-before', index], ['--z-index', shown.length - index], ['--offset', `${s.offset}px`], ['--initial-height', `${s.height}px`]] as const) li.style.setProperty(name, String(value));
		if (s.removed) return;
		if (still && s.timer !== undefined) {
			clearTimeout(s.timer);
			s.timer = undefined;
			s.left -= Date.now() - s.since;
		} else if (!still && s.timer === undefined) {
			s.since = Date.now();
			s.timer = setTimeout(() => remove(s), Math.max(0, s.left));
		}
	});
}

function remove(s: Shown) {
	if (s.removed) return;
	s.removed = true;
	clearTimeout(s.timer);
	s.li.dataset.removed = 'true';
	draw();
	setTimeout(() => {
		shown = shown.filter((other) => other !== s);
		s.li.remove();
		if (shown.length <= 1) expanded = false;
		if (!shown.length) host()?.querySelector('ol')?.remove();
		else draw();
	}, UNMOUNT);
}

/** A swipe up takes the toast away; a pull the other way gives a little and springs back. */
function swipe(s: Shown) {
	const { li } = s;
	let from: { x: number; y: number; at: number } | undefined;
	let along: 'x' | 'y' | undefined;
	let by = 0;
	li.addEventListener('pointerdown', (event) => {
		holding = true;
		draw();
		if (event.button === 2) return;
		(event.target as Element).setPointerCapture(event.pointerId);
		if ((event.target as Element).closest('button')) return;
		li.dataset.swiping = 'true';
		from = { x: event.clientX, y: event.clientY, at: Date.now() };
		along = undefined;
		by = 0;
	});
	li.addEventListener('pointermove', (event) => {
		if (!from || getSelection()?.toString()) return;
		const [x, y] = [event.clientX - from.x, event.clientY - from.y];
		if (!along && (Math.abs(x) > 1 || Math.abs(y) > 1)) along = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
		by = along !== 'y' ? 0 : y < 0 ? y : y / (1.5 + Math.abs(y) / 20);
		if (by) li.dataset.swiped = 'true';
		li.style.setProperty('--swipe-amount-x', '0px');
		li.style.setProperty('--swipe-amount-y', `${by}px`);
	});
	const end = () => {
		holding = false;
		if (from && (Math.abs(by) >= SWIPE || Math.abs(by) / (Date.now() - from.at) > 0.11)) {
			Object.assign(li.dataset, { swipeOut: 'true', swipeDirection: by > 0 ? 'down' : 'up' });
			remove(s);
		} else if (from) {
			li.style.setProperty('--swipe-amount-y', '0px');
			Object.assign(li.dataset, { swiped: 'false', swiping: 'false' });
		}
		from = undefined;
		draw();
	};
	li.addEventListener('pointerup', end);
	li.addEventListener('pointercancel', end);
}

function show(toast: Toast) {
	if (met.has(toast.id) || !host()) return;
	met.add(toast.id);
	const type = toast.type === 'message' ? 'default' : toast.type;
	const li = element<HTMLLIElement>(
		`<li tabindex="0" class="group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg" data-sonner-toast="" data-styled="true" data-mounted="false" data-promise="false" data-swiped="false" data-removed="false" data-visible="true" data-y-position="top" data-x-position="center" data-index="0" data-front="true" data-swiping="false" data-dismissible="true" data-type="${type}" data-swipe-out="false" data-expanded="false"><button aria-label="Close toast" data-disabled="false" data-close-button="true" class=""><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>${
			icons[type] ? `<div data-icon="" class=""><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20"><path fill-rule="evenodd" d="${icons[type]}" clip-rule="evenodd"></path></svg></div>` : ''
		}<div data-content="" class="">${toast.title ? '<div data-title="" class=""></div>' : ''}<div data-description="" class="group-[.toast]:text-muted-foreground"></div></div></li>`,
	);
	if (toast.title) li.querySelector('[data-title]')!.textContent = toast.title;
	li.querySelector('[data-description]')!.textContent = toast.description;
	const s: Shown = { toast, li, left: LIFETIME, since: 0, height: 0, offset: 0, removed: false };
	li.querySelector('button')!.addEventListener('click', () => remove(s));
	swipe(s);
	shown = [s, ...shown];
	list().prepend(li);
	li.style.height = 'auto';
	s.height = li.getBoundingClientRect().height;
	li.style.height = '';
	draw();
	// The style sheet turns its transitions off for a visitor who asks for less motion; an animation has to be left out here.
	if (matchMedia('(prefers-reduced-motion)').matches) {
		li.dataset.mounted = 'true';
		return;
	}
	requestAnimationFrame(() => {
		// The way in of sonner's own style sheet, played as an animation: the router calls off every CSS transition that starts
		// in the first frames of a page, which is when a page's toast arrives.
		const { transform, opacity } = getComputedStyle(li);
		li.style.transition = 'none';
		li.dataset.mounted = 'true';
		const to = getComputedStyle(li);
		li.animate([{ transform, opacity }, { transform: to.transform, opacity: to.opacity }], { duration: 400, easing: 'ease' });
		li.style.transition = '';
	});
}

/** Shows the toast the page brings, now and whenever the page or its data changes. */
export function watchToasts() {
	const read = () => {
		// The router puts in the next page's body: the toasts on the screen move over with it, before it is painted.
		if (shown.length && stack && !stack.isConnected) host()?.append(stack);
		const brought = document.querySelector<HTMLElement>('[data-toast]')?.dataset.toast;
		if (brought) show(JSON.parse(brought) as Toast);
	};
	new MutationObserver(read).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-toast'] });
	new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
	document.addEventListener('visibilitychange', draw);
	document.addEventListener('keydown', (event) => {
		const ol = host()?.querySelector('ol');
		if (event.altKey && event.code === 'KeyT' && ol) {
			expanded = true;
			ol.focus();
			draw();
		} else if (event.code === 'Escape' && ol?.contains(document.activeElement)) {
			expanded = false;
			draw();
		}
	});
	read();
}

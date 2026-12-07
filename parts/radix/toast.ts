// Radix Toast's viewport keys: F8 focuses its list, Tab runs from the most recent toast to the least and out past either edge, and a Tab from the page lands where its focus proxies send it.
const VIEWPORT = ':is([data-slot="toast-viewport"], [data-mm-part="toast-viewport"], [role="region"][tabindex="-1"] > ol[tabindex="-1"])';

// The key a Tab from the page was pressed with, while the browser moves focus for it.
let tabbing: { readonly shift: boolean } | undefined;

const viewports = () => [...document.querySelectorAll<HTMLElement>(VIEWPORT)];
const viewportOf = (el: Element) => el.closest<HTMLElement>(VIEWPORT);
const toastsOf = (viewport: HTMLElement) => [...viewport.children].filter((c): c is HTMLElement => c.tagName === 'LI');

// getTabbableCandidates: what the runtime takes as tabbable (tabIndex >= 0), not disabled or hidden.
function tabbables(container: HTMLElement): HTMLElement[] {
	const nodes: HTMLElement[] = [];
	const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT, {
		acceptNode: (node) => {
			const el = node as HTMLElement & { disabled?: boolean; type?: string };
			if (el.disabled || el.hidden || (el.tagName === 'INPUT' && el.type === 'hidden')) return NodeFilter.FILTER_SKIP;
			return el.tabIndex >= 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
		},
	});
	while (walker.nextNode()) nodes.push(walker.currentNode as HTMLElement);
	return nodes;
}

// getSortedTabbableCandidates: each toast then what is tabbable in it, the most recent toast first (reversed going back).
function sorted(viewport: HTMLElement, forwards: boolean): HTMLElement[] {
	const each = toastsOf(viewport).map((toast) => (forwards ? [toast, ...tabbables(toast)] : [toast, ...tabbables(toast)].reverse()));
	return (forwards ? each.reverse() : each).flat();
}

function focusFirst(candidates: readonly HTMLElement[]): boolean {
	const before = document.activeElement;
	return candidates.some((c) => {
		if (c === before) return true;
		c.focus({ preventScroll: true });
		return document.activeElement !== before;
	});
}

export function keydown(target: Element, event: KeyboardEvent): boolean {
	if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return false;
	const viewport = viewportOf(target);
	if (!viewport) return false;
	// Back from the list itself: the browser moves to what precedes it, as from Radix's head proxy.
	if (target === viewport && event.shiftKey) return true;
	const candidates = sorted(viewport, !event.shiftKey);
	if (focusFirst(candidates.slice(candidates.indexOf(document.activeElement as HTMLElement) + 1))) {
		event.preventDefault();
		return true;
	}
	// At an edge the browser's own Tab leaves from the toasts' first or last stop in the page's order, as from a proxy.
	const stops = tabbables(viewport);
	(event.shiftKey ? stops[0] : stops.at(-1))?.focus({ preventScroll: true });
	return true;
}

export function shortcut(_target: Element, event: KeyboardEvent): void {
	if (event.code === 'F8') {
		viewports().at(-1)?.focus();
		return;
	}
	if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
	tabbing = { shift: event.shiftKey };
	setTimeout(() => (tabbing = undefined));
}

export function focusin(target: Element, event: FocusEvent): boolean {
	const viewport = viewportOf(target);
	if (!viewport || target === viewport || !tabbing || (event.relatedTarget instanceof Node && viewport.contains(event.relatedTarget))) return false;
	const { shift } = tabbing;
	tabbing = undefined;
	return focusFirst(sorted(viewport, !shift));
}

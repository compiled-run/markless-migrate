// cmdk's keyboard for every searchable list on the page (behaviour on the layouts' root): the first item is selected as
// a list is drawn, ArrowDown and ArrowUp move the selection, Home and End jump (in a picker they move the caret, as in
// admin/autocomplete-input.tsx), the pointer brings it along, Enter
// chooses it. The lists are drawn by lib/render.ts behaviours; choosing stays with their own click handlers.
const ROOT = '[data-slot="command"], [cmdk-root]';
/** The kit's AutocompleteInput and AutocompleteArrayInput; the page's search is neither. */
const PICKER = '[data-slot="popover-content"] *, [data-slot="form-control"], [data-slot="form-control"] *';
const ITEM = '[cmdk-item], [data-slot="command-item"]';

const shown = (el: Element) => el.getClientRects().length > 0;
const itemsOf = (root: Element) => [...root.querySelectorAll<HTMLElement>(ITEM)].filter((i) => shown(i) && i.getAttribute('aria-disabled') !== 'true');

function select(root: Element, item: HTMLElement | undefined): void {
	for (const other of root.querySelectorAll<HTMLElement>(ITEM)) {
		const chosen = other === item;
		if (other.getAttribute('data-selected') === String(chosen)) continue;
		other.setAttribute('data-selected', String(chosen));
		other.setAttribute('aria-selected', String(chosen));
	}
}

/** The field names the item the keys or the pointer went to (cmdk: not the first one of a list just drawn). */
function tell(root: Element, item: HTMLElement): void {
	if (!item.id) item.id = `command-item-${++ids}`;
	root.querySelector('[cmdk-input], [data-slot="command-input"]')?.setAttribute('aria-activedescendant', item.id);
}
let ids = 0;

export const commandKeys = (_el: HTMLElement) => {
	const key = (event: KeyboardEvent) => {
		if (event.isComposing || event.defaultPrevented) return;
		const root = (event.target as Element).closest(ROOT);
		if (!root || !(event.target instanceof HTMLInputElement)) return;
		const items = itemsOf(root);
		if (!items.length) return;
		const at = items.findIndex((i) => i.getAttribute('data-selected') === 'true');
		const go = (i: number) => {
			event.preventDefault();
			const item = items[Math.max(0, Math.min(i, items.length - 1))]!;
			select(root, item);
			tell(root, item);
			item.scrollIntoView({ block: 'nearest' });
		};
		if (event.key === 'ArrowDown') go(at + 1);
		else if (event.key === 'ArrowUp') go(at - 1);
		else if (event.key === 'Home' && !root.matches(PICKER)) go(0);
		else if (event.key === 'End' && !root.matches(PICKER)) go(items.length - 1);
		else if (event.key === 'Enter' && at >= 0) {
			// Not the form's submit: the list is open.
			event.preventDefault();
			items[at]!.click();
		}
	};
	const point = (event: PointerEvent) => {
		const item = (event.target as Element).closest<HTMLElement>(ITEM);
		const root = item?.closest(ROOT);
		if (item && root && item.getAttribute('data-selected') !== 'true') {
			select(root, item);
			tell(root, item);
		}
	};
	// A list just drawn: its first item, unless the selection is still there.
	const observer = new MutationObserver((changes) => {
		const roots = new Set<Element>();
		for (const { target, addedNodes } of changes) {
			const root = (target as Element).closest?.(ROOT);
			if (root) roots.add(root);
			// A list that comes whole, with its popup.
			else for (const node of addedNodes) if (node instanceof Element) for (const root of node.querySelectorAll(ROOT)) roots.add(root);
		}
		for (const root of roots) {
			const items = itemsOf(root);
			if (items.length && !items.some((i) => i.getAttribute('data-selected') === 'true')) select(root, items[0]);
		}
	});
	document.addEventListener('keydown', key);
	document.addEventListener('pointermove', point);
	observer.observe(document.body, { subtree: true, childList: true });
	return () => {
		document.removeEventListener('keydown', key);
		document.removeEventListener('pointermove', point);
		observer.disconnect();
	};
};

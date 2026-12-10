import { installDialog } from './dialog-engine.ts';
import { announceOpen, followOpen, followsOpen } from '../open-state.ts';
import { layersFor, closestTrigger, layerKey, layerSlot } from '../reveal.ts';

// vaul's drag runs only on an open drawer: imported when one opens, so a page's load neither runs nor compiles it.
let dragModule: Promise<typeof import('./vaul-drag.ts')> | undefined;
const vaulDrag = () => (dragModule ??= import('./vaul-drag.ts'));

// Radix Dialog and AlertDialog, delegated: the trigger's aria-controls names the content captured from the old page. The
// content (and overlay) are mounted from their templates, then dialog-engine.ts (the shared port's engine, which does
// what Radix's Presence, DismissableLayer, FocusScope, FocusGuards, aria-hidden and react-remove-scroll do) is driven by
// their data-state. Closed and its exit animation over, a dialog leaves the page as Radix unmounts it.

const TRIGGER = '[aria-haspopup="dialog"][aria-controls]:is([data-slot$="dialog-trigger"], [data-slot="sheet-trigger"], [data-slot="drawer-trigger"], [data-mm-part$="dialog-trigger"], [data-mm-part="drawer-trigger"])';
// A trigger rendered through its child (asChild, render) carries the child's data-slot; its layer names the part.
// A plain button a page opens its dialog from (open state set on click, no ARIA) has the layer under its key.
// A trigger whose child has a -trigger data-slot of its own (shadcn's AttachmentTrigger) is known by its layer's content.
const isDialogSlot = (slot: string) => /(dialog|sheet|drawer)-trigger$/.test(slot);
function triggerOf(target: Element): HTMLElement | null {
	const trigger = target.closest<HTMLElement>(TRIGGER) ?? closestTrigger(target, '[aria-haspopup="dialog"][aria-controls], [data-mm-key]:not([aria-haspopup]):not([data-state])', isDialogSlot);
	if (trigger) return trigger;
	for (let el = target.closest<HTMLElement>('[aria-haspopup="dialog"][aria-controls]'); el; el = el.parentElement?.closest<HTMLElement>('[aria-haspopup="dialog"][aria-controls]') ?? null) if (isDialogSlot(layerSlot(el))) return el;
	// A plain control whose layer at this width is a Radix dialog of its own (shadcn's sidebar trigger, whose sidebar is a
	// sheet only on a phone): its part is named for what it is at other widths, its layer's content for what it holds.
	const keyed = target.closest<HTMLElement>('[data-mm-key]:not([aria-haspopup]):not([data-state])');
	if (keyed && layersFor(layerKey(keyed)).some((n) => n.getAttribute('role') === 'dialog' && n.hasAttribute('data-state') && !n.hasAttribute('data-base-ui-portal'))) return keyed;
	return null;
}
// data-mm-part: a Close the source renders through its child (asChild), which gives the element its own data-slot.
const CLOSE = '[data-slot$="dialog-close"], [data-slot="sheet-close"], [data-slot$="dialog-cancel"], [data-slot$="dialog-action"], [data-mm-part$="dialog-close"], [data-mm-part="drawer-close"], [data-mm-part$="dialog-cancel"], [data-mm-part$="dialog-action"]';
const CANCEL = '[data-slot$="dialog-cancel"], [data-mm-part$="dialog-cancel"]';

interface Open {
	readonly trigger: HTMLElement;
	readonly nodes: HTMLElement[];
	readonly content: HTMLElement;
	readonly overlay: HTMLElement | undefined;
}

const opened = new Map<string, Open>();
// vaul's drag on an open drawer: removed when it closes, its inline styles kept for the exit animation to start from.
const drags = new Map<string, () => void>();
function startDrag(key: string, d: Open): void {
	if (!d.content.hasAttribute('data-vaul-drawer') || drags.has(key)) return;
	for (const el of [d.content, d.overlay]) for (const k of ['transform', 'transition', 'opacity']) el?.style.removeProperty(k);
	let stop = (_clear?: boolean) => {};
	let closed = false;
	drags.set(key, () => {
		closed = true;
		stop(false);
	});
	void vaulDrag().then(({ installVaulDrag }) => {
		if (!closed) stop = installVaulDrag(d.content, d.overlay, () => close(key));
	});
}
function stopDrag(key: string): void {
	drags.get(key)?.();
	drags.delete(key);
}
const installed = new Set<string>();
const announce = (d: Open, open: boolean) => announceOpen(d.trigger, open);
// A Base UI dialog's layer is its portal: its own port follows it.
const radixLayer = (key: string) => !layersFor(key).some((n) => n.hasAttribute('data-base-ui-portal'));

// Dialog.Root's modal, as convert writes it on the trigger (data-mm-modal): Radix renders no overlay for a non-modal dialog.
const modalOf = (trigger: HTMLElement) => trigger.getAttribute('data-mm-modal') !== 'false';

function setTrigger(trigger: HTMLElement, open: boolean): void {
	if (!trigger.hasAttribute('aria-haspopup')) return;
	trigger.setAttribute('aria-expanded', String(open));
	trigger.setAttribute('data-state', open ? 'open' : 'closed');
}

function close(key: string, own = true): void {
	const d = opened.get(key);
	if (!d) return;
	opened.delete(key);
	stopDrag(key);
	if (own) announce(d, false);
	setTrigger(d.trigger, false);
	// dialog-engine.ts hides each part once its exit animation ends.
	for (const el of [d.overlay, d.content]) el?.setAttribute('data-state', 'closed');
}

// Dialogs the page showed open at load, opened again where they are.
const adopted = new Map<string, Open>();

function open(trigger: HTMLElement, own = true): boolean {
	const key = layerKey(trigger);
	if (opened.has(key)) return true;
	const shown = adopted.get(key);
	if (shown) {
		opened.set(key, shown);
		startDrag(key, shown);
		if (own) announce(shown, true);
		setTrigger(trigger, true);
		for (const el of modalOf(trigger) ? [shown.overlay, shown.content] : [shown.content]) el?.setAttribute('data-state', 'open');
		return true;
	}
	const nodes = layersFor(key);
	if (!nodes.length) return false;
	const content = nodes.find((n) => n.id === key) ?? nodes.find((n) => n.querySelector(`[id="${CSS.escape(key)}"]`))?.querySelector<HTMLElement>(`[id="${CSS.escape(key)}"]`) ?? nodes.find((n) => /dialog|sheet|drawer/.test(n.getAttribute('role') ?? '') || /content/.test(n.dataset.slot ?? ''));
	if (!content) return false;
	const overlay = nodes.find((n) => /overlay/.test(n.dataset.slot ?? ''));
	// The layer nodes other than the overlay and content (a wrapper) are shown; the engine shows and hides those two.
	for (const n of nodes) if (n !== overlay && n !== content && !n.contains(content)) n.hidden = false;
	const alert = content.getAttribute('role') === 'alertdialog';
	const cancel = alert ? (content.querySelector<HTMLElement>(CANCEL) ?? undefined) : undefined;
	if (!installed.has(key)) {
		installed.add(key);
		// Radix returns focus on close to its own Trigger only: a page's plain button that opened the dialog gets none.
		installDialog(trigger.hasAttribute('aria-haspopup') ? [trigger] : [], overlay, content, cancel, alert, () => modalOf(trigger));
		content.addEventListener('radixdismiss', () => close(key));
	}
	const d = { trigger, nodes, content, overlay };
	opened.set(key, d);
	startDrag(key, d);
	if (own) announce(d, true);
	setTrigger(trigger, true);
	for (const el of modalOf(trigger) ? [overlay, content] : [content]) el?.setAttribute('data-state', 'open');
	return true;
}

// The app's state, once written, opens or closes the dialog; a press on its opener is the app's to answer.
function sync(opener: HTMLElement, want: boolean): void {
	const key = layerKey(opener);
	if (!key || !radixLayer(key) || want === opened.has(key)) return;
	if (want) open(opener, false);
	else close(key, false);
}

export function click(target: Element): boolean {
	const trigger = triggerOf(target);
	if (trigger && followsOpen(trigger) && radixLayer(layerKey(trigger))) {
		followOpen(sync);
		return true;
	}
	// Radix's Trigger toggles: a non-modal dialog leaves its trigger pressable while open.
	if (trigger?.hasAttribute('aria-haspopup') && opened.has(layerKey(trigger))) {
		close(layerKey(trigger));
		return true;
	}
	if (trigger) return open(trigger);
	const closer = target.closest<HTMLElement>(CLOSE);
	if (!closer) return false;
	for (const [key, d] of opened) {
		if (!d.content.contains(closer)) continue;
		close(key);
		return true;
	}
	return false;
}

/** Opens or closes the dialog a trigger controls, for a page's own shortcut (a command menu on ⌘K). */
export function toggle(trigger: HTMLElement): void {
	const key = layerKey(trigger);
	if (!key) return;
	if (opened.has(key)) close(key);
	else open(trigger);
}

export function closeContaining(el: Element): boolean {
	for (const [key, d] of opened) if (d.content.contains(el)) {
		close(key);
		return true;
	}
	return false;
}

/**
 * A dialog the page shows open at load (its state opened it on mount, sidebar-13's settings) is taken as open: the
 * marks Radix's effects left in the captured page are cleared, then the engine mounts it as Radix would have.
 */
function adoptShown(): void {
	for (const trigger of document.querySelectorAll<HTMLElement>('[aria-haspopup="dialog"][aria-expanded="true"][aria-controls]')) {
		const key = trigger.getAttribute('aria-controls')!;
		const content = document.getElementById(key);
		if (!content || content.getAttribute('data-state') !== 'open' || content.closest('[hidden]') || opened.has(key)) continue;
		const overlay = [...(content.parentElement?.children ?? [])].find((n): n is HTMLElement => n instanceof HTMLElement && /overlay/.test(n.dataset.slot ?? '') && n.getAttribute('data-state') === 'open');
		for (const el of document.querySelectorAll('[data-aria-hidden]')) {
			el.removeAttribute('aria-hidden');
			el.removeAttribute('data-aria-hidden');
		}
		document.body.style.removeProperty('pointer-events');
		document.body.removeAttribute('data-scroll-locked');
		const alert = content.getAttribute('role') === 'alertdialog';
		installed.add(key);
		installDialog([trigger], overlay, content, alert ? (content.querySelector<HTMLElement>(CANCEL) ?? undefined) : undefined, alert, () => modalOf(trigger));
		content.addEventListener('radixdismiss', () => close(key));
		const d = { trigger, nodes: overlay ? [overlay, content] : [content], content, overlay };
		adopted.set(key, d);
		opened.set(key, d);
	}
}

export function idle(): void {
	adoptShown();
	followOpen(sync);
}

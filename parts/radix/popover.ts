import { closeLayer, focusFirst, layerOf, openLayer, openWithKey, type Layer } from '../layer.ts';
import { closestTrigger, layerKey } from '../reveal.ts';

// Radix Popover (@radix-ui/react-popover), non-modal as shadcn renders it: the trigger toggles the content, which takes
// focus on open (its first control that is not a link) and loops Tab inside, as its FocusScope does; Escape, a press
// outside or focus leaving for anything but its trigger closes it, and focus goes back to the trigger unless the press
// outside landed on something that takes focus.

const TRIGGER = ':is([data-slot="popover-trigger"], [data-mm-part="popover-trigger"])[aria-haspopup="dialog"][aria-controls]';
// A trigger rendered through its child (asChild, render) carries the child's data-slot; its layer names the part.
const triggerOf = (target: Element) => target.closest<HTMLElement>(TRIGGER) ?? closestTrigger(target, '[aria-haspopup="dialog"][aria-controls]', (slot) => /^popover-trigger$/.test(slot));

function setTrigger(trigger: HTMLElement, open: boolean): void {
	trigger.setAttribute('aria-expanded', String(open));
	trigger.setAttribute('data-state', open ? 'open' : 'closed');
}

function close(layer: Layer, keepFocus = false): void {
	setTrigger(layer.trigger, false);
	closeLayer(layer, keepFocus);
}

/**
 * DismissableLayer's onFocusOutside: focus that moves outside the content closes it, the focus left where it went. PopoverContentNonModal
 * leaves its own trigger out. A page's onFocusOutside that keeps it open (event.preventDefault) is an `mmfocusoutside` event on the trigger
 * a site part prevents.
 */
function dismissOnFocusOutside(layer: Layer): void {
	const onFocus = (event: FocusEvent) => {
		const target = event.target;
		if (!(target instanceof Node) || layer.nodes.some((n) => n.contains(target)) || layer.trigger.contains(target)) return;
		if (!layer.trigger.dispatchEvent(new CustomEvent('mmfocusoutside', { bubbles: true, cancelable: true, detail: { target } }))) return;
		close(layer, true);
	};
	document.addEventListener('focusin', onFocus);
	layer.cleanup.push(() => document.removeEventListener('focusin', onFocus));
}

export function click(target: Element): boolean {
	const trigger = triggerOf(target);
	if (trigger) {
		const key = layerKey(trigger);
		// A trigger keyed to its layer (data-mm-key) may name in aria-controls an id its content no longer carries.
		const existing = layerOf(document.getElementById(trigger.getAttribute('aria-controls') ?? '') ?? trigger) ?? openWithKey(key);
		if (trigger.getAttribute('aria-expanded') === 'true' && existing) {
			close(existing);
			return true;
		}
		const layer = openLayer(trigger, key, { loop: true, onDismiss: (l, reason) => close(l, reason === 'outside') });
		if (!layer) return false;
		dismissOnFocusOutside(layer);
		setTrigger(trigger, true);
		focusFirst(layer.content);
		return true;
	}
	const closer = target.closest<HTMLElement>('[data-slot="popover-close"], [data-mm-part="popover-close"]');
	const layer = closer && layerOf(closer);
	if (layer) {
		close(layer);
		return true;
	}
	return false;
}

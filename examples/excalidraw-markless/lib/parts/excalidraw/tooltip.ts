// Excalidraw's Tooltip: a wrapper whose pointer enter shows the document's one tooltip (a div the first show appends to the
// body, the declared state "tooltip-shown" here) with its label under it, after TOOLTIP_DELAY for a `delay`ed one unless a
// tooltip hid less than TOOLTIP_WARM_WINDOW ago, and whose pointer leave hides it. The labels are the components' props.
import { showDeclared, type Editor } from './state.ts';

const WRAPPER = '.excalidraw-tooltip-wrapper';
// The document's one tooltip; a layer convert captured a tooltip into (a wrapper's own hover reveal) is not it.
const TOOLTIP = '.excalidraw-tooltip:not([data-mm-layer])';
const VISIBLE = 'excalidraw-tooltip--visible';
const SHOWN = 'tooltip-shown';
const TOOLTIP_DELAY = 500;
const TOOLTIP_WARM_WINDOW = 300;

interface Tip {
	readonly label: string;
	readonly long?: boolean;
	readonly delay?: boolean;
}

/** Each wrapper's props, as the component that renders it gives them. */
function tipOf(ed: Editor, wrapper: Element): Tip | undefined {
	const t = ed.e.t;
	if (wrapper.closest('.undo-button-container')) return { label: t('buttons.undo'), delay: true };
	if (wrapper.closest('.redo-button-container')) return { label: t('buttons.redo'), delay: true };
	if (wrapper.closest('.minimap-toggle')) return { label: t('labels.minimap'), delay: true };
	if (wrapper.querySelector('.help-icon')) return { label: `${t('helpDialog.title')} — ?`, delay: true };
	if (wrapper.closest('.encrypted-icon') || wrapper.querySelector('.encrypted-icon')) return { label: t('encrypted.tooltip'), long: true };
	if (wrapper.closest('.sidebar__header')) return { label: t('labels.sidebarLock') };
	return undefined;
}

let timer: number | undefined;
let hiddenAt = 0;
let current: Element | undefined;

/** updateTooltipPosition: centred under the item (above when no room), kept inside the viewport. */
function place(tooltip: HTMLElement, item: DOMRect): void {
	const rect = tooltip.getBoundingClientRect();
	const margin = 5;
	let left = item.left + item.width / 2 - rect.width / 2;
	if (left < 0) left = margin;
	else if (left + rect.width >= innerWidth) left = innerWidth - rect.width - margin;
	let top = item.top + item.height + margin;
	if (top + rect.height >= innerHeight) top = item.top - rect.height - margin;
	Object.assign(tooltip.style, { top: `${top}px`, left: `${left}px` });
}

// What the tooltip shows now: the part writes it on the tooltip whatever node the page renders it as.
let shown: { wrapper: HTMLElement; tip: Tip } | undefined;
let filled: HTMLElement | undefined;

function fill(tooltip: HTMLElement): void {
	filled = tooltip;
	if (!shown) {
		tooltip.classList.remove(VISIBLE);
		return;
	}
	const { wrapper, tip } = shown;
	tooltip.classList.add(VISIBLE);
	tooltip.style.minWidth = tip.long ? '50ch' : '10ch';
	tooltip.style.maxWidth = tip.long ? '50ch' : '15ch';
	if (tooltip.textContent !== tip.label) tooltip.textContent = tip.label;
	place(tooltip, wrapper.getBoundingClientRect());
}

let watching = false;
/**
 * The page renders the tooltip from its declared state, as captured (visible, with the label it was captured with): a node it renders
 * anew shows what the part shows. And updateTooltip's observer: the item removed from the page, its tooltip hides.
 */
function watch(): void {
	if (watching) return;
	watching = true;
	new MutationObserver(() => {
		if (shown && !shown.wrapper.isConnected) hideTooltip();
		const tooltip = document.querySelector<HTMLElement>(TOOLTIP);
		if (tooltip && tooltip !== filled) fill(tooltip);
	}).observe(document.body, { childList: true, subtree: true });
}

function show(ed: Editor, wrapper: HTMLElement, tip: Tip): void {
	timer = undefined;
	if (!wrapper.isConnected) return;
	watch();
	shown = { wrapper, tip };
	// The first show appends the tooltip: the declared state renders it, and the observer fills it as it comes in.
	showDeclared(ed, SHOWN, true);
	const tooltip = document.querySelector<HTMLElement>(TOOLTIP);
	if (tooltip) fill(tooltip);
}

/** hideTooltip: the pending one cancelled, the visible one hidden. */
export function hideTooltip(): void {
	if (timer !== undefined) clearTimeout(timer);
	timer = undefined;
	current = undefined;
	shown = undefined;
	const tooltip = document.querySelector<HTMLElement>(TOOLTIP);
	if (tooltip?.classList.contains(VISIBLE)) {
		tooltip.classList.remove(VISIBLE);
		hiddenAt = Date.now();
	}
}

/** The wrapper's onPointerEnter (a pointerover from outside it): showTooltip. */
export function tooltipOver(ed: Editor, target: Element): void {
	const wrapper = target.closest<HTMLElement>(WRAPPER);
	if (!wrapper || wrapper === current) return;
	const tip = tipOf(ed, wrapper);
	if (!tip) return;
	if (timer !== undefined) clearTimeout(timer);
	current = wrapper;
	if (tip.delay && Date.now() - hiddenAt > TOOLTIP_WARM_WINDOW) timer = window.setTimeout(() => show(ed, wrapper, tip), TOOLTIP_DELAY);
	else show(ed, wrapper, tip);
}

/** The wrapper's onPointerLeave (a pointerout to outside it): hideTooltip. */
export function tooltipOut(target: Element, related: EventTarget | null): void {
	const wrapper = target.closest(WRAPPER);
	if (!wrapper || wrapper !== current) return;
	if (related instanceof Node && wrapper.contains(related)) return;
	hideTooltip();
}

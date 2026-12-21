// What Base UI does as a popup opens and closes, for the port's popups: portals (`data-base-ui-portal`) that stay in
// the page and are shown and hidden by their `hidden` attribute.
//  - opening: the popup is placed against its trigger before the first paint, so its opening animation starts there;
//  - closing: the portal stays on screen as `data-closed` until the closing animation of the kit's classes is over, and
//    the focus goes back to what had it before.
const PORTAL = '[data-base-ui-portal]';

/** Popups asked to open and not placed yet. */
const waiting = new Set<() => boolean>();
const placeWaiting = () => {
	for (const place of waiting) if (place()) waiting.delete(place);
};

/**
 * Base UI's positioner (Floating UI): places the positioner with id `positioner` against the element with id `anchor`,
 * on `side` with `align`, `offset` px away, writing the inline style Base UI writes (absolute, translate, the
 * --available-* and --anchor-* variables, --transform-origin), and focuses the popup in it. Called from the handler
 * that opens it; done once the page shows the popup.
 */
export function placePopup(anchor: string, positioner: string, side: 'bottom' | 'top' | 'right' | 'left' = 'bottom', align: 'start' | 'center' | 'end' = 'start', offset = 4): void {
	const place = (): boolean => {
		const target = document.getElementById(anchor);
		const el = document.getElementById(positioner);
		if (!target || !el) return false;
		const popup = (el.querySelector('[role=menu],[role=dialog],[role=listbox],[data-slot$=content]') ?? el) as HTMLElement;
		if (!popup.getClientRects().length) return false;
		const a = target.getBoundingClientRect();
		// The size without the opening animation's scale, which has begun.
		const p = { width: popup.offsetWidth, height: popup.offsetHeight };
		const vw = document.documentElement.clientWidth;
		const vh = document.documentElement.clientHeight;
		let x = align === 'start' ? a.left : align === 'end' ? a.right - p.width : a.left + a.width / 2 - p.width / 2;
		let y = side === 'bottom' ? a.bottom + offset : side === 'top' ? a.top - offset - p.height : a.top;
		if (side === 'right') x = a.right + offset;
		if (side === 'left') x = a.left - offset - p.width;
		x = Math.max(5, Math.min(x, vw - p.width - 5));
		const availableHeight = side === 'bottom' ? vh - a.bottom - offset - 5 : side === 'top' ? a.top - offset - 5 : vh - 10;
		const originX = align === 'end' ? '100%' : align === 'start' ? '0px' : '50%';
		const originY = side === 'bottom' ? `-${offset}px` : side === 'top' ? `calc(100% + ${offset}px)` : '0px';
		// From the positioner's containing block: the page, unless its portal is lifted over a drawer.
		const parent = el.offsetParent;
		const from = parent && parent !== document.body ? parent.getBoundingClientRect() : { left: -scrollX, top: -scrollY };
		el.setAttribute('style', `position: absolute; top: 0px; left: 0px; --available-width: ${vw - 10}px; --available-height: ${Math.round(availableHeight)}px; --anchor-width: ${Math.round(a.width)}px; --anchor-height: ${Math.round(a.height)}px; --transform-origin: ${originX} ${originY}; transform: translate(${Math.round(x - from.left)}px, ${Math.round(y - from.top)}px);`);
		if (!popup.contains(document.activeElement)) popup.focus({ preventScroll: true });
		return true;
	};
	waiting.add(place);
	// Where no portal reports its opening (a popup mounted by an `@if`), look again for a few frames.
	let frames = 10;
	const look = () => {
		if (!waiting.has(place)) return;
		if (place() || !frames--) waiting.delete(place);
		else requestAnimationFrame(look);
	};
	requestAnimationFrame(look);
}

export const popups = (_el: HTMLElement) => {
	/** Portals on their way out, with what puts them back as they were. */
	const closing = new Map<HTMLElement, () => void>();
	const openers = new WeakMap<HTMLElement, Element | null>();
	const close = (portal: HTMLElement) => {
		const opener = openers.get(portal);
		const focused = document.activeElement;
		if (opener instanceof HTMLElement && opener.isConnected && (!focused || focused === document.body || portal.contains(focused))) opener.focus({ preventScroll: true });
		const parts = [...portal.querySelectorAll<HTMLElement>('[data-open]')];
		if (!parts.length || closing.has(portal)) return;
		portal.style.setProperty('display', 'block', 'important');
		portal.style.setProperty('pointer-events', 'none');
		for (const part of parts) {
			part.removeAttribute('data-open');
			part.setAttribute('data-closed', '');
			part.setAttribute('data-ending-style', '');
		}
		const done = () => {
			if (closing.get(portal) !== done) return;
			closing.delete(portal);
			portal.style.removeProperty('display');
			portal.style.removeProperty('pointer-events');
			for (const part of parts) {
				part.removeAttribute('data-closed');
				part.removeAttribute('data-ending-style');
				part.setAttribute('data-open', '');
			}
		};
		closing.set(portal, done);
		const running = parts.flatMap((part) => part.getAnimations());
		void Promise.allSettled(running.map((a) => a.finished)).then(done);
	};
	const observer = new MutationObserver((changes) => {
		for (const { target, oldValue } of changes) {
			const portal = target as HTMLElement;
			if (!portal.matches(PORTAL)) continue;
			if (portal.hidden) {
				if (oldValue === null) close(portal);
			} else {
				closing.get(portal)?.();
				if (oldValue !== null) openers.set(portal, document.activeElement);
			}
		}
		if (waiting.size) placeWaiting();
	});
	observer.observe(document.body, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['hidden'] });
	return () => {
		observer.disconnect();
		for (const done of [...closing.values()]) done();
	};
};

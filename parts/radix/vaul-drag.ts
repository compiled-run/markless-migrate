// vaul 1.1.2's drag on a Drawer.Content without snap points, on the content dialog-engine.ts mounts: the drawer follows
// the pointer in its direction, the overlay fades with it, and on release it closes when it moved fast enough or far
// enough, else it springs back. What vaul's Root (onPress, onDrag, onRelease, resetDrawer) and Content (the pointer
// handlers, isDeltaInDirection) do, with its constants.

const VELOCITY_THRESHOLD = 0.4;
const CLOSE_THRESHOLD = 0.25;
const SCROLL_LOCK_TIMEOUT = 100;
const DURATION = 0.5;
const EASE = 'cubic-bezier(0.32,0.72,0,1)';
const DRAG_CLASS = 'vaul-dragging';

type Direction = 'bottom' | 'top' | 'left' | 'right';

const isVertical = (d: Direction) => d === 'bottom' || d === 'top';
const dampen = (v: number) => 8 * (Math.log(v + 1) - 2);

/** The drawer's translation along its axis, read from its computed transform as vaul's getTranslate does. */
function translateOf(el: HTMLElement, direction: Direction): number | null {
	const transform = getComputedStyle(el).transform;
	const m3 = transform.match(/^matrix3d\((.+)\)$/);
	if (m3) return parseFloat(m3[1]!.split(', ')[isVertical(direction) ? 13 : 12]!);
	const m = transform.match(/^matrix\((.+)\)$/);
	return m ? parseFloat(m[1]!.split(', ')[isVertical(direction) ? 5 : 4]!) : null;
}

/**
 * Wires the drag on a vaul drawer's content while it is open; `close` closes it as a press on its overlay would. Returns
 * the cleanup; with `clear` it also removes the inline styles a drag left (React's unmount of the content drops them),
 * which a closing drawer keeps so its exit animation starts where the drag let go.
 */
export function installVaulDrag(content: HTMLElement, overlay: HTMLElement | undefined, close: () => void): (clear?: boolean) => void {
	// A drawer with snap points moves between them, which this does not port: it is left as it was.
	if (content.getAttribute('data-vaul-snap-points') === 'true') return () => {};
	const direction = (content.getAttribute('data-vaul-drawer-direction') ?? 'bottom') as Direction;
	const factor = direction === 'bottom' || direction === 'right' ? 1 : -1;
	const openTime = Date.now();
	let start: { x: number; y: number } | null = null;
	let beyond = false;
	let dragging = false;
	let allowed = false;
	let pointerStart = 0;
	let dragStart = 0;
	let size = 0;
	let lastPrevented = 0;
	let last: PointerEvent | null = null;

	const style = (el: HTMLElement | undefined, styles: Record<string, string>) => {
		if (el) for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v);
	};
	const pos = (e: PointerEvent) => (isVertical(direction) ? e.pageY : e.pageX);

	function shouldDrag(target: EventTarget | null, inDirection: boolean): boolean {
		let el = target instanceof Element ? target : null;
		if (!el) return false;
		const swipe = translateOf(content, direction);
		const now = Date.now();
		if (el.tagName === 'SELECT' || el.closest('[data-vaul-no-drag]')) return false;
		if (direction === 'right' || direction === 'left') return true;
		if (now - openTime < 500) return false;
		if (swipe !== null && (direction === 'bottom' ? swipe > 0 : swipe < 0)) return true;
		if ((window.getSelection()?.toString() ?? '').length > 0) return false;
		if (lastPrevented && now - lastPrevented < SCROLL_LOCK_TIMEOUT && swipe === 0) {
			lastPrevented = now;
			return false;
		}
		if (inDirection) {
			lastPrevented = now;
			return false;
		}
		while (el) {
			if (el.scrollHeight > el.clientHeight) {
				if (el.scrollTop !== 0) {
					lastPrevented = Date.now();
					return false;
				}
				if (el.getAttribute('role') === 'dialog') return true;
			}
			el = el.parentElement;
		}
		return true;
	}

	function inDirection(dx: number, dy: number, threshold: number): boolean {
		if (beyond) return true;
		const ax = Math.abs(dx);
		const ay = Math.abs(dy);
		if (!isVertical(direction)) {
			if (!(dx * factor < 0) && ax <= threshold) return ax > ay;
		} else if (!(dy * factor < 0) && ay <= threshold) return !(ax > ay);
		beyond = true;
		return true;
	}

	function onDrag(e: PointerEvent): void {
		if (!dragging) return;
		const distance = (pointerStart - pos(e)) * factor;
		const opening = distance > 0;
		const abs = Math.abs(distance);
		const dragged = size ? abs / size : 0;
		if (!allowed && !shouldDrag(e.target, opening)) return;
		content.classList.add(DRAG_CLASS);
		allowed = true;
		style(content, { transition: 'none' });
		style(overlay, { transition: 'none' });
		if (opening) {
			const t = Math.min(dampen(distance) * -1, 0) * factor;
			style(content, { transform: isVertical(direction) ? `translate3d(0, ${t}px, 0)` : `translate3d(${t}px, 0, 0)` });
			return;
		}
		style(overlay, { opacity: `${1 - dragged}`, transition: 'none' });
		const t = abs * factor;
		style(content, { transform: isVertical(direction) ? `translate3d(0, ${t}px, 0)` : `translate3d(${t}px, 0, 0)` });
	}

	function reset(): void {
		style(content, { transform: 'translate3d(0, 0, 0)', transition: `transform ${DURATION}s ${EASE}` });
		style(overlay, { transition: `opacity ${DURATION}s ${EASE}`, opacity: '1' });
	}

	function onRelease(e: PointerEvent | null): void {
		if (!dragging) return;
		content.classList.remove(DRAG_CLASS);
		allowed = false;
		dragging = false;
		const swipe = translateOf(content, direction);
		if (!e || !shouldDrag(e.target, false) || !swipe || Number.isNaN(swipe)) return;
		const moved = pointerStart - pos(e);
		const velocity = Math.abs(moved) / (Date.now() - dragStart);
		// Moved toward opening: back to where it was.
		if (direction === 'bottom' || direction === 'right' ? moved > 0 : moved < 0) return reset();
		if (velocity > VELOCITY_THRESHOLD) return close();
		const rect = content.getBoundingClientRect();
		const visible = isVertical(direction) ? Math.min(rect.height, innerHeight) : Math.min(rect.width, innerWidth);
		if (Math.abs(swipe) >= visible * CLOSE_THRESHOLD) return close();
		reset();
	}

	const release = (e: PointerEvent | null) => {
		start = null;
		beyond = false;
		onRelease(e);
	};
	const onPointerDown = (e: PointerEvent) => {
		start = { x: e.pageX, y: e.pageY };
		const rect = content.getBoundingClientRect();
		size = isVertical(direction) ? rect.height : rect.width;
		dragging = true;
		dragStart = Date.now();
		(e.target as Element).setPointerCapture?.(e.pointerId);
		pointerStart = pos(e);
	};
	const onPointerMove = (e: PointerEvent) => {
		last = e;
		if (!start) return;
		const dx = e.pageX - start.x;
		const dy = e.pageY - start.y;
		const threshold = e.pointerType === 'touch' ? 10 : 2;
		if (inDirection(dx, dy, threshold)) onDrag(e);
		else if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) start = null;
	};
	const onPointerUp = (e: PointerEvent) => release(e);
	const onPointerOut = () => release(last);
	const onContextMenu = () => {
		if (last) release(last);
	};
	content.addEventListener('pointerdown', onPointerDown);
	content.addEventListener('pointermove', onPointerMove);
	content.addEventListener('pointerup', onPointerUp);
	content.addEventListener('pointerout', onPointerOut);
	content.addEventListener('contextmenu', onContextMenu);
	return (clear = true) => {
		content.removeEventListener('pointerdown', onPointerDown);
		content.removeEventListener('pointermove', onPointerMove);
		content.removeEventListener('pointerup', onPointerUp);
		content.removeEventListener('pointerout', onPointerOut);
		content.removeEventListener('contextmenu', onContextMenu);
		content.classList.remove(DRAG_CLASS);
		if (clear) for (const el of [content, overlay]) for (const k of ['transform', 'transition', 'opacity']) el?.style.removeProperty(k);
	};
}

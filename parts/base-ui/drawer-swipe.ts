// Base UI 1.6 Drawer's swipe to dismiss, for a drawer without snap points: what DrawerViewport (its pointer and touch
// handlers, canStart, onProgress, onRelease, resolveSwipeRelease, onDismiss) and useSwipeDismiss (start, move, damping,
// release velocity) do, with their constants. The popup follows the pointer through the CSS variables the drawer's own
// styles read (--drawer-swipe-movement-x/-y, and an inline transform while it drags), the backdrop fades through
// --drawer-swipe-progress, and a release past half the popup's size, or fast enough, closes it with
// --drawer-swipe-strength scaling the exit; otherwise it springs back.

type Direction = 'up' | 'down' | 'left' | 'right';
type Axis = 'vertical' | 'horizontal';

// useSwipeDismiss.
const REVERSE_CANCEL_THRESHOLD = 10;
const MIN_VELOCITY_DURATION_MS = 50;
const MIN_RELEASE_VELOCITY_DURATION_MS = 16;
const MAX_RELEASE_VELOCITY_AGE_MS = 80;
const IGNORE = 'button,a,input,select,textarea,label,[role="button"]';
// DrawerViewport.
const MIN_SWIPE_THRESHOLD = 10;
const FAST_SWIPE_VELOCITY = 0.5;
const MIN_SWIPE_RELEASE_VELOCITY = 0.2;
const MAX_SWIPE_RELEASE_VELOCITY = 4;
const MIN_SWIPE_RELEASE_DURATION_MS = 80;
const MAX_SWIPE_RELEASE_DURATION_MS = 360;
const MIN_SWIPE_RELEASE_SCALAR = 0.1;
const MAX_SWIPE_RELEASE_SCALAR = 1;
const SWIPE_IGNORE = '[data-base-ui-swipe-ignore]';
const CONTENT = '[data-drawer-content]';

const X = '--drawer-swipe-movement-x';
const Y = '--drawer-swipe-movement-y';
const PROGRESS = '--drawer-swipe-progress';
const STRENGTH = '--drawer-swipe-strength';

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const horizontal = (d: Direction) => d === 'left' || d === 'right';
const displacement = (d: Direction, dx: number, dy: number) => (d === 'up' ? -dy : d === 'down' ? dy : d === 'left' ? -dx : dx);
const validTime = (t: number) => (Number.isFinite(t) && t > 0 ? t : null);
const sqrtSigned = (v: number) => (v >= 0 ? v ** 0.5 : -(Math.abs(v) ** 0.5));

function transformOf(el: HTMLElement): { x: number; y: number; scale: number } {
	const transform = getComputedStyle(el).transform;
	if (!transform || transform === 'none') return { x: 0, y: 0, scale: 1 };
	const m = transform.match(/matrix(?:3d)?\(([^)]+)\)/);
	const v = m ? m[1]!.split(', ').map(parseFloat) : [];
	if (v.length === 6) return { x: v[4]!, y: v[5]!, scale: Math.sqrt(v[0]! * v[0]! + v[1]! * v[1]!) };
	if (v.length === 16) return { x: v[12]!, y: v[13]!, scale: v[0]! };
	return { x: 0, y: 0, scale: 1 };
}

// utils/scrollable.ts.
function scrollable(el: HTMLElement, axis: Axis): boolean {
	const style = getComputedStyle(el);
	const overflow = axis === 'vertical' ? style.overflowY : style.overflowX;
	if (overflow !== 'auto' && overflow !== 'scroll') return false;
	return axis === 'vertical' ? el.scrollHeight > el.clientHeight : el.scrollWidth > el.clientWidth;
}
const last = (el: Element) => el === document.documentElement || el === document.body;
function scrollableAncestor(target: Element | null, root: Element, axis: Axis): boolean {
	for (let el = target; el instanceof HTMLElement && el !== root && !last(el); el = el.parentElement) if (scrollable(el, axis)) return true;
	return false;
}
function scrollTarget(target: Element | null, root: HTMLElement, axis: Axis): HTMLElement | null {
	for (let el = target; el instanceof HTMLElement && el !== root && !last(el); el = el.parentElement) if (scrollable(el, axis)) return el;
	return scrollable(root, axis) ? root : null;
}
const scrollMetrics = (el: HTMLElement, axis: Axis) => (axis === 'vertical' ? { offset: el.scrollTop, max: Math.max(0, el.scrollHeight - el.clientHeight) } : { offset: el.scrollLeft, max: Math.max(0, el.scrollWidth - el.clientWidth) });
// A down or right drawer is dismissed from its scroller's start edge, an up or left one from its end.
const fromStart = (d: Direction) => d === 'down' || d === 'right';
function atStartEdge(el: HTMLElement, axis: Axis, d: Direction): boolean {
	const { offset, max } = scrollMetrics(el, axis);
	return fromStart(d) ? offset <= 0 : offset >= max;
}
function canSwipeFromEdge(el: HTMLElement, axis: Axis, d: Direction, delta: number): boolean {
	if (!(fromStart(d) ? delta > 0 : delta < 0)) return false;
	return atStartEdge(el, axis, d);
}

/** A text selection inside the drawer, or a range selected in its focused field: a touch then adjusts it, not the drawer. */
function selecting(root: HTMLElement): boolean {
	const active = document.activeElement;
	if (active && root.contains(active) && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) {
		try {
			const { selectionStart, selectionEnd } = active;
			if (selectionStart != null && selectionEnd != null && selectionStart < selectionEnd) return true;
		} catch {}
	}
	const selection = getSelection();
	if (!selection || selection.isCollapsed) return false;
	const el = (n: Node | null) => (n instanceof Element ? n : (n?.parentElement ?? null));
	return selection.containsNode(root, true) || root.contains(el(selection.anchorNode)) || root.contains(el(selection.focusNode));
}
const onRange = (event: Event) => event.composedPath().some((t) => t instanceof HTMLInputElement && t.type === 'range');

interface Gesture {
	readonly touch: boolean;
	readonly x: number;
	readonly y: number;
	readonly timeStamp: number;
	readonly target: EventTarget | null;
	readonly pointerId?: number;
	readonly native: Event;
}

/**
 * Wires the swipe on an open Base UI drawer popup (one with data-swipe-direction); `root` is its Drawer.Viewport (or
 * the popup), `backdrop` its Drawer.Backdrop, `dismiss` closes it as a swipe does. Returns the cleanup, which leaves the
 * variables a dismissing swipe set, so the exit animation starts where the pointer let go.
 */
export function installDrawerSwipe(popup: HTMLElement, root: HTMLElement, backdrop: HTMLElement | null, dismiss: () => void): () => void {
	const direction = (popup.getAttribute('data-swipe-direction') ?? 'down') as Direction;
	// Snap points move the drawer between them, which this does not port: it is left as it was.
	if (popup.hasAttribute('data-snap-points')) return () => {};
	const axis: Axis = horizontal(direction) ? 'horizontal' : 'vertical';

	// DrawerViewport's effect on open: resetSwipe and clearSwipeRelease, from the last time it was swiped away.
	for (const el of [popup, backdrop]) el?.removeAttribute('data-swipe-dismiss');
	popup.style.setProperty(X, '0px');
	popup.style.setProperty(Y, '0px');
	popup.style.setProperty(STRENGTH, '1');
	backdrop?.style.setProperty(PROGRESS, '0');

	let swiping = false;
	let pending: { x: number; y: number } | null = null;
	let fromScrollable = false;
	let sawPrimary = false;
	let firstMove = false;
	let start = { x: 0, y: 0 };
	let startTime: number | null = null;
	let baseline = { x: 0, y: 0 };
	let lastPos: { x: number; y: number } | null = null;
	let initial = { x: 0, y: 0, scale: 1 };
	let offset = { x: 0, y: 0 };
	let size = { width: 0, height: 0 };
	let threshold = MIN_SWIPE_THRESHOLD;
	let intended: Direction | undefined;
	let maxDisplacement = 0;
	let cancelled = false;
	let sample: { x: number; y: number; time: number } | null = null;
	let velocity = { x: 0, y: 0 };
	let snapshot: [string, string] | null = null;
	let lastPointerType = '';
	let touchState: { startX: number; startY: number; lastX: number; lastY: number; scroll: HTMLElement | null; cross: boolean; allow: boolean | null; preserveCross: boolean } | null = null;
	let ignoreTouch = false;

	const setSwiping = (on: boolean) => {
		if (swiping === on) return;
		swiping = on;
		for (const el of [popup, backdrop]) {
			if (on) el?.setAttribute('data-swiping', '');
			else el?.removeAttribute('data-swiping');
		}
	};
	const syncStyles = (on: boolean) => {
		const style = popup.style;
		if (on) {
			snapshot ??= [style.transition, style.transform];
			style.transition = 'none';
			style.transform = `translate3d(${offset.x}px,${offset.y}px,0) scale(${initial.scale})`;
		} else if (snapshot) {
			[style.transition, style.transform] = snapshot;
			snapshot = null;
		}
		style.setProperty(X, `${offset.x - initial.x}px`);
		style.setProperty(Y, `${offset.y - initial.y}px`);
	};
	// applySwipeProgress, for a drawer that is not nested.
	const progress = (value: number) => {
		const p = Number.isFinite(value) ? clamp(value, 0, 1) : 0;
		backdrop?.style.setProperty(PROGRESS, p > 0 ? `${p}` : '0');
	};
	const record = (o: { x: number; y: number }, time: number | null) => {
		if (time === null) return;
		if (sample && time > sample.time) {
			const ms = Math.max(time - sample.time, MIN_RELEASE_VELOCITY_DURATION_MS);
			velocity = { x: (o.x - sample.x) / ms, y: (o.y - sample.y) / ms };
		}
		sample = { x: o.x, y: o.y, time };
	};
	const clearPending = () => {
		pending = null;
		fromScrollable = false;
		lastPos = null;
	};

	// canStart: the point is on the popup; a touch leaves a text selection to be adjusted.
	function canStart(x: number, y: number, touch: boolean, native: Event): boolean {
		const at = document.elementFromPoint(x, y);
		if (!at || !popup.contains(at)) return false;
		if (touch && selecting(popup)) return false;
		if (native.type === 'touchstart' && at.closest(SWIPE_IGNORE)) return false;
		return true;
	}

	function startAt(g: Gesture, pos: { x: number; y: number }, ignoreScrollable = false): boolean {
		fromScrollable = false;
		const target = document.elementFromPoint(pos.x, pos.y) ?? (g.target instanceof Element ? g.target : null);
		const scrolled = g.touch ? scrollTarget(target, document.body, axis) : null;
		if (scrolled && !ignoreScrollable) return false;
		fromScrollable = Boolean(scrolled && ignoreScrollable);
		// ignoreSelectorWhenTouch is false for a drawer: a touch on a button still swipes it, a mouse press does not.
		if (!g.touch && target?.closest(IGNORE)) return false;
		if (!ignoreScrollable && scrollableAncestor(target, popup, axis)) return false;
		cancelled = false;
		intended = undefined;
		maxDisplacement = 0;
		start = pos;
		startTime = validTime(g.timeStamp);
		baseline = pos;
		lastPos = pos;
		size = { width: popup.offsetWidth, height: popup.offsetHeight };
		threshold = Math.max((horizontal(direction) ? size.width : size.height) * 0.5, MIN_SWIPE_THRESHOLD);
		initial = transformOf(popup);
		offset = { x: initial.x, y: initial.y };
		sample = null;
		velocity = { x: 0, y: 0 };
		record(offset, startTime);
		if (!g.touch && g.pointerId !== undefined) {
			try {
				popup.setPointerCapture(g.pointerId);
			} catch {}
		}
		// onSwipeStart: a mouse drag drops a text selection inside the popup.
		if (!g.touch) {
			const selection = getSelection();
			const el = (n: Node | null) => (n instanceof Element ? n : (n?.parentElement ?? null));
			if (selection && !selection.isCollapsed && (popup.contains(el(selection.anchorNode)) || popup.contains(el(selection.focusNode)))) selection.removeAllRanges();
		}
		setSwiping(true);
		firstMove = true;
		progress(0);
		syncStyles(true);
		return true;
	}

	function begin(g: Gesture): void {
		pending = { x: g.x, y: g.y };
		fromScrollable = false;
		sawPrimary = false;
		if (!canStart(g.x, g.y, g.touch, g.native)) return;
		if (startAt(g, { x: g.x, y: g.y })) pending = null;
	}

	function cancel(g: Gesture): void {
		clearPending();
		if (!swiping) return;
		setSwiping(false);
		offset = { x: initial.x, y: initial.y };
		sawPrimary = false;
		syncStyles(false);
		if (g.pointerId !== undefined && popup.hasPointerCapture(g.pointerId)) popup.releasePointerCapture(g.pointerId);
		progress(0);
	}

	function moveCore(g: Gesture, pos: { x: number; y: number }, movement: { x: number; y: number }): void {
		if (!swiping) return;
		if (g.touch && !fromScrollable && scrollTarget(g.target instanceof Element ? g.target : null, root, axis)) return;
		if (!g.touch) g.native.preventDefault();
		// The first move is where the drag starts, as iOS delays it after the press.
		if (firstMove) {
			start = pos;
			const t = validTime(g.timeStamp);
			if (t !== null) startTime = t;
			firstMove = false;
		}
		if ((movement.y < 0 && pos.y > baseline.y) || (movement.y > 0 && pos.y < baseline.y)) baseline = { x: baseline.x, y: pos.y };
		if ((movement.x < 0 && pos.x > baseline.x) || (movement.x > 0 && pos.x < baseline.x)) baseline = { x: pos.x, y: baseline.y };
		const dx = pos.x - start.x;
		const dy = pos.y - start.y;
		if (!intended) {
			const candidate: Direction = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
			if (candidate === direction && (dx !== 0 || dy !== 0)) {
				intended = candidate;
				maxDisplacement = displacement(candidate, dx, dy);
			}
		} else {
			const current = displacement(intended, pos.x - baseline.x, pos.y - baseline.y);
			if (current > threshold) cancelled = false;
			else if (maxDisplacement - current >= REVERSE_CANCEL_THRESHOLD) cancelled = true;
		}
		// Against the dismiss direction the drawer moves by the square root of the distance.
		const along = horizontal(direction) ? dx : dy;
		const damped = (direction === 'down' || direction === 'right' ? along < 0 : along > 0) ? sqrtSigned(along) : along;
		offset = horizontal(direction) ? { x: initial.x + damped, y: initial.y } : { x: initial.x, y: initial.y + damped };
		syncStyles(true);
		record(offset, validTime(g.timeStamp));
		const sizeAlong = horizontal(direction) ? size.width : size.height;
		const scale = initial.scale || 1;
		if (sizeAlong <= 0 || scale <= 0) return progress(0);
		const moved = displacement(direction, offset.x - initial.x, offset.y - initial.y);
		progress(moved <= 0 ? 0 : moved / (sizeAlong * scale));
	}

	function move(g: Gesture): void {
		const pos = { x: g.x, y: g.y };
		let endAfter = false;
		if (!g.touch) {
			const buttons = (g.native as PointerEvent).buttons;
			const primary = buttons % 2 === 1;
			if (primary) sawPrimary = true;
			// A non-primary button taking over cancels; a move with no button after one with it is the release.
			if (buttons !== 0 && !primary) return cancel(g);
			if (buttons === 0 && sawPrimary) {
				if (!swiping) return end(g);
				endAfter = true;
			}
		}
		if (!swiping && pending) {
			if (!g.touch && g.native.defaultPrevented) return clearPending();
			if (canStart(pos.x, pos.y, g.touch, g.native)) {
				const from = pending;
				let ignoreScrollable = false;
				if (g.touch) {
					const target = document.elementFromPoint(pos.x, pos.y) ?? (g.target instanceof Element ? g.target : null);
					const scrolled = scrollTarget(target, document.body, axis);
					if (scrolled && (popup.contains(scrolled) || scrolled.contains(popup))) {
						const d = horizontal(direction) ? pos.x - from.x : pos.y - from.y;
						if (d !== 0) {
							if (!canSwipeFromEdge(scrolled, axis, direction, d)) return;
							ignoreScrollable = true;
						}
					}
				}
				if (startAt(g, pos, ignoreScrollable)) {
					pending = null;
					if (ignoreScrollable) {
						// Keep what moved between the touch and the move that started it, so a quick flick dismisses.
						start = from;
						baseline = from;
						lastPos = from;
						firstMove = false;
					} else fromScrollable = false;
				}
			}
		}
		const previous = lastPos;
		lastPos = pos;
		moveCore(g, pos, previous ? { x: pos.x - previous.x, y: pos.y - previous.y } : { x: 0, y: 0 });
		if (endAfter) end(g);
	}

	// resolveSwipeRelease: how much of the exit's duration the remaining distance takes at the release velocity.
	function strength(dx: number, dy: number, vx: number, vy: number, rvx: number, rvy: number): number | null {
		const d = intended;
		if (!d) return null;
		const sizeAlong = horizontal(d) ? popup.offsetWidth : popup.offsetHeight;
		if (!Number.isFinite(sizeAlong) || sizeAlong <= 0) return null;
		const translation = horizontal(d) ? dx : dy;
		const remaining = Math.max(0, sizeAlong - (d === 'left' || d === 'up' ? -translation : translation));
		if (!Number.isFinite(remaining) || remaining <= 0) return null;
		const axisVelocity = horizontal(d) ? rvx : rvy;
		const resolved = Math.abs(axisVelocity) > 0 && Number.isFinite(axisVelocity) ? axisVelocity : horizontal(d) ? vx : vy;
		const directional = d === 'left' || d === 'up' ? -resolved : resolved;
		if (!Number.isFinite(directional) || directional <= MIN_SWIPE_RELEASE_VELOCITY) return null;
		const ms = clamp(remaining / clamp(directional, MIN_SWIPE_RELEASE_VELOCITY, MAX_SWIPE_RELEASE_VELOCITY), MIN_SWIPE_RELEASE_DURATION_MS, MAX_SWIPE_RELEASE_DURATION_MS);
		const normalized = (ms - MIN_SWIPE_RELEASE_DURATION_MS) / (MAX_SWIPE_RELEASE_DURATION_MS - MIN_SWIPE_RELEASE_DURATION_MS);
		const scalar = clamp(MIN_SWIPE_RELEASE_SCALAR + normalized * (MAX_SWIPE_RELEASE_SCALAR - MIN_SWIPE_RELEASE_SCALAR), MIN_SWIPE_RELEASE_SCALAR, MAX_SWIPE_RELEASE_SCALAR);
		return Number.isFinite(scalar) && scalar > 0 ? scalar : null;
	}

	function end(g: Gesture): void {
		const dx = offset.x - initial.x;
		const dy = offset.y - initial.y;
		if (!swiping) {
			clearPending();
			progress(0);
			return;
		}
		setSwiping(false);
		clearPending();
		sawPrimary = false;
		if (!g.touch && g.pointerId !== undefined && popup.hasPointerCapture(g.pointerId)) popup.releasePointerCapture(g.pointerId);
		const endTime = validTime(g.timeStamp);
		const ms = startTime !== null && endTime !== null && endTime > startTime ? endTime - startTime : 0;
		const vms = ms > 0 ? Math.max(ms, MIN_VELOCITY_DURATION_MS) : 0;
		const vx = vms > 0 ? dx / vms : 0;
		const vy = vms > 0 ? dy / vms : 0;
		let rvx = velocity.x;
		let rvy = velocity.y;
		if (sample && endTime !== null && endTime >= sample.time) {
			const age = endTime - sample.time;
			if (age <= MAX_RELEASE_VELOCITY_AGE_MS) {
				const sms = Math.max(age, MIN_RELEASE_VELOCITY_DURATION_MS);
				const sx = (offset.x - sample.x) / sms;
				const sy = (offset.y - sample.y) / sms;
				if (sx !== 0) rvx = sx;
				if (sy !== 0) rvy = sy;
			} else {
				rvx = 0;
				rvy = 0;
			}
		}
		const back = () => {
			offset = { x: initial.x, y: initial.y };
			syncStyles(false);
			progress(0);
		};
		const close = () => {
			syncStyles(false);
			backdrop?.style.setProperty(PROGRESS, '0');
			dismiss();
		};
		// onRelease, without snap points: a decision once the swipe has a direction.
		let decision: boolean | undefined;
		if (intended) {
			const delta = displacement(intended, dx, dy);
			const v = displacement(intended, vx, vy);
			decision = delta > 0 && (v >= FAST_SWIPE_VELOCITY || delta > threshold);
			if (decision) {
				// startSwipeRelease: the ending styles start now, so the popup does not sit still before its exit.
				for (const el of [popup, backdrop]) el?.setAttribute('data-swipe-dismiss', '');
				popup.style.removeProperty('transition');
				popup.setAttribute('data-ending-style', '');
				const s = strength(dx, dy, vx, vy, rvx, rvy);
				popup.style.setProperty(STRENGTH, s !== null && Number.isFinite(s) && s > 0 ? `${s}` : '1');
			}
		}
		if (decision === undefined && cancelled) return back();
		const closes = decision ?? displacement(direction, dx, dy) > threshold;
		if (closes) close();
		else back();
	}

	const pointer = (e: PointerEvent): Gesture => ({ touch: false, x: e.clientX, y: e.clientY, timeStamp: e.timeStamp, target: e.target, pointerId: e.pointerId, native: e });
	const touchOf = (e: TouchEvent): Gesture => {
		const t = e.touches[0];
		return { touch: true, x: t?.clientX ?? 0, y: t?.clientY ?? 0, timeStamp: e.timeStamp, target: e.target, native: e };
	};

	// DrawerViewport's pointer handlers: a touch goes through its touch handlers instead.
	const onPointerDown = (e: PointerEvent) => {
		lastPointerType = e.pointerType;
		if (e.pointerType === 'touch') return;
		const at = document.elementFromPoint(e.clientX, e.clientY);
		// A mouse drag starts outside Drawer.Content (on a swipe handle), so it selects text inside it.
		if (at?.closest(SWIPE_IGNORE) || at?.closest(CONTENT)) return;
		if (e.defaultPrevented || e.button !== 0) return;
		begin(pointer(e));
	};
	const onPointerMove = (e: PointerEvent) => {
		if (e.pointerType !== 'touch') move(pointer(e));
	};
	const onPointerUp = (e: PointerEvent) => {
		if (lastPointerType === e.pointerType) lastPointerType = '';
		if (e.pointerType !== 'touch') end(pointer(e));
	};
	const onTouchStart = (e: TouchEvent) => {
		const t = e.touches[0];
		if (!t || lastPointerType === 'pen') return;
		if (onRange(e)) {
			ignoreTouch = false;
			touchState = null;
			return;
		}
		const target = e.target instanceof Element ? e.target : null;
		if (target && !root.contains(target)) {
			ignoreTouch = true;
			touchState = null;
			return;
		}
		ignoreTouch = Boolean(document.elementFromPoint(t.clientX, t.clientY)?.closest(SWIPE_IGNORE));
		if (ignoreTouch) {
			touchState = null;
			return;
		}
		const scroll = target ? scrollTarget(target, root, axis) : null;
		const cross = target ? scrollTarget(target, root, axis === 'vertical' ? 'horizontal' : 'vertical') !== null : false;
		touchState = { startX: t.clientX, startY: t.clientY, lastX: t.clientX, lastY: t.clientY, scroll, cross, allow: scroll ? (atStartEdge(scroll, axis, direction) ? null : false) : null, preserveCross: false };
		begin(touchOf(e));
	};
	const onTouchEnd = (e: TouchEvent) => {
		ignoreTouch = false;
		touchState = null;
		lastPointerType = '';
		end(touchOf(e));
	};
	// handleNativeTouchMove: a capturing listener claims the move unless a scroller inside the drawer should scroll.
	const onTouchMove = (e: TouchEvent) => {
		if (ignoreTouch) return;
		const t = e.touches[0];
		const state = touchState;
		if (!t || !state) return;
		const update = () => {
			state.lastX = t.clientX;
			state.lastY = t.clientY;
		};
		const vertical = axis === 'vertical';
		const axisDelta = vertical ? t.clientY - state.lastY : t.clientX - state.lastX;
		if (onRange(e)) {
			state.allow = false;
			return update();
		}
		if (e.touches.length === 2 || selecting(root)) return update();
		if (!state.preserveCross && state.allow !== true && state.cross) {
			const along = Math.abs(vertical ? t.clientY - state.startY : t.clientX - state.startX);
			const across = Math.abs(vertical ? t.clientX - state.startX : t.clientY - state.startY);
			if (across >= 6 && across > along + 2) state.preserveCross = true;
		}
		if (state.preserveCross) return update();
		const scroll = state.scroll;
		const g = touchOf(e);
		const claim = () => {
			e.stopPropagation();
			move(g);
		};
		if (!scroll || scroll === document.documentElement || scroll === document.body) {
			if (e.cancelable) e.preventDefault();
			claim();
			return update();
		}
		if (!(vertical ? scroll.scrollHeight > scroll.clientHeight : scroll.scrollWidth > scroll.clientWidth)) {
			if (e.cancelable) e.preventDefault();
			e.stopPropagation();
			return update();
		}
		if (axisDelta !== 0) {
			const edge = canSwipeFromEdge(scroll, axis, direction, axisDelta);
			if (!state.allow) {
				if (!e.cancelable) state.allow = false;
				else if (edge) {
					state.allow = true;
					e.preventDefault();
				} else state.allow = false;
			} else if (e.cancelable) e.preventDefault();
		}
		if (state.allow === true) claim();
		update();
	};

	root.addEventListener('pointerdown', onPointerDown);
	root.addEventListener('pointermove', onPointerMove);
	root.addEventListener('pointerup', onPointerUp);
	root.addEventListener('pointercancel', onPointerUp);
	root.addEventListener('touchstart', onTouchStart);
	root.addEventListener('touchend', onTouchEnd);
	root.addEventListener('touchcancel', onTouchEnd);
	document.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
	return () => {
		root.removeEventListener('pointerdown', onPointerDown);
		root.removeEventListener('pointermove', onPointerMove);
		root.removeEventListener('pointerup', onPointerUp);
		root.removeEventListener('pointercancel', onPointerUp);
		root.removeEventListener('touchstart', onTouchStart);
		root.removeEventListener('touchend', onTouchEnd);
		root.removeEventListener('touchcancel', onTouchEnd);
		document.removeEventListener('touchmove', onTouchMove, { capture: true });
		if (swiping) {
			setSwiping(false);
			syncStyles(false);
		}
	};
}

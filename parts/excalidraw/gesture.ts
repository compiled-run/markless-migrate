// App.tsx's two-finger gesture on touch screens: the pointers down, pinch zoom and pan (updateGestureOnPointerDown, updateMultiTouchGesture, removePointer).
import { setState, type Editor } from './state.ts';

export interface Gesture {
	readonly pointers: Map<number, { x: number; y: number }>;
	lastCenter: { x: number; y: number } | null;
	initialDistance: number | null;
	initialScale: number | null;
	/** The state the moves of one task start from: App's setState updaters in one React batch all read it, so the last move's view wins. */
	batch: Record<string, any> | null;
}

export const newGesture = (): Gesture => ({ pointers: new Map(), lastCenter: null, initialDistance: null, initialScale: null, batch: null });

/** gesture.ts's getCenter. */
function center(pointers: Gesture['pointers']): { x: number; y: number } {
	const all = [...pointers.values()];
	return { x: all.reduce((sum, p) => sum + p.x, 0) / all.length, y: all.reduce((sum, p) => sum + p.y, 0) / all.length };
}

/** gesture.ts's getDistance. */
const distance = ([a, b]: { x: number; y: number }[]): number => Math.hypot(a!.x - b!.x, a!.y - b!.y);

/** updateGestureOnPointerDown. */
export function gestureDown(ed: Editor, event: PointerEvent): void {
	const { gesture } = ed;
	gesture.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	if (gesture.pointers.size !== 2) return;
	gesture.lastCenter = center(gesture.pointers);
	gesture.initialScale = ed.state.zoom.value;
	gesture.initialDistance = distance([...gesture.pointers.values()]);
}

/** updateMultiTouchGesture: two pointers down zoom by their spread and pan by their centre. */
export function gestureMove(ed: Editor, event: PointerEvent): void {
	const { gesture, e } = ed;
	if (gesture.pointers.has(event.pointerId)) gesture.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	const { initialScale, lastCenter, initialDistance } = gesture;
	if (gesture.pointers.size !== 2 || !lastCenter || !initialScale || !initialDistance) {
		gesture.lastCenter = gesture.initialDistance = gesture.initialScale = null;
		return;
	}
	const now = center(gesture.pointers);
	const deltaX = now.x - lastCenter.x;
	const deltaY = now.y - lastCenter.y;
	gesture.lastCenter = now;
	const scaleFactor = ed.state.activeTool.type === 'freedraw' && ed.state.penMode ? 1 : distance([...gesture.pointers.values()]) / initialDistance;
	const nextZoom = scaleFactor ? e.getNormalizedZoom(initialScale * scaleFactor) : ed.state.zoom.value;
	if (!gesture.batch) {
		gesture.batch = ed.state;
		setTimeout(() => (gesture.batch = null));
	}
	const zoomed = e.getViewportForZoomWithScrollConstraints({ viewportX: now.x, viewportY: now.y, nextZoom }, gesture.batch);
	const zoomValue = zoomed.zoom.value;
	ed.host.viewport.translate({ zoom: zoomed.zoom, scrollX: zoomed.scrollX + (2 * deltaX) / zoomValue, scrollY: zoomed.scrollY + (2 * deltaY) / zoomValue, shouldCacheIgnoreZoom: true }, { zoomPreConstrained: true });
	if (!ed.host.viewport.isLockedTransitionPending) ed.host.resetShouldCacheIgnoreZoomDebounced();
}

/** removePointer, on every pointerup in the document. */
export function gestureUp(ed: Editor, event: PointerEvent): void {
	const { gesture } = ed;
	const wasMultiTouch = gesture.pointers.size >= 2;
	gesture.pointers.delete(event.pointerId);
	if (wasMultiTouch && gesture.pointers.size < 2 && ed.state.scrollConstraints) ed.host.viewport.releaseOverscroll();
}

// App.tsx's module-level didTapTwice, tappedTwiceTimer and firstTapPosition.
let didTapTwice = false;
let tappedTwiceTimer = 0;
let firstTapPosition: { x: number; y: number } | null = null;

const resetTapTwice = () => {
	didTapTwice = false;
	firstTapPosition = null;
};

/** onTouchStart: the first touch arms the tap-twice window; a second finger down then drops the selection while the fingers zoom and pan. */
export function touchStart(ed: Editor, event: TouchEvent): void {
	if (!didTapTwice) {
		didTapTwice = true;
		if (event.touches.length === 1) firstTapPosition = { x: event.touches[0]!.clientX, y: event.touches[0]!.clientY };
		clearTimeout(tappedTwiceTimer);
		tappedTwiceTimer = window.setTimeout(resetTapTwice, ed.e.TAP_TWICE_TIMEOUT);
		return;
	}
	// The double tap's text is the canvas's dblclick here (text.ts), which the browser fires for it.
	if (event.touches.length === 1 && firstTapPosition) {
		didTapTwice = false;
		clearTimeout(tappedTwiceTimer);
	}
	if (event.touches.length === 2) {
		setState(ed, { selectedElementIds: ed.e.makeNextSelectedElementIds({}, ed.state), activeEmbeddable: null });
		ed.repaint();
	}
}

/** onTouchEnd: a finger lifted while another stays gives back the selection the gesture's press set aside; the last one ends the gesture. */
export function touchEnd(ed: Editor, event: TouchEvent): void {
	if (event.touches.length > 0) {
		setState(ed, { previousSelectedElementIds: {}, selectedElementIds: ed.e.makeNextSelectedElementIds(ed.state.previousSelectedElementIds, ed.state) });
		ed.repaint();
	} else ed.gesture.pointers.clear();
}

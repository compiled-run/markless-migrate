// Zoom and scroll on the engine's own AppViewport and AppWheel: the wheel and Safari's pinch as App.tsx listens for them, actionZoomIn,
// actionZoomOut and actionResetZoom's perform and keys, and the zoom menu trigger's percentage.
import { setState, type AppState, type Editor } from './state.ts';

/** App.tsx's setState as AppViewport calls it: an update or an updater of the previous state, null for none; the editor draws it. */
function hostSetState(ed: Editor, update: AppState | null | ((prev: AppState) => AppState | null)): void {
	const next = typeof update === 'function' ? update(ed.state) : update;
	if (!next) return;
	setState(ed, next);
	ed.toolChanged();
	ed.repaint();
}

/**
 * The container as AppViewport measures it: only the viewport UI that renders a box, as on the original. Convert's hidden phone
 * copy of the toolbar and the box-less copies of a layer's ancestors carry the same data-viewport-ui and would read as a full-height bar.
 */
function measuredContainer(container: HTMLElement) {
	const rendered = (selector: string) => [...container.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getClientRects().length > 0);
	return { getBoundingClientRect: () => container.getBoundingClientRect(), querySelectorAll: rendered, querySelector: (selector: string) => rendered(selector)[0] ?? null };
}

/** Gives the engine's app view what AppViewport and AppWheel read, and listens for the wheel, the pointer and Safari's gestures. */
export function startViewport(ed: Editor): void {
	const { e, host } = ed;
	Object.assign(host, {
		setState: (update: Parameters<typeof hostSetState>[1]) => hostSetState(ed, update),
		requestUnfollow: () => {},
		isNavigationEnabled: () => true,
		unmounted: false,
		pan: { isActive: () => ed.panning === true, flushMove: () => {} },
		resetShouldCacheIgnoreZoomDebounced: e.debounce(() => hostSetState(ed, { shouldCacheIgnoreZoom: false }), 300),
	});
	host.viewport = new e.AppViewport(host, { getContainer: () => measuredContainer(ed.container), getStylesPanelMode: () => 'full', isGestureActive: () => ed.gesture.pointers.size >= 2 || ed.panning === true });
	host.wheel = new e.AppWheel(host);
	ed.container.addEventListener('wheel', host.wheel.handle, { passive: false });
	const overscroll = (event: PointerEvent) => {
		// React's pointerleave does not fire into a portal the editor renders (its modals and popovers, in their own .excalidraw roots).
		if (event.type === 'pointerleave' && event.relatedTarget instanceof Element && event.relatedTarget.closest('.excalidraw')) return;
		document.documentElement.style.overscrollBehaviorX = event.type === 'pointerenter' ? 'none' : 'auto';
	};
	ed.container.addEventListener('pointerenter', overscroll);
	ed.container.addEventListener('pointerleave', overscroll);
	// The browser gives the editor React mounts under a resting pointer its pointerenter; the page drawn before this runs got
	// that pointer before any listener was here, so a pointer already over the editor counts as having entered.
	if (ed.container.matches(':hover')) document.documentElement.style.overscrollBehaviorX = 'none';
	document.addEventListener('pointermove', (event) => {
		host.viewport.lastPosition.x = event.clientX;
		host.viewport.lastPosition.y = event.clientY;
	}, { passive: false });
	let initialScale: number | null = null;
	document.addEventListener('gesturestart', (event) => {
		event.preventDefault();
		initialScale = ed.state.zoom.value;
	});
	document.addEventListener('gesturechange', (event) => {
		event.preventDefault();
		const scale = (event as Event & { scale: number }).scale;
		if (initialScale) zoomAt(ed, initialScale * scale, host.viewport.lastPosition.x, host.viewport.lastPosition.y);
	});
	document.addEventListener('gestureend', (event) => {
		event.preventDefault();
		initialScale = null;
	});
}

function zoomAt(ed: Editor, zoom: number, viewportX: number, viewportY: number): void {
	const { e } = ed;
	ed.host.viewport.translate((state: AppState) => e.getViewportForZoomWithScrollConstraints({ viewportX, viewportY, nextZoom: e.getNormalizedZoom(zoom) }, state), { zoomPreConstrained: true, preserveScrollConstraintsSnapBack: true });
}

/** The zoom actions' perform: a step in or out, or back to 100%, around the middle of the canvas. */
export function zoom(ed: Editor, step: 'in' | 'out' | 'reset'): void {
	const { e, state } = ed;
	const next = step === 'in' ? state.zoom.value + e.ZOOM_STEP : step === 'out' ? state.zoom.value - e.ZOOM_STEP : state.scrollConstraints?.lockZoom ? state.scrollConstraints.zoom : 1;
	const anchor = { viewportX: state.width / 2 + state.offsetLeft, viewportY: state.height / 2 + state.offsetTop };
	ed.host.setState({ ...e.getViewportForZoomWithScrollConstraints({ ...anchor, nextZoom: e.getNormalizedZoom(next) }, state) });
	ed.store.scheduleAction(e.CaptureUpdateAction.EVENTUALLY);
}

/** The zoom actions' keyTest. */
export function zoomForKey(ed: Editor, event: KeyboardEvent): 'in' | 'out' | 'reset' | undefined {
	const { CODES, KEYS } = ed.e;
	if (!(event[KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey'] || event.shiftKey)) return undefined;
	if (event.code === CODES.EQUAL || event.code === CODES.NUM_ADD) return 'in';
	if (event.code === CODES.MINUS || event.code === CODES.NUM_SUBTRACT) return 'out';
	if (event.code === CODES.ZERO || event.code === CODES.NUM_ZERO) return 'reset';
	return undefined;
}

/** The zoom menu trigger as the footer renders it: the zoom as a whole percentage, in its text and label. */
export function showZoom(ed: Editor): void {
	const trigger = ed.container.querySelector('[data-testid="zoom-menu-trigger"]');
	const text = trigger?.firstChild;
	if (!trigger || text?.nodeType !== 3) return; // a text node
	const percent = `${(ed.state.zoom.value * 100).toFixed(0)}%`;
	if ((text as Text).data !== percent) (text as Text).data = percent;
	trigger.setAttribute('aria-label', `${ed.e.t('labels.zoom')}: ${percent}`);
}

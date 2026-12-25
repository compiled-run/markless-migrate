// actionToggleMinimap and Minimap: the toggle (its footer button, the context menu and the command palette) and Excalidraw's own
// MinimapController on the box the page shows while the minimap is on, which draws the scene and the viewport and moves the view.
import { runAction } from './menus.ts';
import type { Editor } from './state.ts';

const BOX = '.minimap';
const BUTTON = 'button[data-testid="button-minimap"]';
const controllers = new Map<HTMLElement, { destroy(): void }>();

/** actionToggleMinimap's perform. */
export function toggleMinimap(ed: Editor): void {
	runAction(ed, { name: 'minimap', perform: (_, appState) => ({ appState: { ...appState, minimapEnabled: !appState.minimapEnabled }, captureUpdate: ed.e.CaptureUpdateAction.EVENTUALLY }) });
}

/** The footer button's IconButton onSelect: the page's toggle flips the box with it. */
export function minimapClick(ed: Editor, target: Element): boolean {
	if (!target.closest(BUTTON)) return false;
	toggleMinimap(ed);
	return true;
}

/**
 * Minimap's effect: a MinimapController for each box shown, destroyed with it. The controller makes its canvas and appends it to the box;
 * the box the page renders already holds that canvas (convert captured it), so the controller is given that one.
 */
function startController(ed: Editor, box: HTMLElement): void {
	const canvas = box.querySelector<HTMLCanvasElement>('canvas.minimap__canvas');
	if (!canvas) return;
	const doc = new Proxy(document, {
		get: (target, key) => {
			if (key === 'createElement') return (tag: string) => (tag === 'canvas' ? canvas : target.createElement(tag));
			const value = Reflect.get(target, key);
			return typeof value === 'function' ? value.bind(target) : value;
		},
	});
	Object.defineProperty(box, 'ownerDocument', { configurable: true, value: doc });
	Object.defineProperty(box, 'appendChild', { configurable: true, value: (node: Node) => (node === canvas ? node : Element.prototype.appendChild.call(box, node)) });
	// The controller renders in a worker where one exists; this build's worker chunk imports through the page's import map, which a
	// module worker does not have, so it is constructed as where Worker is not defined and renders on the main thread.
	const worker = Object.getOwnPropertyDescriptor(window, 'Worker');
	Object.defineProperty(window, 'Worker', { configurable: true, value: undefined });
	try {
		controllers.set(box, new ed.e.MinimapController(ed.host, box));
	} finally {
		if (worker) Object.defineProperty(window, 'Worker', worker);
	}
}

// MinimapAnnouncementDot: shown through 2026-11-19 (UTC), dismissed for good (EditorLocalStorage) once the minimap is on, whichever way.
const ANNOUNCEMENT_END = Date.UTC(2026, 10, 20);
const ANNOUNCEMENT_DISMISSED = 'excalidraw-minimap-announcement-dismissed';

/** MinimapAnnouncementDot's effect: with the minimap on and the announcement not yet over nor dismissed, it is dismissed. */
function dismissAnnouncement(): void {
	if (Date.now() >= ANNOUNCEMENT_END || localStorage.getItem(ANNOUNCEMENT_DISMISSED) !== null) return;
	localStorage.setItem(ANNOUNCEMENT_DISMISSED, JSON.stringify(true));
}

/** The page's toggle follows minimapEnabled (a change from the context menu or the palette), and each shown box has its controller. */
export function showMinimap(ed: Editor): void {
	const on = ed.state.minimapEnabled === true;
	if (on) dismissAnnouncement();
	for (const button of ed.container.querySelectorAll(BUTTON)) {
		if (button.getAttribute('aria-pressed') === String(on)) continue;
		button.dispatchEvent(new CustomEvent('mmset', { detail: on }));
		// Markless renders the box after this event: the next frame starts its controller.
		requestAnimationFrame(() => ed.repaint());
	}
	for (const [box, controller] of controllers) {
		if (box.isConnected && on) continue;
		controller.destroy();
		controllers.delete(box);
	}
	if (!on) return;
	for (const box of ed.container.querySelectorAll<HTMLElement>(BOX)) if (!controllers.has(box) && box.checkVisibility()) startController(ed, box);
}

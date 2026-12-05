// App.renderFrameNames: each frame in view has its name above its top-left corner. The names are the page's declared list of frame
// names (lib/site/lists.json), its rows given by mmlist; a press on one is a press on the canvas, as its onPointerDown makes it.
import type { Editor, El } from './state.ts';

const LIST = 'frame-names';
const shown = new WeakMap<Editor, string>();

/** The frame names' rows: one per frame in view, placed from the bottom as App places them (so the canvas export can place them alike). */
export function showFrameNames(ed: Editor): void {
	const { e, state } = ed;
	const items: Record<string, string>[] = [];
	if (state.frameRendering.enabled && state.frameRendering.name) {
		const dpr = window.devicePixelRatio;
		const { offsetLeft, offsetTop, scrollX, scrollY, zoom } = state;
		const elementsMap = ed.scene.getNonDeletedElementsMap();
		const style = e.FRAME_STYLE;
		for (const f of ed.scene.getNonDeletedFramesLikes() as El[]) {
			if (!e.isElementInViewport(f, ed.canvas.width / dpr, ed.canvas.height / dpr, { offsetLeft, offsetTop, scrollX, scrollY, zoom }, elementsMap)) continue;
			const { x, y } = e.sceneCoordsToViewportCoords({ sceneX: f.x, sceneY: f.y }, state);
			const color = state.theme === e.THEME.DARK ? style.nameColorDarkTheme : style.nameColorLightTheme;
			items.push({
				key: f.id,
				id: `excalidraw-frame-name-${f.id}`,
				style: [
					'position: absolute', `opacity: ${f.opacity / 100}`, `bottom: ${state.height + style.nameOffsetY - y + offsetTop}px`, `left: ${x - offsetLeft}px`, 'z-index: 2',
					`font-size: ${style.nameFontSize}px`, `color: ${color}`, `line-height: ${style.nameLineHeight}`, 'width: max-content', `max-width: ${f.width * zoom.value}px`, 'overflow: hidden',
					'white-space: nowrap', 'text-overflow: ellipsis', `cursor: ${e.CURSOR_TYPE.MOVE}`, `pointer-events: ${state.viewModeEnabled ? 'none' : 'all'}`,
				].join('; ') + ';',
				label: e.getFrameLikeTitle(f),
			});
		}
	}
	const sent = JSON.stringify(items);
	if (shown.get(ed) === sent) return;
	shown.set(ed, sent);
	ed.container.dispatchEvent(new CustomEvent('mmlist', { bubbles: true, detail: { name: LIST, items } }));
}

/** A frame name's row, which its onPointerDown hands to the canvas's. */
export const isFrameName = (target: Element): boolean => target.closest('.frame-name') !== null;

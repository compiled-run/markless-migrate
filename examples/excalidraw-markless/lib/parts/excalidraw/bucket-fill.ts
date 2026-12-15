// AppBucketFill: a press arms a fill and its release commits it, at the press, through the engine's computeBucketFillPolygon (a new
// strokeless polygon line under the region's owner, or the existing fill restyled); B again cycles the fill color, and Alt held opens a
// temporary eye dropper whose pick becomes the fill color. App.openEyeDropper (I, Shift+S, Shift+G) is here too.
import { capture } from './history.ts';
import { runAction, syncActionResult, type Action } from './menus.ts';
import { activeEyeDropper, setActiveEyeDropper, type EyeDropperProperties } from './eyedropper.ts';
import { topLayerFrameAt } from './frames.ts';
import { elementAt, setState, type Editor, type El, type Press, type Session } from './state.ts';

const pending = new WeakMap<Editor, { x: number; y: number }>();
const temporary = new WeakMap<Editor, EyeDropperProperties>();

/** actionChangeBucketFillBackgroundColor's perform. */
const changeBucketFillBackgroundColor = (ed: Editor): Action => ({ name: 'changeBucketFillBackgroundColor', perform: (_: readonly El[], appState: Record<string, unknown>, value: unknown) => ({ appState: { ...appState, ...(value as object) }, captureUpdate: ed.e.CaptureUpdateAction.EVENTUALLY }) });

/** getBucketFillBackgroundColor: the shared background color, green where it is transparent (dark-filtered for display only). */
export function bucketFillColor(ed: Editor, color: string, theme?: string): string {
	const { e } = ed;
	return e.isTransparent(color) ? e.COLOR_PALETTE.green[e.DEFAULT_ELEMENT_BACKGROUND_COLOR_INDEX] : e.applyDarkModeFilter(color, theme === e.THEME.DARK);
}

/** handlePointerDown: arms the fill; the release commits it unless the gesture was aborted. */
export function bucketDown(ed: Editor, press: Press): Session {
	pending.set(ed, { x: press.origin.x, y: press.origin.y });
	return {
		up() {
			const point = pending.get(ed);
			pending.delete(ed);
			if (point) fill(ed, point);
		},
	};
}

/** cancel: a second finger, a context menu or a pointercancel aborts the armed fill. */
export const cancelBucket = (ed: Editor): void => void pending.delete(ed);

/** cycleBackgroundColor: B with the tool active steps through the keyboard picks (white left out). */
export function cycleBackgroundColor(ed: Editor): void {
	const { e } = ed;
	const picks = (e.BUCKET_FILL_BACKGROUND_PICKS as string[]).filter((color) => color !== e.COLOR_PALETTE.white);
	const current = bucketFillColor(ed, ed.state.currentItemBackgroundColor);
	runAction(ed, changeBucketFillBackgroundColor(ed), { currentItemBackgroundColor: picks[(picks.indexOf(current) + 1) % picks.length] });
}

/** openTemporaryEyeDropper: Alt held with the tool active; the pick becomes the fill color and the dropper stays open while Alt is. */
export function openTemporaryEyeDropper(ed: Editor): void {
	if (activeEyeDropper(ed)) return;
	const dropper: EyeDropperProperties = {
		colorPickerType: 'elementBackground',
		keepOpenOnAlt: true,
		onSelect: (color) => runAction(ed, changeBucketFillBackgroundColor(ed), { currentItemBackgroundColor: color }),
	};
	temporary.set(ed, dropper);
	setActiveEyeDropper(ed, dropper);
}

/** closeTemporaryEyeDropper: Alt released. */
export function closeTemporaryEyeDropper(ed: Editor): void {
	const dropper = temporary.get(ed);
	temporary.delete(ed);
	if (dropper && activeEyeDropper(ed) === dropper) setActiveEyeDropper(ed, null);
}

/** restyle: the existing fill takes the current settings, one undoable step (none when nothing would change). */
function restyle(ed: Editor, element: El): void {
	const { state } = ed;
	const backgroundColor = bucketFillColor(ed, state.currentItemBackgroundColor);
	if (element.backgroundColor === backgroundColor && element.fillStyle === state.currentItemFillStyle && element.opacity === state.currentItemOpacity) return;
	ed.scene.mutateElement(element, { backgroundColor, fillStyle: state.currentItemFillStyle, opacity: state.currentItemOpacity });
	ed.e.ShapeCache.delete(element);
	capture(ed);
}

function fill(ed: Editor, point: { x: number; y: number }): void {
	const { e, scene, state } = ed;
	const backgroundColor = bucketFillColor(ed, state.currentItemBackgroundColor);
	const elements = scene.getNonDeletedElements();
	const elementsMap = scene.getNonDeletedElementsMap();
	const scenePoint = e.pointFrom(point.x, point.y);
	const hit = elementAt(ed, point.x, point.y);
	const result = e.computeBucketFillPolygon({ point: scenePoint, elements, elementsMap });
	if (!result.ok) {
		// No region, but the press landed on paint (an orphaned fill, a strokeless polygon): restyled. Empty canvas says nothing.
		if (hit && e.isBucketFillCompatible(hit)) {
			restyle(ed, hit);
			return;
		}
		const message = result.reason === 'too_complex' ? 'bucketfill.tooComplex' : ['open_region', 'too_small', 'invalid_polygon'].includes(result.reason) ? 'bucketfill.noRegion' : null;
		if (message) setState(ed, { toast: { message: e.t(message), duration: 3000 } });
		ed.repaint();
		return;
	}
	// The region already filled: restyled, not stacked.
	if (hit && e.isRestylableFill({ hitElement: hit, scenePoints: result.scenePoints, elementsMap })) {
		restyle(ed, hit);
		return;
	}
	const { width, height } = e.getSizeFromPoints(result.scenePoints);
	const [originX, originY] = result.scenePoints[0];
	const points = result.scenePoints.map((p: [number, number]) => e.pointFrom(p[0] - originX, p[1] - originY));
	const owner = result.ownerId ? elementsMap.get(result.ownerId) : null;
	// An owner's frame and groups; without one, the frame at the press and the groups every boundary shares.
	const frameId = owner ? (e.isFrameLikeElement(owner) ? owner.id : owner.frameId) : (topLayerFrameAt(ed, point)?.id ?? null);
	const groupIds = owner
		? owner.groupIds
		: ((result.boundaryElementIds as string[])
				.map((id) => elementsMap.get(id)?.groupIds as string[] | undefined)
				.filter((ids): ids is string[] => !!ids)
				.reduce<string[] | null>((common, ids) => (common === null ? ids : common.filter((id) => ids.includes(id))), null) ?? []);
	const element = e.newLinearElement({
		type: 'line', x: originX, y: originY, width, height, points, polygon: true, strokeColor: 'transparent', backgroundColor, fillStyle: state.currentItemFillStyle, strokeWidth: 1,
		strokeStyle: 'solid', roughness: 0, roundness: null, opacity: state.currentItemOpacity, frameId, groupIds,
	});
	const anchor = scene.getElementsIncludingDeleted().findIndex((el: El) => el.id === result.insertion.elementId);
	scene.insertElementsAtIndex([element], anchor < 0 ? null : result.insertion.placement === 'above' ? anchor + 1 : anchor);
	// The tool stays and the fill is not selected, so regions can be filled one after another.
	capture(ed);
	ed.repaint();
}

/**
 * App.openEyeDropper: I or Shift+G picks a background, Shift+S a stroke (Alt swaps); the pick goes to the selection, or with none (or
 * another tool active) becomes the default color of what the active tool draws.
 */
export function openEyeDropper(ed: Editor, type: 'stroke' | 'background'): void {
	setActiveEyeDropper(ed, {
		swapPreviewOnAlt: true,
		colorPickerType: type === 'stroke' ? 'elementStroke' : 'elementBackground',
		keepOpenOnAlt: false,
		onSelect: (color, event) => {
			const { e, scene, state } = ed;
			const property = (type === 'background' && event.altKey) || (type === 'stroke' && !event.altKey) ? 'strokeColor' : 'backgroundColor';
			const selected = scene.getSelectedElements(state);
			if (!selected.length || state.activeTool.type !== 'selection') {
				syncActionResult(ed, { appState: { ...state, ...e.getColorTargetAppStateUpdates(e.resolveColorTarget(state, scene.getNonDeletedElements(), property), color) }, captureUpdate: e.CaptureUpdateAction.IMMEDIATELY });
				return;
			}
			const elementsMap = scene.getNonDeletedElementsMap();
			const targets = new Set(scene.getSelectedElements({ selectedElementIds: state.selectedElementIds, includeBoundTextElement: property === 'strokeColor' }).map((el: El) => el.id));
			syncActionResult(ed, { elements: scene.getElementsIncludingDeleted().map((el: El) => (targets.has(el.id) ? e.newElementWith(el, e.getColorUpdate(el, property, color, elementsMap)) : el)), captureUpdate: e.CaptureUpdateAction.IMMEDIATELY });
		},
	});
}

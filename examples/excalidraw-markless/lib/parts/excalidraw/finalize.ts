// actionFinalize's perform, applied as App.tsx's syncActionResult does (the elements replaced, the state merged): ends a line, arrow or stroke.
import { finishSketch, hasPendingSketch } from './drawshape.ts';
import { setState, type Editor, type El } from './state.ts';
import { TOOLS } from './toolbar.ts';

function apply(ed: Editor, elements: readonly El[], state: Record<string, unknown>): void {
	ed.scene.replaceAllElements(elements);
	ed.store.scheduleAction(ed.e.CaptureUpdateAction.IMMEDIATELY);
	setState(ed, state);
	ed.placing = false;
	ed.toolChanged();
	ed.repaint();
}

/** A new line or arrow released after a drag (actionFinalize called with the pointer-up event). */
/** `after`: state the same update sets after the finalize's (React batches it with the action's result). */
export function finalizeWithEvent(ed: Editor, event: PointerEvent, sceneCoords: { x: number; y: number }, hitBoundText = false, after: Record<string, unknown> = {}): void {
	const { e, state, scene } = ed;
	const editor = state.selectedLinearElement;
	const elementsMap = scene.getNonDeletedElementsMap();
	const element = editor && e.LinearElementEditor.getElement(editor.elementId, elementsMap);
	if (!editor || !element) return finalize(ed, after);
	const next = e.LinearElementEditor.handlePointerUp(event, editor, state, scene);
	if (e.isBindingElement(element) && !editor.segmentMidPointHoveredCoords && !hitBoundText) {
		const newArrow = !!state.newElement;
		const indices = newArrow || !editor.selectedPointsIndices ? [element.points.length - 1] : editor.selectedPointsIndices;
		const angleLocked = e.shouldRotateWithDiscreteAngle(event);
		const grid = event[e.KEYS.CTRL_OR_CMD as 'metaKey'] ? null : ed.host.getEffectiveGridSize();
		const dragged = new Map(indices.map((index: number) => [index, { point: angleLocked ? element.points[index] : e.LinearElementEditor.createPointAt(element, elementsMap, sceneCoords.x - next.pointerOffset.x, sceneCoords.y - next.pointerOffset.y, grid) }]));
		e.bindOrUnbindBindingElement(element, dragged, sceneCoords.x, sceneCoords.y, scene, state, { newArrow, altKey: event.altKey, angleLocked, gridSize: ed.host.getEffectiveGridSize() });
	} else if (e.isLineElement(element) && editor.isEditing && !state.newElement && !e.isValidPolygon(element.points)) scene.mutateElement(element, { polygon: false });
	if (next === editor) return finalize(ed, after);
	const elements = scene.getElementsIncludingDeleted();
	const tiny = element.points.length < 2 || e.isInvisiblySmallElement(element);
	apply(ed, tiny ? elements.map((el: El) => (el.id === element.id ? e.newElementWith(el, { isDeleted: true }) : el)) : elements, {
		cursorButton: 'up',
		selectedLinearElement: state.activeTool.locked ? null : { ...next, selectedPointsIndices: null, isEditing: false, initialState: { ...next.initialState, lastClickedPoint: -1 }, pointerOffset: { x: 0, y: 0 } },
		selectionElement: null,
		suggestedBinding: null,
		newElement: null,
		multiElement: null,
		...after,
	});
}

/** actionFinalize without an event: Escape or Enter while placing points, a closed loop, a click in the commit zone, the end of a stroke. */
export function finalize(ed: Editor, after: Record<string, unknown> = {}): void {
	const { e, state, scene } = ed;
	let elements = scene.getElementsIncludingDeleted();
	// A pending sketch is resolved even when the active tool is no longer autoshape; what it inserts is in the elements applied below.
	const isDrawShapeTool = state.activeTool.type === 'autoshape';
	const hadPendingSketch = hasPendingSketch(ed);
	if (hadPendingSketch || isDrawShapeTool) {
		finishSketch(ed);
		if (hadPendingSketch) elements = scene.getElementsIncludingDeleted();
	}
	const elementsMap = scene.getNonDeletedElementsMap();
	let element: El | null = null;
	if (state.multiElement) element = state.multiElement;
	// The sketch's preview in newElement is not a scene element.
	else if (!isDrawShapeTool && !hadPendingSketch && (state.newElement?.type === 'freedraw' || e.isBindingElement(state.newElement))) element = state.newElement;
	else if (Object.keys(state.selectedElementIds).length === 1) element = elementsMap.get(Object.keys(state.selectedElementIds)[0]) ?? null;
	if (element) {
		if (state.selectedLinearElement && state.multiElement && element.type !== 'freedraw') {
			const { lastCommittedPoint } = state.selectedLinearElement;
			if (!lastCommittedPoint || element.points[element.points.length - 1] !== lastCommittedPoint) scene.mutateElement(element, { points: element.points.slice(0, -1) });
		}
		if (e.isInvisiblySmallElement(element)) elements = elements.map((el: El) => (el.id === element.id ? e.newElementWith(el, { isDeleted: true }) : el));
		if (e.isLinearElement(element) || e.isFreeDrawElement(element)) {
			if (e.isPathALoop(element.points, state.zoom.value) && (e.isLineElement(element) || e.isFreeDrawElement(element))) {
				const first = element.points[0];
				const points = element.points.map((p: El, i: number) => (i === element.points.length - 1 ? e.pointFrom(first[0], first[1]) : p));
				scene.mutateElement(element, e.isLineElement(element) ? { points, polygon: true } : { points });
			}
			if (e.isLineElement(element) && !e.isValidPolygon(element.points)) scene.mutateElement(element, { polygon: false });
		}
	}
	const type = state.activeTool.type;
	const reverted = TOOLS[type]?.toggle
		? e.updateActiveTool(state, { ...(state.activeTool.lastActiveTool || { type: 'selection' }), lastActiveTool: null })
		: e.updateActiveTool(state, { type: 'selection' });
	// The autoshape tool finalizes without a newElement and stays active whatever was selected.
	const keep = type === 'autoshape' || ((state.activeTool.locked === true || type === 'freedraw') && !!element);
	let selectedLinearElement = element && e.isLinearElement(element) ? new e.LinearElementEditor(element, e.arrayToMap(elements)) : state.selectedLinearElement;
	if (selectedLinearElement) selectedLinearElement = { ...selectedLinearElement, isEditing: state.newElement ? false : selectedLinearElement.isEditing, initialState: { ...selectedLinearElement.initialState, lastClickedPoint: -1, origin: null } };
	apply(ed, elements, {
		cursorButton: 'up',
		activeTool: keep ? state.activeTool : reverted,
		activeEmbeddable: null,
		newElement: null,
		selectionElement: null,
		multiElement: null,
		editingTextElement: null,
		suggestedBinding: null,
		frameToHighlight: null,
		selectedElementIds: element && state.activeTool.locked !== true && type !== 'freedraw' ? { ...state.selectedElementIds, [element.id]: true } : state.selectedElementIds,
		selectedLinearElement,
		...after,
	});
}

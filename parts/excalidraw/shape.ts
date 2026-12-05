// Rectangle, diamond, ellipse and sticky note, and the selection box: App.tsx's createGenericElementOnPointerDown, maybeDragNewGenericElement and their pointer-up.
import { topLayerFrameAt } from './frames.ts';
import { applyForTool } from './cursor.ts';
import { gridSize, insertNewElement, isToolLocked, setState, strokeWidth, type Editor, type El, type Press } from './state.ts';
import { startTextEditing } from './text.ts';
import { setActiveTool, showTool } from './toolbar.ts';

/** createGenericElementOnPointerDown (no frames). */
export function createGeneric(ed: Editor, type: string, press: Press): El {
	const { e, state } = ed;
	const [x, y] = e.getGridPoint(press.origin.x, press.origin.y, gridSize(ed, ed.lastPointerDown));
	const sticky = type === 'stickynote';
	const element = (sticky ? e.newStickyNoteElement : e.newElement)({
		type,
		x,
		y,
		strokeColor: sticky ? state.currentItemStickynoteStrokeColor : state.currentItemStrokeColor,
		backgroundColor: sticky ? state.currentItemStickynoteBackgroundColor : state.currentItemBackgroundColor,
		fillStyle: state.currentItemFillStyle,
		strokeWidth: strokeWidth(ed, type),
		strokeStyle: state.currentItemStrokeStyle,
		roughness: state.currentItemRoughness,
		opacity: state.currentItemOpacity,
		roundness: state.currentItemRoundness === 'round' ? { type: e.isUsingAdaptiveRadius(type) ? e.ROUNDNESS.ADAPTIVE_RADIUS : e.ROUNDNESS.PROPORTIONAL_RADIUS } : null,
		locked: false,
		frameId: topLayerFrameAt(ed, { x, y })?.id ?? null,
	});
	if (element.type === 'selection') setState(ed, { selectionElement: element });
	else {
		insertNewElement(ed, element);
		setState(ed, { multiElement: null, newElement: element });
		showTool(ed);
	}
	return element;
}

/** createFrameElementOnPointerDown: a frame at the grid point, in the frame style. */
export function createFrame(ed: Editor, press: Press): El {
	const { e, state } = ed;
	const [x, y] = e.getGridPoint(press.origin.x, press.origin.y, gridSize(ed, ed.lastPointerDown));
	const frame = e.newFrameElement({ x, y, opacity: state.currentItemOpacity, locked: false, ...e.FRAME_STYLE });
	insertNewElement(ed, frame);
	setState(ed, { multiElement: null, newElement: frame });
	showTool(ed);
	return frame;
}

/** maybeDragNewGenericElement: sizes the selection box once a box selection began, else the element being drawn. */
export function dragGeneric(ed: Editor, press: Press, event: MouseEvent, informMutation = true): void {
	const { e, state } = ed;
	const pointer = press.lastCoords;
	const common = { zoom: state.zoom.value, scene: ed.scene, renderEnvironment: undefined };
	if (state.selectionElement && press.boxSelection.hasOccurred && state.activeTool.type !== 'eraser') {
		e.dragNewElement({ ...common, newElement: state.selectionElement, elementType: state.activeTool.type, originX: press.origin.x, originY: press.origin.y, x: pointer.x, y: pointer.y, width: Math.abs(press.origin.x - pointer.x), height: Math.abs(press.origin.y - pointer.y), shouldMaintainAspectRatio: e.shouldMaintainAspectRatio(event), shouldResizeFromCenter: false, informMutation: false });
		return;
	}
	const element = state.newElement;
	if (!element) return;
	const [x, y] = e.getGridPoint(pointer.x, pointer.y, gridSize(ed, event));
	// Sticky notes are proportional by default; Shift frees them.
	const proportional = e.isStickyNoteElement(element) ? !e.shouldMaintainAspectRatio(event) : e.shouldMaintainAspectRatio(event);
	e.dragNewElement({ ...common, newElement: element, elementType: state.activeTool.type, originX: press.originInGrid.x, originY: press.originInGrid.y, x, y, width: Math.abs(press.originInGrid.x - x), height: Math.abs(press.originInGrid.y - y), shouldMaintainAspectRatio: proportional, shouldResizeFromCenter: e.shouldResizeFromCenter(event), widthAspectRatio: null, originOffset: null, informMutation });
	setState(ed, { newElement: element });
	// The elements a frame being drawn will take in are highlighted.
	if (state.activeTool.type === 'frame') setState(ed, { elementsToHighlight: e.getElementsInResizingFrame(ed.scene.getNonDeletedElements(), element, ed.state, ed.scene.getNonDeletedElementsMap()) });
}

/** The generic element's part of onPointerUpFromPointerDownHandler: a too small one is dropped (the tool stays), the rest normalized, selected and, unless locked, the tool goes back to selection. */
export function finishGeneric(ed: Editor, element: El, event: PointerEvent, press: Press): void {
	const { e } = ed;
	if (e.isStickyNoteElement(element)) {
		finishStickyNote(ed, element, event, press);
		return;
	}
	if (e.isInvisiblySmallElement(element)) {
		ed.scene.replaceAllElements(ed.scene.getElementsIncludingDeleted().filter((el: El) => el.id !== element.id));
		setState(ed, { newElement: null });
		showTool(ed);
		return;
	}
	// A new frame takes in the elements it was drawn around.
	if (e.isFrameLikeElement(element)) {
		const inside = e.getElementsInNewFrame(ed.scene.getElementsIncludingDeleted(), element, ed.scene.getNonDeletedElementsMap());
		ed.scene.replaceAllElements(e.addElementsToFrame(ed.scene.getElementsMapIncludingDeleted(), inside, element));
	}
	ed.scene.mutateElement(element, e.getNormalizedDimensions(element), { informMutation: false, isDragging: false });
	ed.scene.triggerUpdate();
	setState(ed, { elementsToHighlight: null });
	if (!isToolLocked(ed)) setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ ...ed.state.selectedElementIds, [element.id]: true }, ed.state) });
	if (event.type === 'pointerup' && !isToolLocked(ed)) {
		setState(ed, { newElement: null, suggestedBinding: null });
		setActiveTool(ed, 'selection');
	} else setState(ed, { newElement: null });
}

/** The sticky note's part of onPointerUpFromPointerDownHandler: a click places the default square centred on the pointer, a drag keeps its size (at least one line of the current font, square unless Shift), then its label is edited. */
function finishStickyNote(ed: Editor, element: El, event: PointerEvent, press: Press): void {
	const { e, state } = ed;
	const zoom = state.zoom.value;
	let geometry: { x: number; y: number; width: number; height: number };
	if (element.width * zoom < e.DRAGGING_THRESHOLD && element.height * zoom < e.DRAGGING_THRESHOLD) {
		const size = e.DEFAULT_STICKY_NOTE_SIZE;
		const [x, y] = e.getGridPoint(press.origin.x - size / 2, press.origin.y - size / 2, event[e.KEYS.CTRL_OR_CMD as 'metaKey'] ? null : ed.host.getEffectiveGridSize());
		geometry = { x, y, width: size, height: size };
	} else {
		const minSize = e.getStickyNoteMinSize({ fontSize: state.currentItemFontSize, fontFamily: state.currentItemFontFamily });
		let width = Math.max(element.width, minSize.width);
		let height = Math.max(element.height, minSize.height);
		if (!e.shouldMaintainAspectRatio(event)) width = height = Math.max(width, height);
		const { originInGrid } = press;
		geometry = { x: element.x < originInGrid.x ? originInGrid.x - width : element.x, y: element.y < originInGrid.y ? originInGrid.y - height : element.y, width, height };
	}
	ed.scene.mutateElement(element, { ...geometry, baseHeight: geometry.height }, { informMutation: false, isDragging: false });
	ed.store.scheduleCapture();
	ed.scene.triggerUpdate();
	if (state.activeTool.locked) {
		setState(ed, { newElement: null, selectedElementIds: e.makeNextSelectedElementIds({}, ed.state) });
		applyForTool(ed);
		return;
	}
	// AppCursor.reset outside view mode.
	applyForTool(ed);
	setState(ed, { newElement: null, activeTool: e.updateActiveTool(ed.state, { type: ed.state.preferredSelectionTool.type }) });
	ed.toolChanged();
	startTextEditing(ed, { sceneX: element.x + element.width / 2, sceneY: element.y + element.height / 2, container: element });
}

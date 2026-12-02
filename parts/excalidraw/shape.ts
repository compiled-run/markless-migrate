// Rectangle, diamond and ellipse, and the selection box: App.tsx's createGenericElementOnPointerDown, maybeDragNewGenericElement and their pointer-up.
import { gridSize, insertNewElement, isToolLocked, setState, strokeWidth, type Editor, type El, type Press } from './state.ts';
import { setActiveTool, showTool } from './toolbar.ts';

/** createGenericElementOnPointerDown (no frames, no sticky notes). */
export function createGeneric(ed: Editor, type: string, press: Press): El {
	const { e, state } = ed;
	const [x, y] = e.getGridPoint(press.origin.x, press.origin.y, gridSize(ed, ed.lastPointerDown));
	const element = e.newElement({
		type,
		x,
		y,
		strokeColor: state.currentItemStrokeColor,
		backgroundColor: state.currentItemBackgroundColor,
		fillStyle: state.currentItemFillStyle,
		strokeWidth: strokeWidth(ed, type),
		strokeStyle: state.currentItemStrokeStyle,
		roughness: state.currentItemRoughness,
		opacity: state.currentItemOpacity,
		roundness: state.currentItemRoundness === 'round' ? { type: e.isUsingAdaptiveRadius(type) ? e.ROUNDNESS.ADAPTIVE_RADIUS : e.ROUNDNESS.PROPORTIONAL_RADIUS } : null,
		locked: false,
		frameId: null,
	});
	if (element.type === 'selection') setState(ed, { selectionElement: element });
	else {
		insertNewElement(ed, element);
		setState(ed, { multiElement: null, newElement: element });
		showTool(ed);
	}
	return element;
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
	e.dragNewElement({ ...common, newElement: element, elementType: state.activeTool.type, originX: press.originInGrid.x, originY: press.originInGrid.y, x, y, width: Math.abs(press.originInGrid.x - x), height: Math.abs(press.originInGrid.y - y), shouldMaintainAspectRatio: e.shouldMaintainAspectRatio(event), shouldResizeFromCenter: e.shouldResizeFromCenter(event), widthAspectRatio: null, originOffset: null, informMutation });
	setState(ed, { newElement: element });
}

/** The generic element's part of onPointerUpFromPointerDownHandler: a too small one is dropped (the tool stays), the rest normalized, selected and, unless locked, the tool goes back to selection. */
export function finishGeneric(ed: Editor, element: El, event: PointerEvent): void {
	const { e } = ed;
	if (e.isInvisiblySmallElement(element)) {
		ed.scene.replaceAllElements(ed.scene.getElementsIncludingDeleted().filter((el: El) => el.id !== element.id));
		setState(ed, { newElement: null });
		showTool(ed);
		return;
	}
	ed.scene.mutateElement(element, e.getNormalizedDimensions(element), { informMutation: false, isDragging: false });
	ed.scene.triggerUpdate();
	if (!isToolLocked(ed)) setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ ...ed.state.selectedElementIds, [element.id]: true }, ed.state) });
	if (event.type === 'pointerup' && !isToolLocked(ed)) {
		setState(ed, { newElement: null, suggestedBinding: null });
		setActiveTool(ed, 'selection');
	} else setState(ed, { newElement: null });
}

// The selection tool: AppSelectionTool's pointer down (handles, hit, selection), drag to move, handles to resize, box selection, and its pointer up.
import { setCursor } from './cursor.ts';
import { createGeneric, dragGeneric } from './shape.ts';
import { coords, elementAt, elementsAt, gridSize, hitThreshold, select, setState, type Editor, type El, type Press, type Session } from './state.ts';

/** AppSelection's isHittingCommonBoundingBoxOfSelectedElements. */
export function hitsCommonBounds(ed: Editor, point: { x: number; y: number }, selected: readonly El[]): boolean {
	if (selected.length < 2) return false;
	const { e, state } = ed;
	const threshold = Math.max(e.DEFAULT_COLLISION_THRESHOLD / state.zoom.value, 1);
	const padding = (e.DEFAULT_TRANSFORM_HANDLE_SPACING * 2) / state.zoom.value;
	const [x1, y1, x2, y2] = e.getCommonBounds(selected);
	return point.x > x1 - padding - threshold && point.x < x2 + padding + threshold && point.y > y1 - padding - threshold && point.y < y2 + padding + threshold;
}

/** AppSelectionTool's getTransformHandleAt. */
export function transformHandleAt(ed: Editor, selected: readonly El[], x: number, y: number, pointerType: string): { element?: El; transformHandleType: string } | null {
	const { e, state, scene } = ed;
	if (selected.length === 1) {
		const [element] = selected;
		if (state.selectedLinearElement?.isEditing || (state.selectedLinearElement && state.selectedLinearElement.hoverPointIndex !== -1) || e.isElbowArrow(element) || element.id === state.editingTextElement?.id || (e.isLinearElement(element) && element.points.length === 2)) return null;
		const hit = e.getElementWithTransformHandleType(scene.getNonDeletedElements(), state, x, y, state.zoom, pointerType, scene.getNonDeletedElementsMap(), ed.host.editorInterface);
		return hit?.transformHandleType ? { element: hit.element, transformHandleType: hit.transformHandleType } : null;
	}
	if (selected.length > 1) {
		const type = e.getTransformHandleTypeFromCoords(e.getCommonBounds(selected), x, y, state.zoom, pointerType, ed.host.editorInterface);
		return type ? { transformHandleType: type } : null;
	}
	return null;
}

function clearSelection(ed: Editor): void {
	setState(ed, { selectedElementIds: ed.e.makeNextSelectedElementIds({}, ed.state), activeEmbeddable: null, selectedGroupIds: {}, editingGroupId: null, previousSelectedElementIds: ed.state.selectedElementIds, selectedLinearElement: null });
}

export function selectionDown(ed: Editor, event: PointerEvent, press: Press): Session {
	const { e, scene } = ed;
	const selected = scene.getSelectedElements(ed.state);
	const handle = transformHandleAt(ed, selected, press.origin.x, press.origin.y, event.pointerType);
	if (handle) {
		if (handle.element) setState(ed, { resizingElement: handle.element });
		press.resize.handleType = handle.transformHandleType;
		press.resize.isResizing = true;
		const [ox, oy] = e.getResizeOffsetXY(handle.transformHandleType, selected, scene.getNonDeletedElementsMap(), press.origin.x, press.origin.y);
		press.resize.offset = { x: ox, y: oy };
	} else {
		// The press's updates are one React batch: App's this.state still holds the selection from before it.
		const before = ed.state.selectedElementIds;
		const all = elementsAt(ed, press.origin.x, press.origin.y);
		const hit = elementAt(ed, press.origin.x, press.origin.y, all);
		press.hit.element = hit;
		press.hit.allHitElements = all;
		const someHitSelected = all.some((el) => ed.state.selectedElementIds[el.id]);
		if ((hit === null || !someHitSelected) && !event.shiftKey && !press.hit.hasHitCommonBoundingBoxOfSelectedElements) clearSelection(ed);
		if (hit && !ed.state.selectedElementIds[hit.id] && !someHitSelected && !press.hit.hasHitCommonBoundingBoxOfSelectedElements) {
			if (event.shiftKey) setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ ...ed.state.selectedElementIds, [hit.id]: true }, ed.state) });
			else select(ed, [hit]);
			press.hit.wasAddedToSelection = true;
		}
		setState(ed, { previousSelectedElementIds: before });
	}
	createGeneric(ed, 'selection', press);
	return {
		move(event, pointer) {
			if (press.drag.offset === null) {
				const [dx, dy] = e.getDragOffsetXY(scene.getSelectedElements(ed.state), press.origin.x, press.origin.y);
				press.drag.offset = { x: dx, y: dy };
			}
			if (press.resize.isResizing) {
				press.lastCoords.x = pointer.x;
				press.lastCoords.y = pointer.y;
				if (resize(ed, press, event)) return;
			}
			if (dragSelection(ed, press, event, pointer)) return;
			if (ed.state.selectionElement) {
				press.lastCoords.x = pointer.x;
				press.lastCoords.y = pointer.y;
				dragGeneric(ed, press, event);
			}
			boxSelect(ed, press, event);
		},
		up(event) {
			selectionUp(ed, press, event);
		},
	};
}

/** maybeHandleResize, without snapping, frames or crop. */
function resize(ed: Editor, press: Press, event: PointerEvent): boolean {
	const { e, scene } = ed;
	const selected = scene.getSelectedElements(ed.state);
	const type = press.resize.handleType;
	if (selected.length === 1 && e.isElbowArrow(selected[0])) return false;
	ed.host.activeResizeHandle = type && type !== 'rotation' ? type : null;
	setState(ed, { isResizing: type && type !== 'rotation', isRotating: type === 'rotation', activeEmbeddable: null });
	const [x, y] = e.getGridPoint(press.lastCoords.x - press.resize.offset.x, press.lastCoords.y - press.resize.offset.y, gridSize(ed, event));
	// A sticky note's corner is proportional by default (Shift frees it); its edges are free (no images here).
	const proportional = selected.length === 1 && e.isStickyNoteElement(selected[0]) && typeof type === 'string' && type.length === 2;
	return e.transformElements(press.originalElements, type, selected, scene, e.shouldRotateWithDiscreteAngle(event), e.shouldResizeFromCenter(event), proportional ? !e.shouldMaintainAspectRatio(event) : e.shouldMaintainAspectRatio(event), x, y, press.resize.center.x, press.resize.center.y, undefined);
}

/** handleSelectionDragOnPointerMove, without snapping, frames, crop or alt-duplicate. */
function dragSelection(ed: Editor, press: Press, event: PointerEvent, pointer: { x: number; y: number }): boolean {
	const { e, scene } = ed;
	const hitSelected = press.hit.allHitElements.some((el) => ed.state.selectedElementIds[el.id]);
	if (!(hitSelected || press.hit.hasHitCommonBoundingBoxOfSelectedElements) || press.drag.blockDragging) return false;
	const selected = scene.getSelectedElements(ed.state);
	if (selected.length > 0 && selected.every((el: El) => el.locked)) return true;
	press.drag.hasOccurred = true;
	if (selected.length > 0 && !press.withCmdOrCtrl && !ed.state.editingTextElement) {
		const offset = { x: pointer.x - press.drag.origin.x, y: pointer.y - press.drag.origin.y };
		if (event.shiftKey) {
			const ax = Math.abs(offset.x);
			const ay = Math.abs(offset.y);
			if (ax < ay) offset.x = 0;
			if (ax > ay) offset.y = 0;
		}
		e.dragSelectedElements(press, selected, offset, scene, { x: 0, y: 0 }, null, undefined);
		setState(ed, { selectedElementsAreBeingDragged: true, selectionElement: null });
		return true;
	}
	return false;
}

/** handleBoxSelectionOnPointerMove (no line editor). */
function boxSelect(ed: Editor, press: Press, event: PointerEvent): void {
	const { e, scene } = ed;
	if (ed.state.activeTool.type !== 'selection') return;
	press.boxSelection.hasOccurred = true;
	const elements = scene.getNonDeletedElements();
	const reuse = event.shiftKey || !e.isSomeElementSelected(elements, ed.state);
	const within = ed.state.selectionElement ? e.getElementsWithinSelection(elements, ed.state.selectionElement, scene.getNonDeletedElementsMap(), false, ed.state.boxSelectionMode) : [];
	const ids: Record<string, true> = { ...(reuse ? ed.state.selectedElementIds : {}), ...Object.fromEntries(within.map((el: El) => [el.id, true])) };
	if (press.hit.element) {
		if (!within.length) ids[press.hit.element.id] = true;
		else delete ids[press.hit.element.id];
	}
	const prev = reuse ? ed.state : { ...ed.state, selectedGroupIds: {}, editingGroupId: null };
	setState(ed, {
		...e.selectGroupsForSelectedElements({ editingGroupId: prev.editingGroupId, selectedElementIds: ids }, elements, prev, ed.host),
		selectedLinearElement: within.length === 1 && e.isLinearElement(within[0]) ? new e.LinearElementEditor(within[0], scene.getNonDeletedElementsMap()) : null,
	});
}

/** The selection's part of onPointerUpFromPointerDownHandler, with handleSelectionDragOnPointerUp and handleSelectionOnPointerUp. */
function selectionUp(ed: Editor, press: Press, event: PointerEvent): void {
	const { e, scene } = ed;
	const resizing = ed.state.resizingElement;
	ed.host.activeResizeHandle = null;
	setState(ed, { isResizing: false, isRotating: false, resizingElement: null, selectionElement: null, frameToHighlight: null, elementsToHighlight: null, cursorButton: 'up', selectedElementsAreBeingDragged: false, bindMode: 'orbit' });
	if (press.drag.hasOccurred) scene.replaceAllElements(scene.getElementsMapIncludingDeleted());
	if (resizing && e.isInvisiblySmallElement(resizing)) scene.replaceAllElements(scene.getElementsIncludingDeleted().filter((el: El) => el.id !== resizing.id));
	if (press.resize.isResizing) scene.replaceAllElements(scene.getElementsIncludingDeleted());
	const hit = press.hit.element;
	if (ed.state.selectedLinearElement?.elementId !== hit?.id && e.isLinearElement(hit) && scene.getSelectedElements(ed.state).length === 1) setState(ed, { selectedLinearElement: new e.LinearElementEditor(hit, scene.getNonDeletedElementsMap()) });
	if (hit && !press.drag.hasOccurred && !press.hit.wasAddedToSelection) {
		if (event.shiftKey) {
			if (ed.state.selectedElementIds[hit.id]) {
				const ids = { ...ed.state.selectedElementIds };
				delete ids[hit.id];
				setState(ed, { selectedElementIds: e.makeNextSelectedElementIds(ids, ed.state) });
			} else setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ ...ed.state.selectedElementIds, [hit.id]: true }, ed.state) });
		} else select(ed, [hit]);
	}
	const map = scene.getNonDeletedElementsMap();
	const boundsOnly = hit && e.hitElementBoundingBoxOnly({ point: e.pointFrom(press.origin.x, press.origin.y), element: hit, elementsMap: map, threshold: hitThreshold(ed, hit), frameNameBound: null }, map);
	if (!(hit && e.isElbowArrow(hit)) && !press.drag.hasOccurred && !ed.state.isResizing && (boundsOnly || (!hit && press.hit.hasHitCommonBoundingBoxOfSelectedElements))) clearSelection(ed);
}

/** The cursor over the selection tool's canvas (handleCanvasPointerMove): a handle's resize cursor, or move over an element. */
export function hoverCursor(ed: Editor, event: PointerEvent): void {
	const { e, scene } = ed;
	if (ed.state.activeTool.type !== 'selection') return;
	const pointer = coords(ed, event);
	const selected = scene.getSelectedElements(ed.state);
	const handle = transformHandleAt(ed, selected, pointer.x, pointer.y, event.pointerType);
	if (handle) setCursor(ed, e.getCursorForResizingElement(handle));
	else if (elementsAt(ed, pointer.x, pointer.y).length || hitsCommonBounds(ed, pointer, selected)) setCursor(ed, e.CURSOR_TYPE.MOVE);
	else setCursor(ed, '');
}

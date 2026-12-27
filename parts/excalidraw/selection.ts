// The selection tool: AppSelectionTool's pointer down (handles, the selected line's points, hit, selection), drag to move, handles to resize, a
// line's points and segments dragged, box selection, and its pointer up.
import { crop, finishImageCropping } from './crop.ts';
import { topLayerFrameAt } from './frames.ts';
import { setCursor } from './cursor.ts';
import { finalize, finalizeWithEvent } from './finalize.ts';
import { createGeneric, dragGeneric } from './shape.ts';
import { startTextEditing } from './text.ts';
import { coords, elementAt, elementsAt, frameNameBound, gridSize, hitElement, hitThreshold, select, setState, type Editor, type El, type Press, type Session } from './state.ts';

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
		// In the crop editor the handles crop the image rather than resize it.
		if (handle.element && !ed.state.croppingElementId) setState(ed, { resizingElement: handle.element });
		press.resize.handleType = handle.transformHandleType;
		press.resize.isResizing = true;
		const [ox, oy] = e.getResizeOffsetXY(handle.transformHandleType, selected, scene.getNonDeletedElementsMap(), press.origin.x, press.origin.y);
		press.resize.offset = { x: ox, y: oy };
	} else {
		const linear = linearDown(ed, event, press);
		if (linear === 'added') return { handled: true };
		if (linear !== 'focus') {
			// The press's updates are one React batch: App's this.state still holds the selection from before it.
			const before = ed.state.selectedElementIds;
			const editing = ed.state.selectedLinearElement?.isEditing ? ed.state.selectedLinearElement : null;
			const all = elementsAt(ed, press.origin.x, press.origin.y);
			// A hit LinearElementEditor.handlePointerDown reported (a point handle, the midpoint knob, the label) stands.
			const hit = press.hit.element ?? elementAt(ed, press.origin.x, press.origin.y, all);
			press.hit.element = hit;
			press.hit.allHitElements = all;
			// A press on anything but the image being cropped ends the crop editor.
			if (ed.state.croppingElementId && hit?.id !== ed.state.croppingElementId) finishImageCropping(ed);
			const someHitSelected = all.some((el) => ed.state.selectedElementIds[el.id]) || (hit !== null && ed.state.selectedElementIds[hit.id] === true);
			const cleared = (hit === null || !someHitSelected) && !event.shiftKey && !press.hit.hasHitCommonBoundingBoxOfSelectedElements && (!editing || (hit !== null && hit.id !== editing.elementId));
			if (cleared) clearSelection(ed);
			if (editing) {
				// The updater reads the state clearSelection left: with it cleared, no line stays selected.
				if (!cleared) setState(ed, { selectedLinearElement: { ...editing, isEditing: hit !== null && hit.id === editing.elementId }, selectedElementIds: e.makeNextSelectedElementIds({ [editing.elementId]: true }, ed.state) });
			} else if (hit && event[e.KEYS.CTRL_OR_CMD as 'metaKey'] && !event.altKey) {
				// Deep selection: Cmd/Ctrl drills down to the hit element, whatever its groups (AppSelection.select with deep).
				if (!ed.state.selectedElementIds[hit.id]) press.hit.wasAddedToSelection = true;
				setState(ed, e.getSelectionStateForElements([hit], scene.getNonDeletedElements(), ed.state, true));
			} else if (hit && !ed.state.selectedElementIds[hit.id] && !someHitSelected && !press.hit.hasHitCommonBoundingBoxOfSelectedElements) {
				if (event.shiftKey) setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ ...ed.state.selectedElementIds, [hit.id]: true }, ed.state) });
				else select(ed, [hit]);
				press.hit.wasAddedToSelection = true;
			}
			setState(ed, { previousSelectedElementIds: before });
		}
	}
	createGeneric(ed, 'selection', press);
	return {
		move(event, pointer) {
			if (elbowSegmentMove(ed, event, pointer)) return;
			if (press.drag.offset === null) {
				const [dx, dy] = e.getDragOffsetXY(scene.getSelectedElements(ed.state), press.origin.x, press.origin.y);
				press.drag.offset = { x: dx, y: dy };
			}
			if (press.resize.isResizing) {
				press.lastCoords.x = pointer.x;
				press.lastCoords.y = pointer.y;
				if (resize(ed, press, event)) return;
			}
			if (linearMove(ed, press, event, pointer)) return;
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

/** handleSelectionOnPointerDown's selected line or arrow: LinearElementEditor.handlePointerDown, then the arrow's focus points. */
function linearDown(ed: Editor, event: PointerEvent, press: Press): 'added' | 'focus' | null {
	const { e, scene } = ed;
	const editor = ed.state.selectedLinearElement;
	if (!editor) return null;
	const ret = e.LinearElementEditor.handlePointerDown(event, ed.host, ed.store, press.origin, editor, scene);
	if (ret.hitElement) press.hit.element = ret.hitElement;
	press.hit.arrowLabel = ret.hitBoundText;
	if (ret.linearElementEditor) setState(ed, { selectedLinearElement: ret.linearElementEditor });
	if (ret.didAddPoint) return 'added';
	const map = scene.getNonDeletedElementsMap();
	const arrow = e.LinearElementEditor.getElement(editor.elementId, map);
	if (!arrow || !e.isBindingElement(arrow)) return null;
	const { hitFocusPoint, pointerOffset, arrowOtherEndpointInitialBinding } = e.handleFocusPointPointerDown(arrow, press, map, ed.state);
	if (!hitFocusPoint) return null;
	setState(ed, { selectedLinearElement: { ...editor, hoveredFocusPointBinding: hitFocusPoint, draggedFocusPointBinding: hitFocusPoint, pointerOffset, initialState: { ...editor.initialState, arrowOtherEndpointInitialBinding } } });
	return 'focus';
}

/** onPointerMoveFromPointerDownHandler's first case: an elbow arrow's segment, pressed at its midpoint, moves (moveFixedSegment). */
function elbowSegmentMove(ed: Editor, event: PointerEvent, pointer: { x: number; y: number }): boolean {
	const { e, scene } = ed;
	const editor = ed.state.selectedLinearElement;
	if (!editor?.elbowed || !editor.initialState.segmentMidpoint.index) return false;
	const [gridX, gridY] = e.getGridPoint(pointer.x, pointer.y, gridSize(ed, event));
	const map = scene.getNonDeletedElementsMap();
	let index = editor.initialState.segmentMidpoint.index;
	if (index < 0) {
		const next = e.LinearElementEditor.getSegmentMidpointHitCoords({ ...editor, segmentMidPointHoveredCoords: null }, { x: gridX, y: gridY }, ed.state, map);
		index = next ? e.LinearElementEditor.getSegmentMidPointIndex(editor, ed.state, next, map) : -1;
	}
	const ret = e.LinearElementEditor.moveFixedSegment(editor, index, gridX, gridY, scene);
	setState(ed, { selectedLinearElement: { ...editor, isDragging: true, segmentMidPointHoveredCoords: ret.segmentMidPointHoveredCoords, initialState: ret.initialState } });
	return true;
}

/** The pointer move's selected line: a focus point, the label, a segment midpoint (a point added) or the pressed points dragged. */
function linearMove(ed: Editor, press: Press, event: PointerEvent, pointer: { x: number; y: number }): boolean {
	const { e, scene } = ed;
	const editor = ed.state.selectedLinearElement;
	if (!editor) return false;
	const map = scene.getNonDeletedElementsMap();
	if (editor.draggedFocusPointBinding) {
		e.handleFocusPointDrag(editor, map, pointer, scene, ed.state, ed.host.getEffectiveGridSize(), event.altKey);
		setState(ed, { selectedLinearElement: { ...editor, isDragging: false, selectedPointsIndices: [], initialState: { ...editor.initialState, lastClickedPoint: -1 } } });
		return true;
	}
	if (ed.host.arrowText.maybeDragLabel(editor, press, pointer)) return true;
	if (e.LinearElementEditor.shouldAddMidpoint(editor, pointer, ed.state, map)) {
		const ret = e.LinearElementEditor.addMidpoint(editor, pointer, ed.host, !event[e.KEYS.CTRL_OR_CMD as 'metaKey'], scene);
		if (ret) setState(ed, { selectedLinearElement: { ...ed.state.selectedLinearElement, initialState: ret.pointerDownState, selectedPointsIndices: ret.selectedPointsIndices, segmentMidPointHoveredCoords: null, isDragging: true } });
		return true;
	}
	if (editor.initialState.segmentMidpoint.value !== null && !editor.initialState.segmentMidpoint.added) return true;
	if (editor.initialState.lastClickedPoint < 0) return false;
	if (e.LinearElementEditor.getElement(editor.elementId, map)?.isDeleted) return true;
	const next = e.LinearElementEditor.handlePointDragging(event, ed.host, pointer.x, pointer.y, editor);
	if (!next) return false;
	press.lastCoords.x = pointer.x;
	press.lastCoords.y = pointer.y;
	press.drag.hasOccurred = true;
	setState(ed, next);
	return true;
}

/** onPointerUpFromPointerDownHandler's selected line: the line editor's release, a focus point let go, a drag of points finalized. */
function linearUp(ed: Editor, press: Press, event: PointerEvent): void {
	const { e, scene } = ed;
	const editor = ed.state.selectedLinearElement;
	if (!editor) return;
	const sceneCoords = coords(ed, event);
	if (editor.isEditing && !ed.state.newElement && editor.draggedFocusPointBinding === null) {
		if (!press.boxSelection.hasOccurred && press.hit.element?.id !== editor.elementId) {
			finalize(ed);
			return;
		}
		const next = e.LinearElementEditor.handlePointerUp(event, editor, ed.state, scene);
		// The editor as handlePointerUp left it is set in the finalize's own update (one React batch, one history entry).
		finalizeWithEvent(ed, event, sceneCoords, press.hit.arrowLabel, next !== editor ? { selectedLinearElement: next, suggestedBinding: null } : {});
		return;
	}
	if (editor.elbowed) {
		const element = e.LinearElementEditor.getElement(editor.elementId, scene.getNonDeletedElementsMap());
		if (element) scene.mutateElement(element, {});
	}
	if (editor.draggedFocusPointBinding) {
		e.handleFocusPointPointerUp(editor, scene);
		setState(ed, { selectedLinearElement: { ...editor, draggedFocusPointBinding: null, initialState: { ...editor.initialState, arrowOtherEndpointInitialBinding: null } } });
	} else if (press.hit.element?.id !== editor.elementId) {
		if (scene.getSelectedElements(ed.state).length > 1) setState(ed, { selectedLinearElement: null });
	} else if (editor.isDragging) finalizeWithEvent(ed, event, sceneCoords, press.hit.arrowLabel);
}

/** handleHoverSelectedLinearElement: the cursor over the selected line's points, midpoint knobs, label and body, and the hovered handle. */
function hoverLinear(ed: Editor, pointer: { x: number; y: number }): void {
	const { e, scene } = ed;
	const editor = ed.state.selectedLinearElement;
	const map = scene.getNonDeletedElementsMap();
	const element = editor && e.LinearElementEditor.getElement(editor.elementId, map);
	if (!element || ed.state.editingTextElement) return;
	const hoverPointIndex = e.LinearElementEditor.getPointIndexUnderCursor(element, map, ed.state.zoom, pointer.x, pointer.y);
	const onHandle = e.LinearElementEditor.isPointHandle(element, hoverPointIndex);
	const segmentMidPointHoveredCoords = onHandle ? null : e.LinearElementEditor.getSegmentMidpointHitCoords(editor, pointer, ed.state, map);
	if (onHandle || segmentMidPointHoveredCoords) setCursor(ed, e.CURSOR_TYPE.POINTER);
	else if (ed.host.arrowText.isBoundTextGrabbable(element, pointer.x, pointer.y)) setCursor(ed, e.CURSOR_TYPE.GRAB);
	else if (hitElement(ed, pointer.x, pointer.y, element) && (!e.isElbowArrow(element) || !(element.startBinding || element.endBinding))) setCursor(ed, e.CURSOR_TYPE.MOVE);
	if (ed.state.selectedLinearElement.hoverPointIndex !== hoverPointIndex) setState(ed, { selectedLinearElement: { ...ed.state.selectedLinearElement, hoverPointIndex } });
	if (!e.LinearElementEditor.arePointsEqual(ed.state.selectedLinearElement.segmentMidPointHoveredCoords, segmentMidPointHoveredCoords)) setState(ed, { selectedLinearElement: { ...ed.state.selectedLinearElement, segmentMidPointHoveredCoords } });
	const hoveredFocusPointBinding = element.startBinding || element.endBinding ? e.handleFocusPointHover(element, pointer.x, pointer.y, scene, ed.state) : null;
	if (ed.state.selectedLinearElement.hoveredFocusPointBinding !== hoveredFocusPointBinding) setState(ed, { selectedLinearElement: { ...ed.state.selectedLinearElement, isDragging: false, hoveredFocusPointBinding } });
	if (hoveredFocusPointBinding) setCursor(ed, e.CURSOR_TYPE.POINTER);
}

/** maybeHandleResize, without snapping, frames or crop. */
function resize(ed: Editor, press: Press, event: PointerEvent): boolean {
	const { e, scene } = ed;
	const selected = scene.getSelectedElements(ed.state);
	if (ed.state.croppingElementId) return crop(ed, press, event, gridSize(ed, event));
	const type = press.resize.handleType;
	if (selected.length === 1 && e.isElbowArrow(selected[0])) return false;
	ed.host.activeResizeHandle = type && type !== 'rotation' ? type : null;
	setState(ed, { isResizing: type && type !== 'rotation', isRotating: type === 'rotation', activeEmbeddable: null });
	const [x, y] = e.getGridPoint(press.lastCoords.x - press.resize.offset.x, press.lastCoords.y - press.resize.offset.y, gridSize(ed, event));
	const proportional = proportionalByDefault(e, selected, type);
	return e.transformElements(press.originalElements, type, selected, scene, e.shouldRotateWithDiscreteAngle(event), e.shouldResizeFromCenter(event), proportional ? !e.shouldMaintainAspectRatio(event) : e.shouldMaintainAspectRatio(event), x, y, press.resize.center.x, press.resize.center.y, undefined);
}

/**
 * handleSelectionDragOnPointerMove's crop region move: in the crop editor, a drag on the cropped image moves the image inside its crop by
 * what the drag moved since the previous move (so it comes back at once after being dragged past its edge), scaled to the image's pixels
 * and decomposed along its rotated edges, kept within the image.
 */
function moveCrop(ed: Editor, press: Press, dragOffset: { x: number; y: number }): boolean {
	const { e, scene, state } = ed;
	if (!state.croppingElementId) return false;
	const cropping = scene.getNonDeletedElementsMap().get(state.croppingElementId);
	if (!cropping || !e.isImageElement(cropping) || cropping.crop === null || press.hit.element?.id !== cropping.id) return false;
	const image = e.isInitializedImageElement(cropping) && ed.imageCache.get(cropping.fileId)?.image;
	if (!image || image instanceof Promise) return false;
	const crop = cropping.crop;
	const uncropped = e.getUncroppedWidthAndHeight(cropping);
	const { lastOffset } = press.drag;
	const instant = e.vector(dragOffset.x - lastOffset.x, dragOffset.y - lastOffset.y);
	press.drag.lastOffset = dragOffset;
	instant[0] *= image.naturalWidth / uncropped.width;
	instant[1] *= image.naturalHeight / uncropped.height;
	const [x1, y1, x2, y2, cx, cy] = e.getElementAbsoluteCoords(cropping, scene.getNonDeletedElementsMap());
	const corner = (x: number, y: number) => e.vectorFromPoint(e.pointRotateRads(e.pointFrom(x, y), e.pointFrom(cx, cy), cropping.angle));
	const topLeft = corner(x1, y1);
	const topEdge = e.vectorNormalize(e.vectorSubtract(corner(x2, y1), topLeft));
	const leftEdge = e.vectorNormalize(e.vectorSubtract(corner(x1, y2), topLeft));
	const along = e.vector(e.vectorDot(instant, topEdge), e.vectorDot(instant, leftEdge));
	scene.mutateElement(cropping, {
		crop: {
			...crop,
			x: e.clamp(crop.x - along[0] * Math.sign(cropping.scale[0]), 0, image.naturalWidth - crop.width),
			y: e.clamp(crop.y - along[1] * Math.sign(cropping.scale[1]), 0, image.naturalHeight - crop.height),
		},
	});
	return true;
}

/** handleSelectionDragOnPointerMove, without snapping. */
function dragSelection(ed: Editor, press: Press, event: PointerEvent, pointer: { x: number; y: number }): boolean {
	const { e, scene } = ed;
	const hitSelected = press.hit.allHitElements.some((el) => ed.state.selectedElementIds[el.id]);
	if (!(hitSelected || press.hit.hasHitCommonBoundingBoxOfSelectedElements) || press.drag.blockDragging) return false;
	const selected = scene.getSelectedElements(ed.state);
	if (selected.length > 0 && selected.every((el: El) => el.locked)) return true;
	// An alt-drag duplicates only once it is a deliberate drag.
	if (event.altKey && !press.drag.hasOccurred && e.pointDistance(e.pointFrom(press.origin.x, press.origin.y), e.pointFrom(pointer.x, pointer.y)) * ed.state.zoom.value < e.DRAGGING_THRESHOLD) return true;
	// The frame the dragged elements would join, outlined (none while a frame is among them).
	const frameToHighlight = selected.some((el: El) => e.isFrameLikeElement(el)) ? null : topLayerFrameAt(ed, pointer, { currentFrameId: e.getCommonFrameId(selected), excludeElementIds: ed.state.selectedElementIds });
	if (ed.state.frameToHighlight !== frameToHighlight) setState(ed, { frameToHighlight });
	press.drag.hasOccurred = true;
	if (selected.length > 0 && !press.withCmdOrCtrl && !ed.state.editingTextElement) {
		const offset = { x: pointer.x - press.drag.origin.x, y: pointer.y - press.drag.origin.y };
		if (event.shiftKey) {
			const ax = Math.abs(offset.x);
			const ay = Math.abs(offset.y);
			if (ax < ay) offset.x = 0;
			if (ax > ay) offset.y = 0;
		}
		if (moveCrop(ed, press, offset)) return true;
		e.dragSelectedElements(press, selected, offset, scene, { x: 0, y: 0 }, null, undefined);
		setState(ed, { selectedElementsAreBeingDragged: true, selectionElement: null });
		if (event.altKey && !press.hit.hasBeenDuplicated) duplicateDragged(ed, press, event);
		return true;
	}
	return false;
}

/**
 * AppDuplicate's duplicateDraggedSelection: the selection duplicated in place, the originals put back where the drag started and the
 * duplicates (above them, selected) dragged on; a duplicated list item's marker advances.
 */
function duplicateDragged(ed: Editor, press: Press, event: PointerEvent): void {
	const { e, scene } = ed;
	press.hit.hasBeenDuplicated = true;
	const elements = scene.getElementsIncludingDeleted();
	const hit = press.hit.element;
	const selected = scene.getSelectedElements({ selectedElementIds: ed.state.selectedElementIds, includeBoundTextElement: true, includeElementsInFrames: true });
	if (hit && press.hit.wasAddedToSelection && !selected.find((el: El) => el.id === hit.id)) selected.push(hit);
	const ids = new Map(selected.map((el: El) => [el.id, el]));
	const duplication = e.duplicateElements({ type: 'in-place', elements, appState: ed.state, randomizeSeed: true, idsOfElementsToDuplicate: ids, overrides: ({ duplicateElement, origElement }: { duplicateElement: El; origElement: El }) => ({ frameId: duplicateElement.frameId ?? origElement.frameId, seed: e.randomInteger() }) });
	const { origElementsMap, origIdToDuplicateId, duplicatedElements } = duplication;
	const next = duplication.elementsWithDuplicates.map((el: El) => {
		const orig = ids.has(el.id) && press.originalElements.get(el.id);
		if (!orig) return el;
		const reset = e.newElementWith(el, { x: orig.x, y: orig.y });
		if (origElementsMap.has(el.id)) origElementsMap.set(el.id, reset);
		return reset;
	});
	if (!duplicatedElements.length) return;
	const duplicates = e.arrayToMap(duplicatedElements);
	const withIndices = e.syncMovedIndices(next, duplicates);
	const cloneOf = (el: El): El | undefined => duplicates.get(origIdToDuplicateId.get(el.id));
	if (press.hit.element) press.hit.element = cloneOf(press.hit.element) ?? null;
	press.hit.allHitElements = press.hit.allHitElements.flatMap((el) => cloneOf(el) ?? []);
	press.drag.origin = e.viewportCoordsToSceneCoords(event, ed.state);
	scene.replaceAllElements(withIndices);
	// The selection's updater runs once the scene holds the duplicates (and so their new groups).
	setState(ed, e.getSelectionStateForElements(duplicatedElements, scene.getNonDeletedElements(), ed.state));
	press.hit.advancedListMarkers = e.advanceDuplicatedListMarkers(duplicatedElements, scene, ed.host.renderEnvironment);
	for (const el of duplicatedElements) press.originalElements.set(el.id, e.deepCopyElement(el));
	for (const el of selected) if (e.isBindableElement(el) && el.boundElements?.some((other: { type: string }) => other.type === 'arrow')) e.updateBoundElements(el, scene, { renderEnvironment: ed.host.renderEnvironment });
	ed.host.fonts?.onElementsDuplicated(duplicatedElements);
}

/** AppDuplicate's commitDraggedDuplicates: advanced list markers are put back, then advanced again as an undo step of their own once the drop is committed. */
function commitDuplicates(ed: Editor, press: Press): void {
	const advances = press.hit.advancedListMarkers ?? [];
	if (!advances.length) return;
	const { e, scene } = ed;
	e.applyListMarkerAdvances(advances, 'prev', scene, ed.host.renderEnvironment);
	queueMicrotask(() => {
		e.applyListMarkerAdvances(advances, 'next', scene, ed.host.renderEnvironment);
		ed.store.scheduleCapture();
		ed.repaint();
	});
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

/** AppSelectionTool.handleSelectionDragOnPointerUp: the dragged elements join the frame under the pointer, or leave theirs. */
function dragIntoFrames(ed: Editor, event: PointerEvent): void {
	const { e, scene, state } = ed;
	const selected = scene.getSelectedElements(state);
	const topLayerFrame = topLayerFrameAt(ed, coords(ed, event), { currentFrameId: e.getCommonFrameId(selected), excludeElementIds: state.selectedElementIds });
	let next = scene.getElementsMapIncludingDeleted();
	// Elements leaving the group being edited as they change frame.
	const leaveEditedGroup = (elements: El[]) => {
		if (!elements.length) return;
		for (const element of elements) {
			const index = element.groupIds.indexOf(state.editingGroupId);
			scene.mutateElement(element, { groupIds: element.groupIds.slice(0, index) }, { informMutation: false, isDragging: false });
		}
		next.forEach((element: El) => {
			if (element.groupIds.length && e.getElementsInGroup(next, element.groupIds[element.groupIds.length - 1]).length < 2) scene.mutateElement(element, { groupIds: [] }, { informMutation: false, isDragging: false });
		});
		setState(ed, { editingGroupId: null });
	};
	if (topLayerFrame && !state.selectedElementIds[topLayerFrame.id]) {
		const toAdd = selected.filter((element: El) => e.isElementInFrame(element, next, state));
		if (state.editingGroupId) leaveEditedGroup(toAdd.filter((element: El) => element.frameId !== topLayerFrame.id));
		next = e.addElementsToFrame(next, toAdd, topLayerFrame);
	} else if (!topLayerFrame && state.editingGroupId) leaveEditedGroup(selected.filter((element: El) => element.frameId && !e.isElementInFrame(element, next, state)));
	next = e.updateFrameMembershipOfSelectedElements(next, ed.state, ed.host);
	e.removeArrowsWithoutEndInFrame(selected, next);
	scene.replaceAllElements(next);
}

/** The selection's part of onPointerUpFromPointerDownHandler, with handleSelectionDragOnPointerUp and handleSelectionOnPointerUp. */
function selectionUp(ed: Editor, press: Press, event: PointerEvent): void {
	const { e, scene } = ed;
	const resizing = ed.state.resizingElement;
	const { croppingElementId, isCropping } = ed.state;
	ed.host.activeResizeHandle = null;
	setState(ed, { isCropping: false, isResizing: false, isRotating: false, resizingElement: null, selectionElement: null, frameToHighlight: null, elementsToHighlight: null, cursorButton: 'up', selectedElementsAreBeingDragged: false, bindMode: 'orbit' });
	if (press.hit.hasBeenDuplicated) commitDuplicates(ed, press);
	linearUp(ed, press, event);
	if (press.drag.hasOccurred && !ed.state.selectedLinearElement?.isDragging) dragIntoFrames(ed, event);
	else if (press.drag.hasOccurred) scene.replaceAllElements(scene.getElementsMapIncludingDeleted());
	if (resizing && e.isInvisiblySmallElement(resizing)) scene.replaceAllElements(scene.getElementsIncludingDeleted().filter((el: El) => el.id !== resizing.id));
	// Frame membership for resized frames and selected elements.
	if (press.resize.isResizing) {
		const elementsMap = scene.getNonDeletedElementsMap();
		let next = e.updateFrameMembershipOfSelectedElements(scene.getElementsIncludingDeleted(), ed.state, ed.host);
		for (const frame of scene.getSelectedElements(ed.state).filter((el: El) => e.isFrameLikeElement(el))) next = e.replaceAllElementsInFrame(next, e.getElementsInResizingFrame(scene.getElementsIncludingDeleted(), frame, ed.state, elementsMap), frame);
		scene.replaceAllElements(next);
	}
	const hit = press.hit.element;
	// A click outside the image being cropped (no crop made, no handle pressed), or on another element, ends the crop editor.
	if (!croppingElementId || (!hit && !isCropping && !press.resize.handleType) || (hit && hit.id !== croppingElementId)) finishImageCropping(ed);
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
	const boundsOnly = hit && e.hitElementBoundingBoxOnly({ point: e.pointFrom(press.origin.x, press.origin.y), element: hit, elementsMap: map, threshold: hitThreshold(ed, hit), frameNameBound: frameNameBound(ed, hit) }, map);
	if (!(hit && e.isElbowArrow(hit)) && !press.drag.hasOccurred && !ed.state.isResizing && (boundsOnly || (!hit && press.hit.hasHitCommonBoundingBoxOfSelectedElements))) clearSelection(ed);
	clickToEdit(ed, press, event);
}

/** AppText.getSelectedTextEditingContainerAtPosition: the one selected container, when the press hit its label. */
function selectedContainerAt(ed: Editor, hit: El | null, point: { x: number; y: number }): El | null | undefined {
	const { e, scene } = ed;
	const selected = scene.getSelectedElements(ed.state);
	if (selected.length !== 1 || !hit || hit.id !== selected[0].id) return null;
	const [element] = selected;
	if (e.isTextElement(element)) return null;
	if (!e.isValidTextContainer(element)) return undefined;
	const label = e.getBoundTextElement(element, scene.getNonDeletedElementsMap());
	const at = elementAt(ed, point.x, point.y, elementsAt(ed, point.x, point.y, true));
	return label && at?.id === label.id ? element : undefined;
}

/** onPointerUpFromPointerDownHandler: a click (not a double click's second) on the one selected text, or on the selected container's label, edits it with the caret there. */
function clickToEdit(ed: Editor, press: Press, event: PointerEvent): void {
	const { e, scene, state } = ed;
	const hit = press.hit.element;
	const point = coords(ed, event);
	const container = selectedContainerAt(ed, hit, point);
	if (state.activeTool.type !== state.preferredSelectionTool.type || state.editingTextElement || press.drag.hasOccurred || press.hit.wasAddedToSelection || event.shiftKey || event[e.KEYS.CTRL_OR_CMD as 'metaKey'] || event.altKey || event.pointerType === 'touch' || !hit) return;
	if (!((e.isTextElement(hit) && state.selectedElementIds[hit.id] && scene.getSelectedElements(state).length === 1) || container)) return;
	startTextEditing(ed, { sceneX: point.x, sceneY: point.y, container, ...(ed.lastPointerUpIsDoubleClick ? {} : { caretAt: { clientX: event.clientX, clientY: event.clientY } }) });
	ed.repaint();
}

/** The cursor over the selection tool's canvas (handleCanvasPointerMove): a handle's resize cursor, or move over an element. */
export function hoverCursor(ed: Editor, event: PointerEvent): void {
	const { e, scene } = ed;
	if (ed.state.activeTool.type !== 'selection') return;
	const pointer = coords(ed, event);
	const selected = scene.getSelectedElements(ed.state);
	const editor = ed.state.selectedLinearElement;
	// The line editor follows the pointer (a point hovered, Alt's next point) unless a point is being dragged.
	if (editor?.isEditing && !editor.isDragging && !ed.state.newElement) {
		const next = e.LinearElementEditor.handlePointerMoveInEditMode(event, pointer.x, pointer.y, ed.host);
		if (next && next !== editor) setState(ed, { selectedLinearElement: next });
	}
	// A line's points come before the edges' resize handles.
	if (selected.length === 1 && editor && !editor.isEditing) hoverLinear(ed, pointer);
	const handle = transformHandleAt(ed, selected, pointer.x, pointer.y, event.pointerType);
	if (handle) {
		setCursor(ed, e.getCursorForResizingElement(handle));
		return;
	}
	if (elementsAt(ed, pointer.x, pointer.y).length || hitsCommonBounds(ed, pointer, selected)) setCursor(ed, e.CURSOR_TYPE.MOVE);
	else setCursor(ed, '');
	if (ed.state.selectedLinearElement) hoverLinear(ed, pointer);
}

/** AppSelectionTool's resize: images are proportional by default, and so is a sticky note's corner (its label's font ceiling scales
 * with it); Shift frees them. A note's edges stay free by default, Shift constraining them as any shape. */
export function proportionalByDefault(e: Editor['e'], selected: readonly El[], type: unknown): boolean {
	return selected.some((element) => e.isImageElement(element)) || (selected.length === 1 && e.isStickyNoteElement(selected[0]) && typeof type === 'string' && type.length === 2);
}

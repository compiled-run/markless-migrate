// Line and arrow: App.tsx's handleLinearElementOnPointerDown, the linear branch of the pointer move and up, and the point placed by hovering (multiElement).
import { topLayerFrameAt } from './frames.ts';
import { setCursor } from './cursor.ts';
import { finalize, finalizeWithEvent } from './finalize.ts';
import { coords, gridSize, insertNewElement, isToolLocked, setState, strokeWidth, type Editor, type Press, type Session } from './state.ts';
import { setActiveTool } from './toolbar.ts';

export function linearDown(ed: Editor, event: PointerEvent, type: string, press: Press): Session | undefined {
	const { e, scene } = ed;
	// handleLinearElementOnPointerDown: Ctrl held at the press turns binding from the preference.
	if (event.ctrlKey) setState(ed, { isBindingEnabled: ed.state.bindingPreference !== 'enabled' });
	const { state } = ed;
	if (state.multiElement) {
		const { multiElement, selectedLinearElement } = state;
		if (multiElement.type === 'line' && e.isPathALoop(multiElement.points, state.zoom.value)) {
			setState(ed, { selectedLinearElement: { ...selectedLinearElement, lastCommittedPoint: multiElement.points[multiElement.points.length - 1], initialState: { ...selectedLinearElement.initialState, lastClickedPoint: -1 } } });
			finalize(ed);
			return undefined;
		}
		const { lastCommittedPoint } = selectedLinearElement;
		const inCommitZone = lastCommittedPoint && e.pointDistance(e.pointFrom(press.origin.x - multiElement.x, press.origin.y - multiElement.y), lastCommittedPoint) < e.LINE_CONFIRM_THRESHOLD;
		if (multiElement.points.length > 1 && inCommitZone) {
			finalizeWithEvent(ed, event, press.origin);
			return undefined;
		}
		setState(ed, { selectedElementIds: e.makeNextSelectedElementIds({ ...state.selectedElementIds, [multiElement.id]: true }, state) });
		setCursor(ed, e.CURSOR_TYPE.POINTER);
	} else {
		const [x, y] = e.getGridPoint(press.origin.x, press.origin.y, gridSize(ed, event));
		const common = { type, x, y, strokeColor: state.currentItemStrokeColor, backgroundColor: state.currentItemBackgroundColor, fillStyle: state.currentItemFillStyle, strokeWidth: strokeWidth(ed, type), strokeStyle: state.currentItemStrokeStyle, roughness: state.currentItemRoughness, opacity: state.currentItemOpacity, locked: false, frameId: topLayerFrameAt(ed, { x, y })?.id ?? null };
		const element =
			type === 'arrow'
				? e.newArrowElement({ ...common, roundness: state.currentItemArrowType === e.ARROW_TYPE.round ? { type: e.ROUNDNESS.PROPORTIONAL_RADIUS } : null, startArrowhead: state.currentItemStartArrowhead, endArrowhead: state.currentItemEndArrowhead, elbowed: state.currentItemArrowType === e.ARROW_TYPE.elbow, fixedSegments: state.currentItemArrowType === e.ARROW_TYPE.elbow ? [] : null })
				: e.newLinearElement({ ...common, roundness: state.currentItemRoundness === 'round' ? { type: e.ROUNDNESS.PROPORTIONAL_RADIUS } : null });
		const point = e.pointFrom(press.origin.x, press.origin.y);
		scene.mutateElement(element, { points: [e.pointFrom(0, 0), e.pointFrom(0, 0)] });
		insertNewElement(ed, element);
		if (e.isBindingElement(element)) e.bindOrUnbindBindingElement(element, new Map([[0, { point: e.pointFrom(0, 0), isDragging: false }]]), point[0], point[1], scene, ed.state, { newArrow: true, altKey: event.altKey, initialBinding: true, angleLocked: e.shouldRotateWithDiscreteAngle(event) });
		const made = new e.LinearElementEditor(element, scene.getNonDeletedElementsMap());
		const end = element.points.length - 1;
		setState(ed, {
			bindMode: 'orbit',
			newElement: element,
			suggestedBinding: null,
			selectedElementIds: isToolLocked(ed) ? ed.state.selectedElementIds : e.makeNextSelectedElementIds({ [element.id]: true }, ed.state),
			selectedLinearElement: { ...made, selectedPointsIndices: [end], initialState: { ...made.initialState, arrowStartIsInside: event.altKey, lastClickedPoint: end, origin: point, elbowDragEnclosingIds: null } },
		});
	}
	return {
		move(ev, pointer) {
			const element = ed.state.newElement;
			if (!element || !e.isLinearElement(element) || element.isDeleted) return;
			press.drag.hasOccurred = true;
			let editor = ed.state.selectedLinearElement;
			if (!editor || editor.elementId !== element.id) editor = new e.LinearElementEditor(element, scene.getNonDeletedElementsMap());
			const [gx, gy] = e.getGridPoint(pointer.x, pointer.y, gridSize(ed, ev));
			setState(ed, { newElement: element, ...e.LinearElementEditor.handlePointDragging(ev, ed.host, gx, gy, editor) });
		},
		up(ev) {
			const { newElement, multiElement } = ed.state;
			if (newElement && multiElement && e.isLinearElement(newElement) && ed.state.selectedLinearElement) setState(ed, { selectedLinearElement: { ...ed.state.selectedLinearElement, lastCommittedPoint: multiElement.points[multiElement.points.length - 1] } });
			if (!newElement || !e.isLinearElement(newElement)) return;
			const pointer = coords(ed, ev);
			const dragDistance = e.pointDistance(e.pointFrom(pointer.x, pointer.y), e.pointFrom(press.origin.x, press.origin.y)) * ed.state.zoom.value;
			if ((!press.drag.hasOccurred || dragDistance < e.MINIMUM_ARROW_SIZE) && !multiElement) {
				setState(ed, { multiElement: newElement, newElement });
				ed.placing = true;
			} else if (press.drag.hasOccurred && !multiElement) {
				finalizeWithEvent(ed, ev, pointer);
				setState(ed, { suggestedBinding: null });
				if (!isToolLocked(ed)) {
					setState(ed, { newElement: null, selectedElementIds: e.makeNextSelectedElementIds({ ...ed.state.selectedElementIds, [newElement.id]: true }, ed.state), selectedLinearElement: new e.LinearElementEditor(newElement, scene.getNonDeletedElementsMap()) });
					setActiveTool(ed, 'selection');
				} else setState(ed, { newElement: null });
				scene.triggerUpdate();
			}
		},
	};
}

/** The pointer moving with no button while points are placed (handleCanvasPointerMove's multiElement branch). */
export function linearHover(ed: Editor, event: PointerEvent): void {
	const { e, state, scene } = ed;
	const { multiElement, selectedLinearElement } = state;
	if (!multiElement || !selectedLinearElement) return;
	const pointer = coords(ed, event);
	const { x: rx, y: ry, points } = multiElement;
	const last = points[points.length - 1];
	const { lastCommittedPoint } = selectedLinearElement;
	ed.toolChanged();
	if (last === lastCommittedPoint) {
		if (e.pointDistance(e.pointFrom(pointer.x - rx, pointer.y - ry), last) >= e.LINE_CONFIRM_THRESHOLD) {
			ed.store.scheduleCapture();
			setState(ed, { selectedLinearElement: { ...selectedLinearElement, lastCommittedPoint: points[points.length - 1], selectedPointsIndices: [points.length], initialState: { ...selectedLinearElement.initialState, lastClickedPoint: points.length } } });
			scene.mutateElement(multiElement, { points: [...points, e.pointFrom(pointer.x - rx, pointer.y - ry)] }, { informMutation: false, isDragging: false });
		} else setCursor(ed, e.CURSOR_TYPE.POINTER);
	} else if (points.length > 2 && lastCommittedPoint && e.pointDistance(e.pointFrom(pointer.x - rx, pointer.y - ry), lastCommittedPoint) < e.LINE_CONFIRM_THRESHOLD) {
		setCursor(ed, e.CURSOR_TYPE.POINTER);
		scene.mutateElement(multiElement, { points: points.slice(0, -1) }, { informMutation: false, isDragging: false });
		const lastIndex = multiElement.points.length - 1;
		setState(ed, { selectedLinearElement: { ...selectedLinearElement, selectedPointsIndices: selectedLinearElement.selectedPointsIndices ? [...new Set(selectedLinearElement.selectedPointsIndices.map((i: number) => Math.min(i, lastIndex)))] : null, lastCommittedPoint: multiElement.points[lastIndex], initialState: { ...selectedLinearElement.initialState, lastClickedPoint: lastIndex } } });
	} else {
		if (e.isPathALoop(points, state.zoom.value)) setCursor(ed, e.CURSOR_TYPE.POINTER);
		const next = e.LinearElementEditor.handlePointerMove(event, ed.host, pointer.x, pointer.y, ed.state.selectedLinearElement);
		if (next) setState(ed, next);
	}
	ed.repaint();
}

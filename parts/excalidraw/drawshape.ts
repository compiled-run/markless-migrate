// The autoshape tool (AppDrawShape): a press starts a sketch drawn as DrawShapeTrail's path, each move recognizes it again and shows the
// shape it reads as (convertToShapeHandlePointerMoveFromPointerDown, lines left out), and the release commits it through actionFinalize:
// recognized once more, a line touching a shape upgraded to an arrow, inserted, its ends bound. The tool stays after the release.
import { insertNewElement, setState, type Editor, type El, type Press, type Session } from './state.ts';

interface Trail {
	startPath(x: number, y: number): void;
	addPointToPath(x: number, y: number): void;
	endPath(): void;
	clearTrails(): void;
	getCurrentPoints(): [number, number][];
	start(container: SVGSVGElement): void;
}

/** A press started a sketch that finalize has not resolved yet. */
const pending = new WeakSet<Editor>();

/** App's drawShape.trail, made once with the host, as App's constructor makes it. */
export function drawShapeTrail(ed: Editor): Trail {
	ed.host.drawShape ??= { trail: new ed.e.DrawShapeTrail(ed.host) };
	return ed.host.drawShape.trail as Trail;
}

export const hasPendingSketch = (ed: Editor): boolean => pending.has(ed);

/** handlePointerDown, then the pointer moves (App's handleCanvasPointerMove hands them to handlePointerMove) and the release's finalize. */
export function drawShapeDown(ed: Editor, press: Press, finalize: () => void): Session {
	// A stale sketch (a missed release) is resolved before a new one.
	if (pending.has(ed)) finalize();
	pending.add(ed);
	const trail = drawShapeTrail(ed);
	trail.startPath(press.lastCoords.x, press.lastCoords.y);
	const recognition = {
		get state() {
			return ed.state;
		},
		scene: ed.scene,
		drawShape: { trail },
		setState: (next: Record<string, unknown>) => setState(ed, next),
	};
	return {
		move(_event, pointer) {
			ed.e.convertToShapeHandlePointerMoveFromPointerDown(recognition, pointer);
		},
		up() {
			// onPointerUpFromPointerDownHandler before its autoshape branch: the newElement (the sketch's preview) normalized, and the
			// scene told to render again, ahead of actionFinalize.
			const preview = ed.state.newElement;
			if (preview) {
				ed.scene.mutateElement(preview, ed.e.getNormalizedDimensions(preview), { informMutation: false, isDragging: false });
				ed.scene.triggerUpdate();
			}
			finalize();
		},
	};
}

/** bindRecognizedArrow: each end bound to what it hovers, in orbit (inside both when one shape holds the whole sketch), pulled onto the outlines. */
function bindRecognizedArrow(ed: Editor, arrow: El): void {
	const { e, scene, state } = ed;
	const elementsMap = scene.getNonDeletedElementsMap();
	const elements = scene.getNonDeletedElements();
	const endpoints = (['start', 'end'] as const).map((startOrEnd) => {
		const globalPoint = e.LinearElementEditor.getPointAtIndexGlobalCoordinates(arrow, startOrEnd === 'start' ? 0 : -1, elementsMap);
		return { startOrEnd, globalPoint, target: e.getHoveredElementForBinding(globalPoint, elements, elementsMap, state.zoom) };
	});
	const [start, end] = endpoints;
	const sameTarget = !!start!.target && start!.target === end!.target;
	const isMidpointSnappingEnabled = state.isMidpointSnappingEnabled && !state.gridModeEnabled;
	for (const { startOrEnd, globalPoint, target } of endpoints) {
		if (target) e.bindBindingElement(arrow, target, sameTarget ? 'inside' : 'orbit', startOrEnd, scene, state.zoom, globalPoint, state.isBindingEnabled, isMidpointSnappingEnabled);
	}
	if (sameTarget) return;
	const updates = new Map();
	for (const { startOrEnd, target } of endpoints) {
		if (!target) continue;
		const point = e.updateBoundPoint(arrow, startOrEnd === 'start' ? 'startBinding' : 'endBinding', startOrEnd === 'start' ? arrow.startBinding : arrow.endBinding, target, elementsMap);
		if (point) updates.set(startOrEnd === 'start' ? 0 : arrow.points.length - 1, { point });
	}
	if (updates.size) e.LinearElementEditor.movePoints(arrow, scene, updates);
}

/** maybeUpgradeLineToArrow: a sketched line from a shape to anything else was a connector; within one shape or touching none it stays a line. */
function maybeUpgradeLineToArrow(ed: Editor, line: El): El | null {
	const { e, scene, state } = ed;
	const elementsMap = scene.getNonDeletedElementsMap();
	const elements = scene.getNonDeletedElements();
	const [startTarget, endTarget] = ([0, -1] as const).map((index) => e.getHoveredElementForBinding(e.LinearElementEditor.getPointAtIndexGlobalCoordinates(line, index, elementsMap), elements, elementsMap, state.zoom));
	if ((!startTarget && !endTarget) || startTarget === endTarget) return null;
	return e.newArrowElement({
		type: 'arrow', x: line.x, y: line.y, width: line.width, height: line.height, startArrowhead: null, endArrowhead: state.currentItemEndArrowhead, points: line.points, groupIds: line.groupIds,
		frameId: line.frameId, locked: false, angle: line.angle, strokeColor: line.strokeColor, backgroundColor: line.backgroundColor, fillStyle: line.fillStyle, roughness: line.roughness,
		opacity: line.opacity, strokeStyle: line.strokeStyle, strokeWidth: line.strokeWidth,
	});
}

/** AppDrawShape.finalize, from actionFinalize: the sketch recognized (the preview if there is one), inserted and bound; the trail cleared. */
export function finishSketch(ed: Editor): void {
	const { e, state, scene } = ed;
	const trail = drawShapeTrail(ed);
	const points = pending.has(ed) ? trail.getCurrentPoints() : [];
	pending.delete(ed);
	trail.endPath();
	if (points.length >= 3) {
		const detected = state.newElement || e.convertToShape(points, state, scene.getNonDeletedElementsMap(), state.newElement, scene.getNonDeletedFramesLikes());
		if (detected) {
			let element: El = { ...detected, seed: e.randomInteger(), opacity: state.currentItemOpacity };
			if (state.isBindingEnabled && e.isLineElement(element)) element = maybeUpgradeLineToArrow(ed, element) ?? element;
			insertNewElement(ed, element);
			if (state.isBindingEnabled && e.isBindingElement(element)) bindRecognizedArrow(ed, element);
		}
	}
	trail.clearTrails();
}

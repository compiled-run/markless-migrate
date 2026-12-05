// The pen: App.tsx's handleFreeDrawElementOnPointerDown, the freedraw branch of the pointer move, and its pointer up (a point added, then actionFinalize).
import { topLayerFrameAt } from './frames.ts';
import { finalize } from './finalize.ts';
import { coords, insertNewElement, setState, strokeWidth, type Editor, type Press, type Session } from './state.ts';

export function freedrawDown(ed: Editor, event: PointerEvent, press: Press): Session {
	const { e, state } = ed;
	const [x, y] = e.getGridPoint(press.origin.x, press.origin.y, null);
	const simulatePressure = event.pressure === 0.5;
	const element = e.newFreeDrawElement({
		type: 'freedraw',
		x,
		y,
		strokeColor: state.currentItemStrokeColor,
		backgroundColor: state.currentItemBackgroundColor,
		fillStyle: state.currentItemFillStyle,
		strokeWidth: strokeWidth(ed, 'freedraw'),
		strokeStyle: state.currentItemStrokeStyle,
		roughness: state.currentItemRoughness,
		opacity: state.currentItemOpacity,
		roundness: null,
		simulatePressure,
		strokeOptions: { variability: state.currentItemStrokeVariability, streamline: event.pointerType !== 'mouse' ? e.DEFAULT_STROKE_STREAMLINE_PRECISE : e.DEFAULT_STROKE_STREAMLINE },
		locked: false,
		frameId: topLayerFrameAt(ed, { x, y })?.id ?? null,
		points: [e.pointFrom(0, 0)],
		pressures: simulatePressure ? [] : [event.pressure],
	});
	insertNewElement(ed, element);
	const selected = { ...ed.state.selectedElementIds };
	delete selected[element.id];
	setState(ed, { selectedElementIds: e.makeNextSelectedElementIds(selected, ed.state), newElement: element, suggestedBinding: null });
	return {
		move(ev, pointer) {
			const el = ed.state.newElement;
			if (!el || el.type !== 'freedraw') return;
			const dx = pointer.x - el.x;
			const dy = pointer.y - el.y;
			const last = el.points.length > 0 && el.points[el.points.length - 1];
			if (last && last[0] === dx && last[1] === dy) return;
			ed.scene.mutateElement(el, { points: [...el.points, e.pointFrom(dx, dy)], pressures: el.simulatePressure ? el.pressures : [...el.pressures, ev.pressure] }, { informMutation: false, isDragging: false });
			setState(ed, { newElement: el });
		},
		up(ev) {
			const el = ed.state.newElement;
			if (!el || el.type !== 'freedraw') return;
			const pointer = coords(ed, ev);
			let dx = pointer.x - el.x;
			let dy = pointer.y - el.y;
			if (dx === el.points[0][0] && dy === el.points[0][1]) {
				dy += 0.0001;
				dx += 0.0001;
			}
			ed.scene.mutateElement(el, { points: [...el.points, e.pointFrom(dx, dy)], pressures: el.simulatePressure ? [] : [...el.pressures, ev.pressure] });
			finalize(ed);
		},
	};
}

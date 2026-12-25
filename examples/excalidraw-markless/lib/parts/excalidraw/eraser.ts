// The eraser: Excalidraw's own EraserTrail finds what the trail crosses (shown faded while erasing); the release erases it (App.tsx's eraseElements).
import { coords, elementsAt, type Editor, type El, type Press, type Session } from './state.ts';

export function eraserDown(ed: Editor, press: Press): Session {
	ed.eraserTrail.startPath(press.lastCoords.x, press.lastCoords.y);
	return {
		move(event, pointer) {
			ed.pendingErasure = new Set(ed.eraserTrail.addPointToPath(pointer.x, pointer.y, event.altKey));
		},
		up(event) {
			ed.eraserTrail.endPath();
			const start = ed.lastPointerDown;
			if (start && start.clientX === event.clientX && start.clientY === event.clientY) {
				const pointer = coords(ed, event);
				for (const el of elementsAt(ed, pointer.x, pointer.y)) ed.pendingErasure.add(el.id);
			}
			erase(ed);
		},
	};
}

function erase(ed: Editor): void {
	const pending = ed.pendingErasure;
	let changed = false;
	const elements = ed.scene.getElementsIncludingDeleted().map((el: El) => {
		if (pending.has(el.id) || (el.frameId && pending.has(el.frameId)) || (el.containerId && pending.has(el.containerId))) {
			changed = true;
			return ed.e.newElementWith(el, { isDeleted: true });
		}
		return el;
	});
	ed.pendingErasure = new Set();
	if (!changed) return;
	ed.scene.replaceAllElements(elements);
	ed.store.scheduleAction(ed.e.CaptureUpdateAction.IMMEDIATELY);
}

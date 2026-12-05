// The lasso tool: LassoTrail's path, from the press to the release, selects what it encloses or crosses as it is drawn. A press on the
// selection (an element of it, or within its bounds) moves it as the selection tool would. The trail itself is drawn by appending a
// path to the page's SVG layer, which a part may not do: it is left undrawn (the trail is given no container).
import { selectionDown } from './selection.ts';
import { elementAt, type Editor, type Press, type Session } from './state.ts';

export function lassoDown(ed: Editor, event: PointerEvent, press: Press): Session {
	const { e } = ed;
	const trail = ed.host.lassoTrail;
	const hit = elementAt(ed, press.origin.x, press.origin.y);
	const hitSelected = hit !== null && ed.state.selectedElementIds[hit.id] === true;
	const force = event.altKey && event[e.KEYS.CTRL_OR_CMD as 'metaKey'];
	if (!force && (press.hit.hasHitCommonBoundingBoxOfSelectedElements || hitSelected)) return selectionDown(ed, event, press);
	if (!trail.hasCurrentTrail) trail.startPath(press.origin.x, press.origin.y, event.shiftKey);
	// After a lasso selection a desktop drag waits for the next press.
	press.drag.blockDragging = ed.host.editorInterface.formFactor === 'desktop';
	return {
		move(ev, pointer) {
			trail.addPointToPath(pointer.x, pointer.y, ev.shiftKey);
		},
		up() {
			trail.endPath();
		},
	};
}

// AppPan's drag: the hand tool, the wheel button and the secondary button move the view, throttled to a frame as upstream does.
// A secondary-button press is a pan only once it travels past the threshold; released before that, it is a right-click.
import { openContextMenu } from './context-menu.ts';
import { applyForTool, setCursor } from './cursor.ts';
import { setState, type Editor } from './state.ts';

const SECONDARY_BUTTON_PAN_THRESHOLD = 5;
const SECONDARY = 2;

let secondary: { engaged: boolean; nativeMenuSeen: boolean } | null = null;
let suppressNextContextMenu = false;

/** AppPan.consumesContextMenuEvent: a contextmenu that came with a secondary press (the session decides on release) or after a drag opens nothing. */
export function consumesContextMenuEvent(): boolean {
	if (secondary) {
		secondary.nativeMenuSeen = true;
		return true;
	}
	if (suppressNextContextMenu) {
		suppressNextContextMenu = false;
		return true;
	}
	return false;
}

/** AppPan.start's condition: the wheel or secondary button, the main one with Space held, or the hand tool, with one pointer down. */
export const startsPan = (ed: Editor, event: PointerEvent): boolean => ed.gesture.pointers.size <= 1 && (event.button === 1 || event.button === SECONDARY || (event.button === 0 && ed.spaceHeld === true) || ed.state.activeTool.type === 'hand');

export function panStart(ed: Editor, event: PointerEvent): void {
	const { e } = ed;
	suppressNextContextMenu = false;
	secondary = event.button === SECONDARY ? { engaged: false, nativeMenuSeen: false } : null;
	ed.container.focus();
	if (!ed.state.editingTextElement) event.preventDefault();
	if (!secondary) setCursor(ed, e.CURSOR_TYPE.GRABBING);
	ed.panning = true;
	const startX = event.clientX;
	const startY = event.clientY;
	let lastX = startX;
	let lastY = startY;
	const move = e.throttleRAF((ev: PointerEvent) => {
		if (secondary && !secondary.engaged) {
			if (Math.hypot(ev.clientX - startX, ev.clientY - startY) <= SECONDARY_BUTTON_PAN_THRESHOLD) return;
			secondary.engaged = true;
			setCursor(ed, e.CURSOR_TYPE.GRABBING);
			lastX = ev.clientX;
			lastY = ev.clientY;
			return;
		}
		const dx = lastX - ev.clientX;
		const dy = lastY - ev.clientY;
		lastX = ev.clientX;
		lastY = ev.clientY;
		setState(ed, { scrollX: ed.state.scrollX - dx / ed.state.zoom.value, scrollY: ed.state.scrollY - dy / ed.state.zoom.value });
		ed.repaint();
	});
	const up = (ev: PointerEvent) => {
		const session = secondary;
		secondary = null;
		if (session?.engaged && !session.nativeMenuSeen) suppressNextContextMenu = true;
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		move.flush();
		ed.panning = false;
		setState(ed, { cursorButton: 'up' });
		applyForTool(ed);
		ed.toolChanged();
		if (session && !session.engaged && session.nativeMenuSeen) openContextMenu(ed, ev);
	};
	window.addEventListener('pointermove', move, { passive: true });
	window.addEventListener('pointerup', up);
}

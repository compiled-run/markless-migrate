// The hand tool: AppPan.start's drag, the view scrolled by the pointer's movement, throttled to a frame as upstream does.
import { applyForTool, setCursor } from './cursor.ts';
import { setState, type Editor } from './state.ts';

export function panStart(ed: Editor, event: PointerEvent): void {
	const { e } = ed;
	setCursor(ed, e.CURSOR_TYPE.GRABBING);
	ed.panning = true;
	let lastX = event.clientX;
	let lastY = event.clientY;
	const move = e.throttleRAF((ev: PointerEvent) => {
		const dx = lastX - ev.clientX;
		const dy = lastY - ev.clientY;
		lastX = ev.clientX;
		lastY = ev.clientY;
		setState(ed, { scrollX: ed.state.scrollX - dx / ed.state.zoom.value, scrollY: ed.state.scrollY - dy / ed.state.zoom.value });
		ed.repaint();
	});
	const up = () => {
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		move.flush();
		ed.panning = false;
		setState(ed, { cursorButton: 'up' });
		applyForTool(ed);
		ed.toolChanged();
	};
	window.addEventListener('pointermove', move, { passive: true });
	window.addEventListener('pointerup', up);
}

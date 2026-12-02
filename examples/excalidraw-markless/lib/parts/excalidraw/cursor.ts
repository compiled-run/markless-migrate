// AppCursor for the tools this editor has: applyForTool with its memo, set, and applyEraser's drawn circle as the eraser's cursor.
import type { Editor } from './state.ts';

const SIZE = 20;
const eraserCursors = new Map<string, string>();

/** applyEraser: a 20 px circle, white with a black ring (inverted in the dark theme), its middle the hotspot. */
function eraserCursor(ed: Editor): string {
	const { theme } = ed.state;
	let url = eraserCursors.get(theme);
	if (!url) {
		const canvas = document.createElement('canvas');
		canvas.width = SIZE;
		canvas.height = SIZE;
		const context = canvas.getContext('2d')!;
		const dark = theme === ed.e.THEME.DARK;
		context.lineWidth = 1;
		context.beginPath();
		context.arc(SIZE / 2, SIZE / 2, 5, 0, 2 * Math.PI);
		context.fillStyle = dark ? '#000' : '#fff';
		context.fill();
		context.strokeStyle = dark ? '#fff' : '#000';
		context.stroke();
		url = canvas.toDataURL(ed.e.MIME_TYPES.svg);
		eraserCursors.set(theme, url);
	}
	return `url(${url}) ${SIZE / 2} ${SIZE / 2}, auto`;
}

function toolCursor(ed: Editor): string {
	const { type } = ed.state.activeTool;
	const { CURSOR_TYPE } = ed.e;
	if (type === 'selection') return '';
	if (type === 'hand') return CURSOR_TYPE.GRAB;
	if (type === 'eraser') return eraserCursor(ed);
	return CURSOR_TYPE.CROSSHAIR;
}

const applied = new WeakMap<Editor, string>();
const written = new WeakMap<Editor, string>();

function write(ed: Editor, cursor: string): void {
	ed.interactive.style.cursor = cursor;
	written.set(ed, ed.interactive.style.cursor);
}

/** The cursor last applied, written again where the page's markup put back the cursor it captured with a tool's state. */
export function keepCursor(ed: Editor): void {
	const cursor = written.get(ed);
	if (cursor !== undefined && ed.interactive.style.cursor !== cursor) ed.interactive.style.cursor = cursor;
}

/** AppCursor.set: a hover or interaction cursor, after which the next applyForTool applies the tool's again. */
export function setCursor(ed: Editor, cursor: string): void {
	applied.delete(ed);
	write(ed, cursor);
}

const toolKey = (ed: Editor) => (ed.state.activeTool.type === 'eraser' ? `eraser:${ed.state.theme}` : ed.state.activeTool.type);

/** AppCursor.applyForTool: the active tool's cursor, unless it is the one already applied (the eraser's also follows the theme). */
export function applyForTool(ed: Editor): void {
	const key = toolKey(ed);
	if (applied.get(ed) === key) return;
	write(ed, toolCursor(ed));
	applied.set(ed, key);
}

const followed = new WeakMap<Editor, string>();

/** The cursor of a newly chosen tool (setActiveTool, a revert to selection, the eraser in a new theme); other updates leave the cursor alone. */
export function followTool(ed: Editor): void {
	const key = toolKey(ed);
	if (followed.get(ed) === key) return;
	followed.set(ed, key);
	applied.delete(ed);
	applyForTool(ed);
}

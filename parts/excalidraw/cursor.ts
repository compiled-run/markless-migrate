// AppCursor for the tools this editor has: applyForTool with its memo, set, and applyEraser's drawn circle as the eraser's cursor.
import { bucketFillColor } from './bucket-fill.ts';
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

// AppCursor's createBucketFillCursorDataURL: the bucket icon's paths (icons.tsx bucketFillIconSvgPaths), the first two filled with the color.
const BUCKET_PATHS: readonly string[] = [
	'M5 16l1.465 1.638a2 2 0 1 1 -3.015 .099l1.55 -1.737z',
	'M13.737 9.737c2.299 -2.3 3.23 -5.095 2.081 -6.245c-1.15 -1.15 -3.945 -.217 -6.244 2.082c-2.3 2.299 -3.231 5.095 -2.082 6.244c1.15 1.15 3.946 .218 6.245 -2.081z',
	'M7.492 11.818c.362 .362 .768 .676 1.208 .934l6.895 4.047c1.078 .557 2.255 -.075 3.692 -1.512c1.437 -1.437 2.07 -2.614 1.512 -3.692c-.372 -.718 -1.72 -3.017 -4.047 -6.895a6.015 6.015 0 0 0 -.934 -1.208',
];

function bucketCursor(ed: Editor, color: string): string {
	const paths = BUCKET_PATHS.map((path, index) => `<path d="${path}" ${index < 2 ? `fill="${color}"` : ''} />`).join('');
	return `data:${ed.e.MIME_TYPES.svg},${encodeURIComponent(`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" fill="#fff" stroke-width="5">${paths}</g><g stroke="#1b1b1f" stroke-width="1.25">${paths}</g></svg>`)}`;
}

function toolCursor(ed: Editor): string {
	const { type } = ed.state.activeTool;
	const { CURSOR_TYPE } = ed.e;
	if (type === 'selection') return '';
	if (type === 'hand') return CURSOR_TYPE.GRAB;
	if (type === 'eraser') return eraserCursor(ed);
	// The hotspot is the middle of the paint droplet.
	if (type === 'bucketfill') return `url(${bucketCursor(ed, bucketFillColor(ed, ed.state.currentItemBackgroundColor, ed.state.theme))}) 5 18, auto`;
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

const toolKey = (ed: Editor) => {
	const { type } = ed.state.activeTool;
	if (type === 'eraser') return `eraser:${ed.state.theme}`;
	// The bucket's cursor carries the fill color (componentDidUpdate applies it again when the color changes).
	if (type === 'bucketfill') return `bucketfill:${bucketFillColor(ed, ed.state.currentItemBackgroundColor, ed.state.theme)}`;
	return type;
};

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

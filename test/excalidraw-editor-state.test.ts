import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyForTool, followTool, setCursor } from '../parts/excalidraw/cursor.ts';
import { hintParts, showHint } from '../parts/excalidraw/hints.ts';
import type { Editor } from '../parts/excalidraw/state.ts';
import { restoreSaved, writeSaved } from '../parts/excalidraw/storage.ts';
import { isThemeKey, showTheme, toggleTheme } from '../parts/excalidraw/theme.ts';
import { showZoom, zoom, zoomForKey } from '../parts/excalidraw/viewport.ts';

// The editor's state the page shows and keeps: local storage, the hint line, zoom, theme and cursor, with an engine reduced to what
// these modules call and a page reduced to the nodes they touch.
class MemoryStorage {
	readonly items = new Map<string, string>();
	getItem(key: string) {
		return this.items.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.items.set(key, String(value));
	}
}
const storage = new MemoryStorage();
Object.assign(globalThis, { localStorage: storage });

const KEYS = { LOCAL_STORAGE_ELEMENTS: 'excalidraw', LOCAL_STORAGE_APP_STATE: 'excalidraw-state', LOCAL_STORAGE_THEME: 'excalidraw-theme', VERSION_DATA_STATE: 'version-dataState', VERSION_FILES: 'version-files' };
const DEFAULTS = { theme: 'light', zoom: { value: 1 }, scrollX: 0, scrollY: 0, preferredSelectionTool: { type: 'selection', initialized: false }, activeTool: { type: 'selection' }, openSidebar: null, name: null };
const STORED = new Set(['theme', 'zoom', 'scrollX', 'scrollY', 'openSidebar', 'name', 'activeTool', 'preferredSelectionTool']);

function engine() {
	const calls: string[] = [];
	return {
		calls,
		STORAGE_KEYS: KEYS,
		THEME: { LIGHT: 'light', DARK: 'dark' },
		KEYS: { CTRL_OR_CMD: 'metaKey' },
		CODES: { EQUAL: 'Equal', NUM_ADD: 'NumpadAdd', MINUS: 'Minus', NUM_SUBTRACT: 'NumpadSubtract', ZERO: 'Digit0', NUM_ZERO: 'Numpad0', D: 'KeyD' },
		DEFAULT_SIDEBAR: { name: 'default' },
		CANVAS_SEARCH_TAB: 'search',
		ZOOM_STEP: 0.1,
		CURSOR_TYPE: { GRAB: 'grab', CROSSHAIR: 'crosshair' },
		CaptureUpdateAction: { EVENTUALLY: 'EVENTUALLY' },
		getDefaultAppState: () => structuredClone(DEFAULTS),
		clearAppStateForLocalStorage: (state: Record<string, unknown>) => Object.fromEntries(Object.entries(state).filter(([k]) => STORED.has(k))),
		restoreAppState: (state: Record<string, unknown> | null) => ({ ...structuredClone(DEFAULTS), ...(state ?? {}) }),
		restoreElements: (elements: { isDeleted?: boolean }[]) => elements.filter((el) => !el.isDeleted),
		getNonDeletedElements: (elements: { isDeleted?: boolean }[]) => elements.filter((el) => !el.isDeleted),
		updateBrowserStateVersion: (key: string) => void calls.push(key),
		getNormalizedZoom: (z: number) => Math.round(Math.max(0.1, z) * 10) / 10,
		getViewportForZoomWithScrollConstraints: ({ viewportX, viewportY, nextZoom }: { viewportX: number; viewportY: number; nextZoom: number }) => ({ zoom: { value: nextZoom }, scrollX: viewportX, scrollY: viewportY }),
		t: (key: string) => ({ 'labels.zoom': 'Zoom' })[key] ?? key,
	};
}

function editor(state: Record<string, unknown> = {}) {
	const e = engine();
	const classes = new Set<string>();
	const copyClasses = new Set<string>();
	const ancestorCopy = { classList: { toggle: (c: string, on: boolean) => void (on ? copyClasses.add(c) : copyClasses.delete(c)) } };
	const trigger = { attrs: new Map<string, string>(), firstChild: { nodeType: 3, data: '100%' }, setAttribute(n: string, v: string) { this.attrs.set(n, v); } };
	const scheduled: string[] = [];
	const ed = {
		e,
		state: { ...structuredClone(DEFAULTS), width: 1000, height: 800, offsetLeft: 0, offsetTop: 0, ...state },
		container: {
			classList: { toggle: (c: string, on: boolean) => void (on ? classes.add(c) : classes.delete(c)) },
			querySelector: () => trigger,
			ownerDocument: { querySelectorAll: (selector: string) => (selector === '[data-mm-ancestor].excalidraw' ? [ancestorCopy] : []) },
		},
		interactive: { style: { cursor: '' } },
		store: { scheduleAction: (a: string) => void scheduled.push(a) },
		host: {} as Record<string, unknown>,
		toolChanged() {},
		repaint() {},
	};
	ed.host.setState = (next: object) => Object.assign(ed.state, next);
	return { ed: ed as unknown as Editor & typeof ed, classes, copyClasses, trigger, scheduled };
}

test('the hint is split as HintViewer splits it: text and the keys between <kbd> tags, two hints joined without their full stops', () => {
	assert.deepEqual(hintParts('To move canvas, hold <kbd>Scroll wheel</kbd> or <kbd>Space</kbd> while dragging'), ['To move canvas, hold ', 'Scroll wheel', ' or ', 'Space', ' while dragging']);
	assert.deepEqual(hintParts(['<kbd>Enter</kbd> to add text.', '<kbd>Cmd + ↑↓</kbd> to create a flowchart']), ['', 'Enter', ' to add text, ', 'Cmd + ↑↓', ' to create a flowchart']);
	assert.deepEqual(hintParts('Click and drag'), ['Click and drag']);
});

test("a hint is written into the line's captured text and keys; spare keys are hidden, extra keys stay text, and no hint hides the line", () => {
	const text = (data: string) => ({ nodeType: 3, data });
	const key = (data: string) => ({ nodeType: 1, style: { display: '' }, firstChild: text(data) });
	const nodes = [text('To move canvas, hold '), key('Scroll wheel'), text(' or '), key('Space'), text(' while dragging')];
	const line = { style: { display: '' }, firstElementChild: { childNodes: nodes }, closest: () => null };
	const shown = () => nodes.map((n) => ('firstChild' in n ? (n.style.display === 'none' ? '' : `[${n.firstChild.data}]`) : n.data)).join('');
	const { ed } = editor();
	Object.assign(ed.container, { querySelector: () => line, querySelectorAll: () => [line] });
	Object.assign(ed, { scene: { getSelectedElements: () => [] } });
	Object.assign(ed.e, { getShortcutKey: (k: string) => k, t: (k: string, r: Record<string, string> = {}) => `${k}${Object.values(r).join('')}` });
	ed.state.activeTool = { type: 'eraser' };
	showHint(ed);
	assert.equal(shown(), 'hints.eraserRevert[Alt]');
	ed.state.activeTool = { type: 'line' };
	ed.state.multiElement = {};
	showHint(ed);
	assert.equal(shown(), 'hints.linearElementMulti[Escape][Enter]');
	ed.state.multiElement = null;
	showHint(ed);
	assert.equal(shown(), 'hints.linearElement');
	ed.state.activeTool = { type: 'selection' };
	ed.state.editingTextElement = { containerId: null };
	showHint(ed);
	assert.equal(shown(), 'hints.text_editing[Escape][CtrlOrCmd + Enter], hints.toggleTextAutoResizeAlt + W', 'a third key stays in the last text');
	ed.state.editingTextElement = null;
	ed.state.activeTool = { type: 'rectangle' };
	showHint(ed);
	assert.equal(line.style.display, 'none');
});

test('local storage holds what LocalData saves (non-deleted elements, the browser part of the state, both versions) and a reload restores it', () => {
	storage.items.clear();
	const { ed } = editor({ scrollX: 40, zoom: { value: 1.5 }, openSidebar: { name: 'default', tab: 'search' }, width: 1280 });
	writeSaved(ed, [{ id: 'a' }, { id: 'b', isDeleted: true }], ed.state, storage as unknown as Storage);
	assert.equal(storage.getItem('excalidraw'), '[{"id":"a"}]');
	const saved = JSON.parse(storage.getItem('excalidraw-state')!);
	assert.equal(saved.width, undefined, 'only the keys kept in the browser are stored');
	assert.equal(saved.openSidebar, null, 'the canvas search tab is not kept open across a reload');
	assert.deepEqual(ed.e.calls, ['version-dataState', 'version-files']);
	storage.setItem('excalidraw-theme', 'dark');
	const restored = restoreSaved(ed, storage as unknown as Storage);
	assert.deepEqual(restored.elements, [{ id: 'a' }]);
	assert.equal(restored.appState.scrollX, 40);
	assert.deepEqual(restored.appState.zoom, { value: 1.5 });
	assert.equal(restored.appState.theme, 'dark', 'the app theme wins over the stored editor state');
	assert.deepEqual(restored.appState.preferredSelectionTool, { type: 'selection', initialized: true });
	assert.equal(restored.appState.isLoading, false);
});

test('a reload with nothing or broken data stored starts from an empty scene and the default state', () => {
	storage.items.clear();
	storage.setItem('excalidraw', '{not json');
	const { ed } = editor();
	const restored = restoreSaved(ed, storage as unknown as Storage);
	assert.deepEqual(restored.elements, []);
	assert.equal(restored.appState.theme, 'light');
});

test('the zoom keys are the zoom actions\' (Cmd/Ctrl or Shift with plus, minus or zero); a step zooms around the canvas middle and shows the percentage', () => {
	const { ed, trigger, scheduled } = editor();
	const key = (code: string, mods: Partial<KeyboardEvent> = {}) => zoomForKey(ed, { code, metaKey: false, shiftKey: false, ...mods } as KeyboardEvent);
	assert.deepEqual([key('Equal', { metaKey: true }), key('NumpadAdd', { shiftKey: true }), key('Minus', { metaKey: true }), key('Digit0', { shiftKey: true }), key('Equal')], ['in', 'in', 'out', 'reset', undefined]);
	zoom(ed, 'in');
	assert.deepEqual(ed.state.zoom, { value: 1.1 });
	assert.deepEqual([ed.state.scrollX, ed.state.scrollY], [500, 400]);
	assert.deepEqual(scheduled, ['EVENTUALLY']);
	showZoom(ed);
	assert.equal(trigger.firstChild.data, '110%');
	assert.equal(trigger.attrs.get('aria-label'), 'Zoom: 110%');
	zoom(ed, 'reset');
	assert.deepEqual(ed.state.zoom, { value: 1 });
});

test('Alt+Shift+D toggles the theme, stores it as the app theme and sets the editor class, on the copies of the root too', () => {
	storage.items.clear();
	const { ed, classes, copyClasses } = editor();
	assert.equal(isThemeKey(ed, { altKey: true, shiftKey: true, metaKey: false, code: 'KeyD' } as KeyboardEvent), true);
	assert.equal(isThemeKey(ed, { altKey: true, shiftKey: true, metaKey: true, code: 'KeyD' } as KeyboardEvent), false);
	toggleTheme(ed);
	showTheme(ed);
	assert.equal(ed.state.theme, 'dark');
	assert.equal(storage.getItem('excalidraw-theme'), 'dark');
	assert.ok(classes.has('theme--dark'));
	assert.ok(copyClasses.has('theme--dark'), 'a layer written inside a copy of the root is themed alike');
	toggleTheme(ed);
	showTheme(ed);
	assert.ok(!classes.has('theme--dark'));
	assert.ok(!copyClasses.has('theme--dark'));
});

test("the tool's cursor is applied once per tool, until a hover cursor replaces it", () => {
	const { ed } = editor({ activeTool: { type: 'rectangle' } });
	applyForTool(ed);
	assert.equal(ed.interactive.style.cursor, 'crosshair');
	ed.interactive.style.cursor = 'move';
	applyForTool(ed);
	assert.equal(ed.interactive.style.cursor, 'move', 'the same tool again: the cursor is left as it is');
	setCursor(ed, 'move');
	applyForTool(ed);
	assert.equal(ed.interactive.style.cursor, 'crosshair');
	ed.state.activeTool = { type: 'hand' };
	applyForTool(ed);
	assert.equal(ed.interactive.style.cursor, 'grab');
});

test('a state update that keeps the tool leaves a hover cursor alone; choosing another tool applies its cursor', () => {
	const { ed } = editor({ activeTool: { type: 'selection' } });
	followTool(ed);
	setCursor(ed, 'move');
	followTool(ed);
	assert.equal(ed.interactive.style.cursor, 'move');
	ed.state.activeTool = { type: 'rectangle' };
	followTool(ed);
	assert.equal(ed.interactive.style.cursor, 'crosshair');
});

test("updateDOMRect: a resize that leaves the editor's box as it was sets no state, so no onChange and no save follow", async () => {
	const { layout } = await import('../parts/excalidraw/render.ts');
	const canvas = () => ({ style: {} as Record<string, string>, width: 0, height: 0 }) as unknown as HTMLCanvasElement;
	Object.assign(globalThis, { window: { devicePixelRatio: 1 } });
	const box = { width: 800, height: 600, left: 0, top: 0 };
	const ed = { container: { getBoundingClientRect: () => box }, canvas: canvas(), interactive: canvas(), state: { width: 800, height: 600, offsetLeft: 0, offsetTop: 0 } } as unknown as Editor;
	const before = ed.state;
	layout(ed);
	assert.equal(ed.state, before, 'the same box: the state is the same object');
	box.width = 900;
	layout(ed);
	assert.notEqual(ed.state, before);
	assert.equal(ed.state.width, 900);
});

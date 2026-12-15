import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hoversCanvas, suggestOutlineOnHover } from '../parts/excalidraw/editor.ts';
import { drawShapeDown } from '../parts/excalidraw/drawshape.ts';
import { hitsCommonBounds, proportionalByDefault } from '../parts/excalidraw/selection.ts';
import type { Editor } from '../parts/excalidraw/state.ts';
import { setActiveTool, showTool, toggleLock, toolForKey } from '../parts/excalidraw/toolbar.ts';

// Excalidraw's editor part: the glue between the page and the engine, with an engine that does what appState.ts's
// updateActiveTool and selection.ts's makeNextSelectedElementIds do, and a page reduced to the elements the part touches.
// The page here is plain objects, so nothing Markless renders is observed: a state the part waits on stays unrendered.
class NoMutations { observe(): void {} disconnect(): void {} }
Object.assign(globalThis, { requestAnimationFrame: () => 0, MutationObserver: NoMutations });
const engine = {
	updateActiveTool: (state: { activeTool: object }, tool: object) => ({ ...state.activeTool, lastActiveTool: null, locked: false, ...tool }),
	makeNextSelectedElementIds: (ids: object) => ids,
	getCommonBounds: (els: { x: number; y: number; width: number; height: number }[]) => [Math.min(...els.map((e) => e.x)), Math.min(...els.map((e) => e.y)), Math.max(...els.map((e) => e.x + e.width)), Math.max(...els.map((e) => e.y + e.height))],
	CURSOR_TYPE: { GRAB: 'grab', CROSSHAIR: 'crosshair' },
	DEFAULT_COLLISION_THRESHOLD: 10,
	DEFAULT_TRANSFORM_HANDLE_SPACING: 2,
};

interface Fake {
	attrs: Map<string, string>;
	classes: Set<string>;
	style: { display: string };
	icon?: Fake;
	sets: boolean[];
	dispatchEvent(event: Event): boolean;
	getAttribute(n: string): string | null;
	setAttribute(n: string, v: string): void;
	toggleAttribute(n: string, on: boolean): void;
	removeAttribute(n: string): void;
	querySelector(s: string): Fake | null;
	closest(s: string): Fake | null;
	classList: { toggle(c: string, on: boolean): void };
}

function element(attrs: Record<string, string>, hidden = false, icon?: Fake): Fake {
	const classes = new Set<string>();
	return { attrs: new Map(Object.entries(attrs)), classes, icon, sets: [], dispatchEvent(event) { if (event.type === 'mmset') this.sets.push((event as CustomEvent<boolean>).detail); return true; }, style: { display: hidden ? 'none' : '' }, getAttribute(n) { return this.attrs.get(n) ?? null; }, setAttribute(n, v) { this.attrs.set(n, v); }, toggleAttribute(n, on) { if (on) this.attrs.set(n, ''); else this.attrs.delete(n); }, removeAttribute(n) { this.attrs.delete(n); }, querySelector() { return this.icon ?? null; }, closest() { return null; }, classList: { toggle: (c, on) => void (on ? classes.add(c) : classes.delete(c)) } };
}

function editorWith(elements: number) {
	const buttons = ['lock', 'hand', 'selection', 'rectangle', 'eraser'].map((t) => element({ 'data-testid': `toolbar-${t}`, 'aria-pressed': 'false' }));
	const welcome = [element({ class: 'welcome-screen-center' })];
	const history = ['undo', 'redo'].map((n) => element({ 'data-testid': `button-${n}`, disabled: '' }, false, element({ class: 'ToolIcon__icon', 'aria-disabled': 'true' })));
	let paints = 0;
	const ed = {
		shown: new Set<string>(), shownVariant: new Map<string, string | undefined>(),
		container: { dispatchEvent: () => true, querySelectorAll: (s: string) => (s.includes('button-undo') || s.includes('button-redo') ? history.filter((b) => s.includes(b.getAttribute('data-testid')!)) : s.startsWith('button') ? buttons : welcome), querySelector: (s: string) => history.find((b) => s.includes(b.getAttribute('data-testid')!)) },
		interactive: { style: { cursor: '' } },
		e: engine,
		scene: { getElementsIncludingDeleted: () => Array.from({ length: elements }) },
		state: { activeTool: { type: 'selection', locked: false, lastActiveTool: null }, preferredSelectionTool: { type: 'selection', initialized: true }, showWelcomeScreen: true, isLoading: false, zenModeEnabled: false, selectedElementIds: { a: true }, selectedLinearElement: null },
		history: { isUndoStackEmpty: elements === 0, isRedoStackEmpty: true },
		store: { scheduleCapture() {} },
		toolChanged: () => showTool(ed as unknown as Editor),
		repaint: () => void paints++,
	};
	return { ed: ed as unknown as Editor & typeof ed, buttons, welcome, history, paints: () => paints };
}

const pressed = (buttons: ReturnType<typeof element>[]) => buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-testid'));

test("each tool's letter and number choose it as Tools.tsx binds them; a modifier or an unbound key chooses nothing", () => {
	const key = (k: string, mods: Partial<KeyboardEvent> = {}) => toolForKey({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
	assert.deepEqual(['v', '1', 'R', '2', 'd', '3', 'o', '4', 'a', '5', 'l', '6', 'p', 'x', '7', 't', '8', 'e', '0', 'h'].map((k) => key(k)), ['selection', 'selection', 'rectangle', 'rectangle', 'diamond', 'diamond', 'ellipse', 'ellipse', 'arrow', 'arrow', 'line', 'line', 'freedraw', 'freedraw', 'freedraw', 'text', 'text', 'eraser', 'eraser', 'hand']);
	assert.equal(key('r', { metaKey: true }), undefined);
	assert.equal(key('r', { shiftKey: true }), undefined);
	assert.equal(key('z'), undefined);
});

test('choosing a tool presses its button only, sets the cursor, clears the selection and hides the welcome screen (once the pass has sent its states)', async () => {
	const { ed, buttons, welcome } = editorWith(0);
	showTool(ed);
	assert.equal(welcome[0]!.style.display, '');
	setActiveTool(ed, 'rectangle');
	assert.deepEqual(pressed(buttons), ['toolbar-rectangle']);
	assert.deepEqual([buttons[2]!.sets, buttons[3]!.sets, buttons[4]!.sets], [[true, false], [true], []], "the page's Markless state is told of each button that changes");
	assert.ok(buttons[3]!.classes.has('ToolIcon--checked'));
	assert.equal(ed.interactive.style.cursor, 'crosshair');
	assert.deepEqual(ed.state.selectedElementIds, {});
	await Promise.resolve();
	assert.equal(welcome[0]!.style.display, 'none');
	setActiveTool(ed, 'selection');
	assert.equal(welcome[0]!.style.display, '', 'nothing drawn yet: the welcome screen comes back with the selection tool');
	assert.equal(ed.interactive.style.cursor, '');
});

test('a toggle tool chosen again by its key goes back to the tool before it; the lock keeps a tool and unlocking returns to selection', () => {
	const { ed, buttons } = editorWith(1);
	setActiveTool(ed, 'rectangle');
	setActiveTool(ed, 'hand', true);
	assert.equal(ed.state.activeTool.type, 'hand');
	assert.equal(ed.interactive.style.cursor, 'grab');
	setActiveTool(ed, 'hand', true);
	assert.equal(ed.state.activeTool.type, 'rectangle');
	toggleLock(ed);
	assert.deepEqual(pressed(buttons), ['toolbar-lock', 'toolbar-rectangle']);
	toggleLock(ed);
	assert.equal(ed.state.activeTool.type, 'selection');
	assert.deepEqual(pressed(buttons), ['toolbar-selection']);
});

test('the undo and redo buttons are enabled, and look it, exactly when their history stacks hold an entry', () => {
	const { ed, history } = editorWith(1);
	showTool(ed);
	assert.deepEqual(history.map((b) => b.attrs.has('disabled')), [false, true]);
	assert.deepEqual(history.map((b) => b.icon!.getAttribute('aria-disabled')), ['false', 'true'], "the icon's aria-disabled carries the disabled look");
});

test('a press within the padded common bounds of a multiple selection hits it; a lone element has no common bounds', () => {
	const { ed } = editorWith(2);
	const box = [{ x: 100, y: 100, width: 50, height: 50 }, { x: 200, y: 200, width: 50, height: 50 }];
	Object.assign(ed.state, { zoom: { value: 1 } });
	assert.equal(hitsCommonBounds(ed, { x: 180, y: 180 }, box), true);
	assert.equal(hitsCommonBounds(ed, { x: 87, y: 100 }, box), true);
	assert.equal(hitsCommonBounds(ed, { x: 85, y: 100 }, box), false);
	assert.equal(hitsCommonBounds(ed, { x: 120, y: 120 }, box.slice(0, 1)), false);
});

test('a declared state with variants shows one at a time: each change is one mmstate event naming the variant, a repeat sends none', async () => {
	const { showDeclared } = await import('../parts/excalidraw/state.ts');
	const { ed } = editorWith(1);
	const sent: unknown[] = [];
	(ed.container as { dispatchEvent: (event: Event) => boolean }).dispatchEvent = (event) => (sent.push((event as CustomEvent).detail), true);
	showDeclared(ed, 'menu', true);
	showDeclared(ed, 'menu', true, 'arrow');
	showDeclared(ed, 'menu', true, 'arrow');
	showDeclared(ed, 'menu', false);
	showDeclared(ed, 'menu', false);
	assert.deepEqual(sent, [{ name: 'menu', on: true }, { name: 'menu', on: true, variant: 'arrow' }, { name: 'menu', on: false }]);
	assert.equal(ed.shownVariant.has('menu'), false);
});

test("handleCanvasPointerMove runs for a move over the canvas with a button held that was pressed elsewhere (the arrow tool's outline shows); the editor's own press keeps its moves", () => {
	const move = (buttons: number) => ({ buttons }) as PointerEvent;
	const ed = { endSession: undefined } as unknown as Editor;
	assert.equal(hoversCanvas(ed, move(0)), true);
	assert.equal(hoversCanvas(ed, move(1)), true, 'pressed on the panel, moved onto the canvas');
	(ed as { endSession?: unknown }).endSession = () => {};
	assert.equal(hoversCanvas(ed, move(1)), false, 'a press on the canvas: its session has the moves');
});

test("handleCanvasPointerMove's arrow hover: a pointer on a shape's outline, outside it, suggests that shape even with binding turned off (Cmd held); inside it, or while drawing, nothing changes", () => {
	const rect = { id: 'r' };
	let inside = false;
	const ed = {
		state: { activeTool: { type: 'arrow' }, newElement: null, isBindingEnabled: false, suggestedBinding: null as unknown, currentItemArrowType: 'round', zoom: { value: 1 } },
		host: { lastPointerMoveCoords: { x: 400, y: 390 } },
		scene: { getNonDeletedElements: () => [rect], getNonDeletedElementsMap: () => new Map([['r', rect]]) },
		e: { ARROW_TYPE: { elbow: 'elbow' }, pointFrom: (x: number, y: number) => [x, y], getHoveredElementForBinding: () => rect, isPointInElement: () => inside, getSnapOutlineMidPoint: () => [400, 390] },
		repaint() {},
	} as unknown as Editor;
	suggestOutlineOnHover(ed);
	assert.deepEqual(ed.state.suggestedBinding, { element: rect, midPoint: [400, 390] });
	(ed.state as { suggestedBinding: unknown }).suggestedBinding = null;
	inside = true;
	suggestOutlineOnHover(ed);
	assert.equal(ed.state.suggestedBinding, null, 'inside the shape: left as it was');
	inside = false;
	(ed.state as { newElement: unknown }).newElement = { id: 'a' };
	suggestOutlineOnHover(ed);
	assert.equal(ed.state.suggestedBinding, null, 'drawing out an arrow: left as it was');
});

test("the autoshape release: onPointerUpFromPointerDownHandler normalizes the preview in newElement and updates the scene before actionFinalize (the scene's update draws its random number first)", () => {
	const calls: string[] = [];
	const preview = { id: 'preview', width: -10, height: 5 };
	const trail = { startPath() {}, addPointToPath() {}, endPath() {}, clearTrails() {}, getCurrentPoints: () => [], start() {} };
	const ed = {
		state: { newElement: preview },
		host: { drawShape: { trail } },
		scene: {
			mutateElement: (el: unknown, update: unknown, options: unknown) => calls.push(`mutate ${(el as { id: string }).id} ${JSON.stringify(update)} ${JSON.stringify(options)}`),
			triggerUpdate: () => calls.push('triggerUpdate'),
		},
		e: { getNormalizedDimensions: (el: { width: number; height: number }) => ({ width: Math.abs(el.width), height: Math.abs(el.height) }) },
	} as unknown as Editor;
	const session = drawShapeDown(ed, { lastCoords: { x: 0, y: 0 } } as never, () => calls.push('finalize'));
	session.up!({} as PointerEvent);
	assert.deepEqual(calls, ['mutate preview {"width":10,"height":5} {"informMutation":false,"isDragging":false}', 'triggerUpdate', 'finalize']);
});

test("a resize is proportional by default with an image in the selection, or a sticky note's corner; Shift frees them", () => {
	const e = { isImageElement: (el: { type: string }) => el.type === 'image', isStickyNoteElement: (el: { type: string }) => el.type === 'stickynote' };
	const of = (...types: string[]) => types.map((type) => ({ type }));
	assert.equal(proportionalByDefault(e as never, of('image') as never, 'se'), true);
	assert.equal(proportionalByDefault(e as never, of('rectangle', 'image') as never, 'e'), true, 'any image in the selection');
	assert.equal(proportionalByDefault(e as never, of('stickynote') as never, 'nw'), true);
	assert.equal(proportionalByDefault(e as never, of('stickynote') as never, 'n'), false, "a note's edge is free");
	assert.equal(proportionalByDefault(e as never, of('rectangle') as never, 'se'), false);
});

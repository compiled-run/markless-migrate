import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { openContextMenu } from '../parts/excalidraw/context-menu.ts';
import { showExport } from '../parts/excalidraw/files.ts';
import { showDeclared, type Editor } from '../parts/excalidraw/state.ts';
import { showWelcome, welcomeBeforeStart } from '../parts/excalidraw/toolbar.ts';

// Markless renders a declared state's arm again with the markup convert captured (the welcome screen shown, the context menu where it was
// captured): the editor writes its own look into what was inserted before the frame paints, not on its next frame. A place that
// follows the pointer is the page's state (the values convert found), carried by the event that shows the menu.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { requestAnimationFrame: () => 0, window, localStorage: window.localStorage, document: window.document, MutationObserver: window.MutationObserver, Element: window.Element, Node: window.Node, CustomEvent: window.CustomEvent, CSS: { escape: (s: string) => s } });

const settled = () => new Promise((resolve) => queueMicrotask(() => resolve(undefined)));

function editor(state: Record<string, unknown>, elements: unknown[] = []) {
	const container = document.createElement('div');
	document.body.replaceChildren(container);
	const ed = { container, state: { isLoading: false, showWelcomeScreen: true, zenModeEnabled: false, activeTool: { type: 'selection' }, preferredSelectionTool: { type: 'selection' }, ...state }, scene: { getElementsIncludingDeleted: () => elements, getNonDeletedElements: () => elements, getSelectedElements: () => [] }, shown: new Set<string>(), shownVariant: new Map<string, string | undefined>(), repaint() {} };
	return ed as unknown as Editor & { container: HTMLElement };
}

const WELCOME = '<div class="welcome-screen-center"><div class="welcome-screen-decor">Your drawings are saved in your browser\'s storage.</div></div>';

test("whether a scene was drawn is the page's state, so the welcome screen arm never renders again for a scene with elements (deleted ones count)", () => {
	const ed = editor({}, [{ id: 'a', isDeleted: true }]);
	const states: unknown[] = [];
	ed.container.addEventListener('mmstate', (event) => states.push((event as CustomEvent).detail));
	showWelcome(ed);
	assert.deepEqual(states, [{ name: 'scene-drawn', on: true }, { name: 'phone-scene-drawn', on: true }]);
});

test('before the engine loads, a scene saved in browser storage sets that state; an empty or deleted-only one does not', () => {
	const container = document.createElement('div');
	const states: unknown[] = [];
	container.addEventListener('mmstate', (event) => states.push((event as CustomEvent).detail));
	for (const saved of [null, '[]', JSON.stringify([{ id: 'a', isDeleted: true }]), JSON.stringify([{ id: 'b', isDeleted: false }])]) {
		if (saved === null) localStorage.removeItem('excalidraw');
		else localStorage.setItem('excalidraw', saved);
		welcomeBeforeStart(container);
	}
	assert.deepEqual(states, [{ name: 'scene-drawn', on: true }, { name: 'phone-scene-drawn', on: true }]);
});

test('renderWelcomeScreen: shown on an empty scene with the preferred selection tool, not with another tool or in zen mode', async () => {
	const ed = editor({});
	ed.container.innerHTML = WELCOME;
	showWelcome(ed);
	assert.equal((ed.container.querySelector('.welcome-screen-center') as HTMLElement).style.display, '');
	Object.assign(ed.state, { activeTool: { type: 'rectangle' } });
	showWelcome(ed);
	await settled();
	assert.equal((ed.container.querySelector('.welcome-screen-center') as HTMLElement).style.display, 'none');
	Object.assign(ed.state, { activeTool: { type: 'selection' }, zenModeEnabled: true });
	showWelcome(ed);
	await settled();
	assert.equal((ed.container.querySelector('.welcome-screen-center') as HTMLElement).style.display, 'none');
});

test('a tool whose phone popover the same pass opens hides the welcome screen as the page renders the popover, not a frame before', async () => {
	const ed = editor({});
	ed.container.innerHTML = WELCOME;
	showWelcome(ed);
	Object.assign(ed.state, { activeTool: { type: 'rectangle' } });
	showWelcome(ed);
	// showPhone, later in the same pass: the popover's declared state, which Markless renders a task or a frame later.
	showDeclared(ed, 'phone-shapes-open', true);
	await settled();
	await settled();
	const welcome = ed.container.querySelector('.welcome-screen-center') as HTMLElement;
	assert.equal(welcome.style.display, '', 'still shown while the popover is not on the page');
	ed.container.insertAdjacentHTML('beforeend', '<div class="tool-popover-content"></div>');
	await settled();
	await settled();
	assert.equal(welcome.style.display, 'none');
});

test('a state that leaves the welcome arm in place (a More tools tool) does not hold the screen: it hides with the pass', async () => {
	const ed = editor({});
	ed.container.innerHTML = WELCOME;
	showWelcome(ed);
	Object.assign(ed.state, { activeTool: { type: 'frame' } });
	showWelcome(ed);
	showDeclared(ed, 'extra-tool-active', true, 'frame');
	await settled();
	assert.equal((ed.container.querySelector('.welcome-screen-center') as HTMLElement).style.display, 'none');
});

test('a right click shows the context menu from its event, at the pointer: the event that turns the menu on carries the place', () => {
	const ed = editor({ width: 1280, height: 800, selectedElementIds: {}, contextMenu: null });
	Object.assign(ed, { e: { viewportCoordsToSceneCoords: (p: { clientX: number; clientY: number }) => ({ x: p.clientX, y: p.clientY }) } });
	const states: unknown[] = [];
	ed.container.addEventListener('mmstate', (event) => states.push((event as CustomEvent).detail));
	openContextMenu(ed, { clientX: 300, clientY: 478 });
	assert.deepEqual(states, [{ name: 'canvas-context-menu-open', on: true, values: { left: 300, top: 478 } }]);
});

test('the export dialog draws its preview once the page has inserted it, however late: an empty scene draws its background too', async () => {
	const ed = editor({ openDialog: { name: 'imageExport' }, exportBackground: true, exportEmbedScene: false, exportScale: 1, exportWithDarkMode: false });
	const scenes: unknown[] = [];
	const drawn = document.createElement('canvas');
	Object.assign(ed, {
		files: {},
		host: {},
		e: {
			cloneJSON: (x: unknown) => JSON.parse(JSON.stringify(x)),
			isSomeElementSelected: () => false,
			prepareElementsForExport: (elements: unknown[]) => ({ exportedElements: elements, exportingFrame: null }),
			getExportConfigFromAppState: (s: { exportBackground: boolean }) => ({ canvasBackgroundColor: s.exportBackground ? '#ffffff' : false }),
			DEFAULT_EXPORT_PADDING: 10,
			exportScene: async (args: unknown) => (scenes.push(args), drawn),
		},
	});
	// The dialog opened in the event; the editor updates before the page has inserted it.
	showExport(ed);
	await settled();
	assert.equal(scenes.length, 0, 'no preview box yet');
	ed.container.insertAdjacentHTML('beforeend', '<div class="ImageExportModal"><div class="ImageExportModal__preview__canvas"><canvas width="20" height="20"></canvas></div></div>');
	Object.defineProperty(ed.container.querySelector('.ImageExportModal__preview__canvas'), 'offsetWidth', { value: 400 });
	await settled();
	await settled();
	assert.equal(scenes.length, 1, 'drawn as the dialog is inserted');
});

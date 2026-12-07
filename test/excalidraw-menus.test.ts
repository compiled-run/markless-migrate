import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { actionForKey, fitForKey, menuClick, runAction, showMenus, syncActionResult, type Action } from '../parts/excalidraw/menus.ts';
import { dialogClick } from '../parts/excalidraw/dialogs.ts';
import type { Editor } from '../parts/excalidraw/state.ts';

// The editor's menus as convert captured them: the items run the editor's actions and show its state. The engine does what the
// vendored toggle actions, zoomToFitBounds and the zoom helpers do, reduced to the keys these menus read.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, CustomEvent: window.CustomEvent, PointerEvent: window.PointerEvent });

const LABELS: Record<string, string> = { 'labels.preferences_toolLock': 'Tool lock', 'labels.toggleGrid': 'Toggle grid', 'buttons.objectsSnapMode': 'Snap to objects', 'labels.arrowBinding': 'Arrow binding', 'labels.midpointSnapping': 'Snap to midpoints', 'labels.showHints': 'Toolbar hints' };
const toggle = (key: string, keyTest?: Action['keyTest']): Action => ({ name: key, perform: (_, appState) => ({ appState: { ...appState, [key]: !appState[key] }, captureUpdate: 'EVENTUALLY' }), checked: (appState) => appState[key] === true, keyTest });

function editor() {
	const scheduled: string[] = [];
	const engine = {
		t: (key: string) => LABELS[key] ?? key,
		STORAGE_KEYS: { LOCAL_STORAGE_THEME: 'excalidraw-theme' },
		THEME: { LIGHT: 'light', DARK: 'dark' },
		KEYS: { CTRL_OR_CMD: 'metaKey' },
		CODES: { ONE: 'Digit1', TWO: 'Digit2', QUOTE: 'Quote' },
		CaptureUpdateAction: { IMMEDIATELY: 'IMMEDIATELY', EVENTUALLY: 'EVENTUALLY' },
		ZOOM_STEP: 0.1,
		getNormalizedZoom: (z: number) => Math.round(z * 10) / 10,
		getViewportForZoomWithScrollConstraints: ({ nextZoom }: { nextZoom: number }) => ({ zoom: { value: nextZoom } }),
		getNonDeletedElements: (els: { isDeleted?: boolean }[]) => els.filter((el) => !el.isDeleted),
		getCommonBounds: (els: { x: number }[]) => [Math.min(...els.map((el) => el.x)), 0, Math.max(...els.map((el) => el.x)) + 10, 10],
		zoomToFitBounds: ({ bounds, appState }: { bounds: number[]; appState: Record<string, unknown> }) => ({ appState: { ...appState, zoom: { value: 1000 / (bounds[2]! - bounds[0]!) }, scrollX: -bounds[0]! }, captureUpdate: 'EVENTUALLY' }),
		constrainScrollState: (state: Record<string, unknown>) => ({ scrollX: state.scrollX, scrollY: state.scrollY, zoom: state.zoom }),
		resolveInputDevice: (d: string) => (d === 'auto' ? 'trackpad' : d),
		updateActiveTool: (state: { activeTool: object }, tool: object) => ({ ...state.activeTool, ...tool }),
		actionToggleGridMode: toggle('gridModeEnabled', (event) => event.metaKey && event.code === 'Quote'),
		actionToggleObjectsSnapMode: toggle('objectsSnapModeEnabled', (event) => !event.metaKey && event.altKey && event.code === 'KeyS'),
		actionToggleArrowBinding: toggle('isBindingEnabled'),
		actionToggleMidpointSnapping: toggle('isMidpointSnappingEnabled'),
		actionToggleShowHints: toggle('showHints'),
		actionToggleViewMode: { ...toggle('viewModeEnabled', (event) => !event.metaKey && event.altKey && event.code === 'KeyR'), viewMode: true },
		...Object.fromEntries(['actionToggleZenMode', 'actionToggleStats', 'actionFlipHorizontal', 'actionFlipVertical', 'actionSelectAll', 'actionCopyStyles', 'actionPasteStyles', 'actionToggleElementLock', 'actionTextAutoResize', 'actionToggleWrap'].map((name) => [name, toggle(name)])),
	};
	const elements = [{ x: 100, selected: false }, { x: 400, selected: true }];
	const ed = {
		e: engine,
		state: { theme: 'light', zoom: { value: 1 }, width: 1000, height: 800, offsetLeft: 0, offsetTop: 0, viewBackgroundColor: '#ffffff', boxSelectionMode: 'contain', inputDevice: 'auto', activeTool: { type: 'selection', locked: false }, showHints: true, gridModeEnabled: false } as Record<string, any>,
		scene: { updates: 0, replaced: 0, getElementsIncludingDeleted: () => elements, getNonDeletedElements: () => elements, getSelectedElements: () => elements.filter((el) => el.selected), replaceAllElements() { this.replaced++; }, triggerUpdate() { this.updates++; } },
		store: { scheduleAction: (a: string) => void scheduled.push(a) },
		host: { viewport: { getOffsets: () => ({}) } } as Record<string, any>,
		toolChanged() {},
		repaint() {},
	};
	ed.host.setState = (next: object) => Object.assign(ed.state, next);
	return { ed: ed as unknown as Editor & typeof ed, scheduled };
}

const MENUS = `
<div class="excalidraw"><button class="dropdown-menu-button" aria-haspopup="menu" data-testid="main-menu-trigger"></button><button class="ToolIcon" aria-haspopup="menu"></button></div>
<div role="menu"><button role="menuitem" data-testid="zoom-menu-zoomIn"><span>Zoom in</span></button><button role="menuitem" data-testid="zoom-menu-zoomToFit"></button><button role="menuitem" data-testid="zoom-menu-zoomToFitSelectionInViewport"></button>
<div class="RadioGroup"><div class="RadioGroup__choice active"><input type="radio" name="theme" checked></div><div class="RadioGroup__choice"><input type="radio" name="theme"></div><div class="RadioGroup__choice"><input type="radio" name="theme"></div></div>
<button data-testid="color-top-pick-#ffffff" title="#ffffff" class="active"></button><button data-testid="color-top-pick-#fffce8" title="#fffce8"></button>
<button class="color-picker__button active-color" data-openpopup="canvasBackground" style="--swatch-color: #ffffff;"></button></div>
<div class="excalidraw-main-menu-preferences-submenu"><div class="RadioGroup"><div class="RadioGroup__choice active"><input type="radio" name="boxSelectionMode" checked></div><div class="RadioGroup__choice"><input type="radio" name="boxSelectionMode"></div></div>
<button role="menuitem"><div class="dropdown-menu-item__icon"><div></div></div><div class="dropdown-menu-item__text"><span>Tool lock</span></div></button>
<button role="menuitem"><div class="dropdown-menu-item__icon"><div></div></div><div class="dropdown-menu-item__text"><span>Toggle grid</span></div></button>
<button role="menuitem"><div class="dropdown-menu-item__icon"><svg></svg></div><div class="dropdown-menu-item__text"><span>Toolbar hints</span></div></button>
<button role="menuitem"><div class="dropdown-menu-item__icon"><div></div></div><div class="dropdown-menu-item__text"><span>Zen mode</span></div></button></div>`;

const $ = (selector: string) => document.querySelector(selector)! as unknown as Element;
const item = (label: string) => [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === label)! as unknown as Element;

test('the zoom menu zooms in a step, fits every element, and fits the selection; each closes the menu', () => {
	document.body.innerHTML = MENUS;
	const { ed } = editor();
	assert.deepEqual(menuClick(ed, $('[data-testid="zoom-menu-zoomIn"] span')), { close: true });
	assert.equal(ed.state.zoom.value, 1.1);
	menuClick(ed, $('[data-testid="zoom-menu-zoomToFit"]'));
	assert.equal(ed.state.zoom.value, 1000 / 310);
	assert.equal(ed.state.scrollX, -100);
	menuClick(ed, $('[data-testid="zoom-menu-zoomToFitSelectionInViewport"]'));
	assert.equal(ed.state.zoom.value, 100, 'the selection alone is fitted');
});

test("the theme choice is the app's: stored as chosen, 'system' included, the editor drawn in what it resolves to; the menu stays open", () => {
	document.body.innerHTML = MENUS;
	localStorage.clear();
	const { ed } = editor();
	const choices = document.querySelectorAll('.RadioGroup__choice input[name="theme"]');
	assert.deepEqual(menuClick(ed, choices[1] as unknown as Element), { close: false });
	assert.equal(localStorage.getItem('excalidraw-theme'), 'dark');
	assert.equal(ed.state.theme, 'dark');
	menuClick(ed, choices[2] as unknown as Element);
	assert.equal(localStorage.getItem('excalidraw-theme'), 'system');
	assert.ok(['light', 'dark'].includes(ed.state.theme));
	showMenus(ed);
	assert.deepEqual([...document.querySelectorAll('.RadioGroup__choice')].slice(0, 3).map((c) => c.classList.contains('active')), [false, false, true]);
	assert.equal((choices[2] as unknown as HTMLInputElement).checked, true);
});

test("a canvas background swatch sets the background as actionChangeViewBackgroundColor does, captured at once, and the swatches show it", () => {
	document.body.innerHTML = MENUS;
	const { ed, scheduled } = editor();
	menuClick(ed, $('[data-testid="color-top-pick-#fffce8"]'));
	assert.equal(ed.state.viewBackgroundColor, '#fffce8');
	assert.deepEqual(scheduled, ['IMMEDIATELY']);
	showMenus(ed);
	assert.equal($('[data-testid="color-top-pick-#fffce8"]').classList.contains('active'), true);
	assert.equal($('[data-testid="color-top-pick-#ffffff"]').classList.contains('active'), false);
	assert.equal(($('.active-color') as HTMLElement).style.getPropertyValue('--swatch-color'), '#fffce8');
});

test('the Preferences toggles run their actions and keep the menu open; a check captured on is hidden when off; an item with no action is left alone', () => {
	document.body.innerHTML = MENUS;
	const { ed, scheduled } = editor();
	assert.deepEqual(menuClick(ed, item('Toggle grid')), { close: false });
	assert.equal(ed.state.gridModeEnabled, true);
	assert.deepEqual(scheduled, ['EVENTUALLY']);
	menuClick(ed, item('Toolbar hints'));
	assert.equal(ed.state.showHints, false);
	showMenus(ed);
	assert.equal((item('Toolbar hints').querySelector('svg') as unknown as SVGElement).style.visibility, 'hidden');
	menuClick(ed, item('Tool lock'));
	assert.equal(ed.state.activeTool.locked, true);
	assert.equal(menuClick(ed, item('Zen mode')), undefined);
	menuClick(ed, document.querySelectorAll('input[name="boxSelectionMode"]')[1] as unknown as Element);
	assert.equal(ed.state.boxSelectionMode, 'overlap');
});

test("the keys: Shift+1 fits everything, Shift+2 the selection; an action's keyTest picks it (Cmd+' the grid, Alt+S snapping)", () => {
	const { ed } = editor();
	const key = (code: string, mods: Partial<KeyboardEvent> = {}) => ({ code, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...mods }) as KeyboardEvent;
	assert.deepEqual([fitForKey(ed, key('Digit1', { shiftKey: true })), fitForKey(ed, key('Digit2', { shiftKey: true })), fitForKey(ed, key('Digit1')), fitForKey(ed, key('Digit1', { shiftKey: true, metaKey: true }))], [false, true, undefined, undefined]);
	assert.equal(actionForKey(ed, key('Quote', { metaKey: true }))?.name, 'gridModeEnabled');
	assert.equal(actionForKey(ed, key('KeyS', { altKey: true }))?.name, 'objectsSnapModeEnabled');
	assert.equal(actionForKey(ed, key('KeyS')), undefined);
	runAction(ed, actionForKey(ed, key('KeyS', { altKey: true }))!);
	assert.equal(ed.state.objectsSnapModeEnabled, true);
	assert.equal(ed.state.contextMenu, null, "syncActionResult closes the context menu");
});

test('ActionManager.handleKeyDown: of the actions whose keyTest takes the key, exactly one runs, and in view mode only one marked to run there', () => {
	const { ed } = editor();
	const key = (code: string, mods: Partial<KeyboardEvent> = {}) => ({ code, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...mods }) as KeyboardEvent;
	const own = toggle('own', (event) => event.altKey && event.code === 'KeyS');
	assert.equal(actionForKey(ed, key('KeyS', { altKey: true }), [own]), undefined, 'two actions take Alt+S: none runs');
	assert.equal(actionForKey(ed, key('KeyR', { altKey: true }))?.name, 'viewModeEnabled');
	ed.state.viewModeEnabled = true;
	assert.equal(actionForKey(ed, key('Quote', { metaKey: true })), undefined, 'the grid action does not run in view mode');
	assert.equal(actionForKey(ed, key('KeyR', { altKey: true }))?.name, 'viewModeEnabled', 'view mode runs in view mode');
});

test("an action's result as App's syncActionResult takes it: one that changes neither the elements nor the state still updates the scene once", () => {
	const { ed, scheduled } = editor();
	syncActionResult(ed, { captureUpdate: 'EVENTUALLY' });
	assert.deepEqual([ed.scene.updates, ed.scene.replaced, scheduled], [1, 0, ['EVENTUALLY']]);
	syncActionResult(ed, { captureUpdate: 'IMMEDIATELY', elements: [] });
	assert.deepEqual([ed.scene.updates, ed.scene.replaced], [1, 1]);
	syncActionResult(ed, { captureUpdate: 'IMMEDIATELY', appState: { ...ed.state, showHyperlinkPopup: 'editor' } });
	assert.deepEqual([ed.scene.updates, ed.state.showHyperlinkPopup], [1, 'editor']);
});

test("MainMenu's Open on an empty scene: the menu closes on the click and opens again as the scene loads (actionLoadScene's result holds the openMenu of the click)", async () => {
	document.body.innerHTML = `${MENUS}<div role="menu"><button role="menuitem" data-testid="load-button"><div class="dropdown-menu-item__text">Open</div></button></div>`;
	const { ed } = editor();
	let load: (scene: { elements: object[]; appState: object }) => void = () => {};
	Object.assign(ed.e, { loadFromJSON: () => new Promise((done) => (load = done)) });
	Object.assign(ed, { container: document.querySelector('.excalidraw') });
	ed.scene.getNonDeletedElements = () => [];
	ed.state.openMenu = 'canvas';
	const trigger = $('[data-testid="main-menu-trigger"]');
	let presses = 0;
	trigger.addEventListener('pointerdown', (event) => void (presses += Number((event as PointerEvent).button === 0)));
	assert.deepEqual(dialogClick(ed, $('[data-testid="load-button"]')), { close: true }, 'the menu closes behind the file picker');
	assert.equal(presses, 0);
	load({ elements: [], appState: {} });
	await new Promise((done) => setTimeout(done));
	assert.equal(presses, 1, 'the menu opens again with the loaded scene');
});

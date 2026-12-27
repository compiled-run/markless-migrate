import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { menuClick } from '../parts/excalidraw/menus.ts';
import { escapeStaysInHex, hexInputKeeps, panelClick, panelInput, propertyActions, selectionState, showProperties } from '../parts/excalidraw/properties.ts';
import type { Editor } from '../parts/excalidraw/state.ts';

// The properties panel as convert captures it for a drawing tool: its controls run the property actions and show the current item's values.
// The engine is reduced to what those actions call when nothing is selected.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, CustomEvent: window.CustomEvent, HTMLInputElement: window.HTMLInputElement, Node: window.Node, CSS: { escape: (s: string) => s }, matchMedia: window.matchMedia.bind(window) });

const engine = {
	CaptureUpdateAction: { IMMEDIATELY: 'IMMEDIATELY', EVENTUALLY: 'EVENTUALLY', NEVER: 'NEVER' },
	ARROW_TYPE: { sharp: 'sharp', round: 'round', elbow: 'elbow' },
	FONT_SIZES: { sm: 16, md: 20, lg: 28, xl: 36 },
	ROUNDNESS: { LEGACY: 1, PROPORTIONAL_RADIUS: 2, ADAPTIVE_RADIUS: 3 },
	STROKE_WIDTH_KEYS: ['thin', 'medium', 'bold'],
	THEME: { LIGHT: 'light', DARK: 'dark' },
	KEYS: { CTRL_OR_CMD: 'metaKey', D: 'd' },
	CODES: { BRACKET_LEFT: 'BracketLeft', BRACKET_RIGHT: 'BracketRight' },
	DEFAULT_FONT_SIZE: 20,
	COLOR_OUTLINE_CONTRAST_THRESHOLD: 240,
	STORAGE_KEYS: { LOCAL_STORAGE_THEME: 'excalidraw-theme' },
	t: (key: string) => key,
	arrayToMap: (els: { id: string }[]) => new Map(els.map((el) => [el.id, el])),
	getSelectedElements: () => [],
	getNonDeletedElements: (els: unknown[]) => els,
	getTargetElements: () => [],
	isSomeElementSelected: () => false,
	isStickyNoteElement: () => false,
	syncStickyNoteInk: (els: unknown[]) => els,
	invariant: (value: unknown, message: string) => {
		if (!value) throw new Error(message);
	},
	resolveColorTarget: (state: Record<string, string>, _: unknown, property: string) => {
		const key = property === 'strokeColor' ? 'currentItemStrokeColor' : 'currentItemBackgroundColor';
		return { appStateKeys: [key], currentValue: state[key] };
	},
	getColorTargetAppStateUpdates: (target: { appStateKeys: string[] }, color: string) => Object.fromEntries(target.appStateKeys.map((key) => [key, color])),
	isTransparent: (color: string) => color === 'transparent',
	isColorDark: (color: string) => color === '#1e1e1e',
	applyDarkModeFilter: (color: string, dark: boolean) => (dark ? `dark(${color})` : color),
	getStrokeWidthByKey: (_: string, key: string) => ({ thin: 1, medium: 2, bold: 4 })[key],
	resolveInputDevice: (d: string) => d,
};

function editor() {
	const scheduled: string[] = [];
	const state: Record<string, any> = {
		theme: 'light', activeTool: { type: 'rectangle' }, selectedElementIds: {}, editingTextElement: null, viewBackgroundColor: '#ffffff', boxSelectionMode: 'contain', inputDevice: 'auto',
		currentItemStrokeColor: '#1e1e1e', currentItemBackgroundColor: 'transparent', currentItemFillStyle: 'solid', currentItemStrokeWidthKey: 'medium', currentItemStrokeStyle: 'solid',
		currentItemRoughness: 1, currentItemRoundness: 'round', currentItemOpacity: 100, currentItemFontSize: 20, currentItemTextAlign: 'left', currentItemArrowType: 'round', currentItemStrokeVariability: 'variable',
	};
	const scene = { getElementsIncludingDeleted: () => [], getNonDeletedElements: () => [], getNonDeletedElementsMap: () => new Map(), getSelectedElements: () => [], replaceAllElements() {} };
	const ed = {
		e: engine,
		state,
		properties: propertyActions(engine as never),
		scene,
		store: { scheduleAction: (a: string) => void scheduled.push(a) },
		host: { scene },
		toolChanged() {},
		repaint() {},
	};
	return { ed: ed as unknown as Editor & typeof ed, scheduled };
}

const picks = (type: string, colors: string[]) =>
	`<div class="color-picker-container"><div class="color-picker__top-picks">${colors.map((c) => `<button class="color-picker__button" title="${c}" data-testid="color-top-pick-${c}"><div class="color-picker__button-outline"></div></button>`).join('')}</div><button class="color-picker__button active-color properties-trigger" data-openpopup="${type}" style="--swatch-color: #1e1e1e;"><div class="color-picker__button-outline"></div></button></div>`;
const radios = (name: string, n: number) => `<fieldset><div class="buttonList">${Array.from({ length: n }, () => `<label><input type="radio" name="${name}"></label>`).join('')}</div></fieldset>`;
const PANEL = `<div class="excalidraw"><div class="selected-shape-actions">
<div>${picks('elementStroke', ['#1e1e1e', '#e03131'])}</div><div>${picks('elementBackground', ['transparent', '#ffc9c9'])}</div>
<fieldset><div class="buttonList"><button data-testid="fill-hachure"></button><button data-testid="fill-cross-hatch"></button><button data-testid="fill-solid"></button></div></fieldset>
${radios('stroke-width', 3)}${radios('strokeStyle', 3)}${radios('sloppiness', 3)}${radios('edges', 2)}
<label class="control-label"><div class="range-wrapper"><input type="range" min="0" max="100" step="10" class="range-input" data-testid="opacity"><div class="value-bubble">100</div><div class="zero-label">0</div></div></label>
</div></div>
<div role="menu">${picks('canvasBackground', ['#ffffff', '#fffce8'])}</div>`;

const $ = (selector: string) => document.querySelector(selector)! as unknown as Element;
const radio = (name: string, i: number) => document.querySelectorAll(`input[name="${name}"]`)[i]! as unknown as HTMLInputElement;

test('a stroke or background swatch in the panel sets the current item colour, not the canvas background', () => {
	document.body.innerHTML = PANEL;
	const { ed, scheduled } = editor();
	const stroke = $('.selected-shape-actions [data-testid="color-top-pick-#e03131"]');
	assert.equal(menuClick(ed, stroke), undefined);
	assert.equal(panelClick(ed, stroke), true);
	assert.equal(ed.state.currentItemStrokeColor, '#e03131');
	assert.equal(ed.state.viewBackgroundColor, '#ffffff');
	assert.equal(panelClick(ed, $('[data-testid="color-top-pick-#ffc9c9"] div')), true);
	assert.equal(ed.state.currentItemBackgroundColor, '#ffc9c9');
	assert.deepEqual(scheduled, ['IMMEDIATELY', 'IMMEDIATELY']);
	assert.equal(panelClick(ed, $('[role="menu"] [data-testid="color-top-pick-#fffce8"]')), false);
});

test('fill, the radio groups and the opacity slider run their actions with the option chosen', () => {
	document.body.innerHTML = PANEL;
	const { ed } = editor();
	panelClick(ed, $('[data-testid="fill-cross-hatch"]'));
	assert.equal(ed.state.currentItemFillStyle, 'cross-hatch');
	const expected: [string, number, string, unknown][] = [
		['stroke-width', 2, 'currentItemStrokeWidthKey', 'bold'],
		['strokeStyle', 1, 'currentItemStrokeStyle', 'dashed'],
		['sloppiness', 0, 'currentItemRoughness', 0],
		['edges', 0, 'currentItemRoundness', 'sharp'],
	];
	for (const [name, i, key, value] of expected) {
		assert.equal(panelInput(ed, radio(name, i)), true);
		assert.equal(ed.state[key], value, name);
	}
	const range = $('input[data-testid="opacity"]') as HTMLInputElement;
	range.value = '40';
	assert.equal(panelInput(ed, range), true);
	assert.equal(ed.state.currentItemOpacity, 40);
});

test("the panel shows the current item's values: chosen options, the colour swatch and the opacity", () => {
	document.body.innerHTML = PANEL;
	const { ed } = editor();
	Object.assign(ed.state, { currentItemStrokeColor: '#e03131', currentItemFillStyle: 'hachure', currentItemStrokeStyle: 'dotted', currentItemOpacity: 0 });
	showProperties(ed);
	assert.equal($('[data-testid="color-top-pick-#e03131"]').classList.contains('active'), true);
	assert.equal($('[data-testid="color-top-pick-#1e1e1e"]').classList.contains('active'), false);
	assert.equal(($('[data-openpopup="elementStroke"]') as HTMLElement).style.getPropertyValue('--swatch-color'), '#e03131');
	assert.equal($('[data-openpopup="elementBackground"]').classList.contains('is-transparent'), true);
	assert.equal($('[data-testid="color-top-pick-#ffffff"]').classList.contains('active'), false);
	assert.equal($('[data-testid="fill-hachure"]').classList.contains('active'), true);
	assert.equal(radio('strokeStyle', 2).checked, true);
	assert.equal(radio('strokeStyle', 2).closest('label')!.classList.contains('active'), true);
	assert.equal(radio('stroke-width', 1).checked, true);
	assert.equal(radio('edges', 1).checked, true);
	assert.equal(($('input[data-testid="opacity"]') as HTMLInputElement).value, '0');
	assert.equal($('.value-bubble').textContent, '');
	assert.equal(($('.range-wrapper') as HTMLElement).style.getPropertyValue('--range-progress'), '0');
});

test("a phone layer's copy of the radios is not written on the desktop, so it does not take the group's checked option", () => {
	const phone = PANEL.replace('class="selected-shape-actions"', 'class="selected-shape-actions" data-mm-layer="mm-in-phone" data-mm-viewport="mobile" hidden');
	document.body.innerHTML = `${PANEL}<div data-mm-media="(max-width: 599.98px)"><button data-mm-key="mm-in-phone"></button></div>${phone}`;
	const { ed } = editor();
	Object.assign(ed.state, { currentItemStrokeStyle: 'dotted' });
	showProperties(ed);
	const [desktop, copy] = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"][name="strokeStyle"]')].filter((_, i, all) => i === 2 || i === all.length - 1);
	assert.equal(desktop!.checked, true);
	assert.equal(copy!.closest('[data-mm-layer]') !== null, true);
	assert.equal(copy!.checked, false);
});

test("a closed phone layer whose trigger is not on the page is not written either; open, it is", () => {
	const phone = PANEL.replace('class="selected-shape-actions"', 'class="selected-shape-actions" data-mm-layer="mm-in-gone" data-mm-viewport="mobile" hidden');
	document.body.innerHTML = `${PANEL}${phone}`;
	const { ed } = editor();
	Object.assign(ed.state, { currentItemStrokeStyle: 'dotted' });
	const radios = () => [...document.querySelectorAll<HTMLInputElement>('input[type="radio"][name="strokeStyle"]')];
	showProperties(ed);
	assert.deepEqual(radios().map((input) => input.checked), [false, false, true, false, false, false]);
	(document.querySelector('[data-mm-layer]') as HTMLElement).hidden = false;
	showProperties(ed);
	assert.equal(radios()[5]!.checked, true);
});

test('the Layers row runs the four z-order actions in order, and the actions row deletes through the editor', () => {
	document.body.innerHTML = `<div class="selected-shape-actions"><fieldset><div class="buttonList">${'<button class="zIndexButton"><svg></svg></button>'.repeat(4)}</div></fieldset>
<fieldset><div class="buttonList"><button aria-label="labels.duplicateSelection"></button><button aria-label="labels.delete"></button></div></fieldset></div>`;
	const { ed } = editor();
	const moved: string[] = [];
	Object.assign(engine, {
		moveAllLeft: (els: unknown[]) => (moved.push('sendToBack'), els),
		moveOneLeft: (els: unknown[]) => (moved.push('sendBackward'), els),
		moveOneRight: (els: unknown[]) => (moved.push('bringForward'), els),
		moveAllRight: (els: unknown[]) => (moved.push('bringToFront'), els),
	});
	const deleted: boolean[] = [];
	const withDelete = Object.assign(ed, { properties: propertyActions(engine as never), deleteSelection: () => void deleted.push(true) });
	for (const button of document.querySelectorAll('.zIndexButton')) assert.equal(panelClick(withDelete, button.querySelector('svg')! as unknown as Element), true);
	assert.deepEqual(moved, ['sendToBack', 'sendBackward', 'bringForward', 'bringToFront']);
	assert.equal(panelClick(withDelete, $('[aria-label="labels.delete"]')), true);
	assert.deepEqual(deleted, [true]);
});

test("one selected element asks for its type's declared panel state (a shape holding a label for the labelled one), several shapes (a group too) for the shapes' one, shapes with one arrow or one text for that mix's; a tool, shapes mixed with a line, or none asks for none", () => {
	const { ed } = editor();
	let selected: { type: string }[] = [{ type: 'rectangle' }];
	Object.assign(engine, { showSelectedShapeActions: () => selected.length > 0 });
	Object.assign(ed.scene, { getSelectedElements: () => selected, getNonDeletedElementsMap: () => new Map() });
	Object.assign(engine, { getBoundTextElement: () => null });
	ed.state.activeTool = { type: 'selection' };
	assert.equal(selectionState(ed), 'rectangle-selected');
	selected = [{ type: 'text' }];
	assert.equal(selectionState(ed), 'text-selected');
	selected = [{ type: 'rectangle' }, { type: 'ellipse' }];
	assert.equal(selectionState(ed), 'shapes-selected');
	selected = [{ type: 'diamond' }, { type: 'diamond' }];
	assert.equal(selectionState(ed), 'shapes-selected');
	selected = [{ type: 'rectangle' }, { type: 'arrow' }];
	assert.equal(selectionState(ed), 'shapes-and-arrow-selected');
	selected = [{ type: 'ellipse' }, { type: 'diamond' }, { type: 'text' }];
	assert.equal(selectionState(ed), 'shapes-and-text-selected');
	selected = [{ type: 'rectangle' }, { type: 'arrow' }, { type: 'text' }];
	assert.equal(selectionState(ed), null);
	selected = [{ type: 'rectangle' }, { type: 'line' }];
	assert.equal(selectionState(ed), null);
	selected = [{ type: 'arrow' }, { type: 'arrow' }];
	assert.equal(selectionState(ed), null);
	selected = [{ type: 'line' }, { type: 'line' }];
	assert.equal(selectionState(ed), null);
	selected = [];
	assert.equal(selectionState(ed), null);
	selected = [{ type: 'stickynote' }];
	Object.assign(engine, { getBoundTextElement: () => null });
	assert.equal(selectionState(ed), 'empty-stickynote-selected');
	Object.assign(engine, { getBoundTextElement: () => ({ type: 'text' }) });
	assert.equal(selectionState(ed), 'stickynote-selected');
	selected = [{ type: 'diamond' }];
	assert.equal(selectionState(ed), 'labelled-shape-selected', 'a shape holding a label asks for the labelled panel (its variant is the shape)');
	Object.assign(engine, { getBoundTextElement: () => null });
	selected = [{ type: 'ellipse' }];
	ed.state.activeTool = { type: 'rectangle' };
	assert.equal(selectionState(ed), null);
});

test("ColorInput's onKeyDown: every key but Tab stays in the hex input (Escape too: the picker stays open and the tool is kept)", () => {
	document.body.innerHTML = '<div class="color-picker-content"><button data-testid="color-red"></button><input class="color-picker-input"></div><input class="other">';
	const hex = document.querySelector('input.color-picker-input')!;
	const key = (k: string) => new window.KeyboardEvent('keydown', { key: k }) as unknown as KeyboardEvent;
	assert.equal(hexInputKeeps(hex as unknown as Element, key('Escape')), true);
	assert.equal(hexInputKeeps(hex as unknown as Element, key('a')), true);
	assert.equal(hexInputKeeps(hex as unknown as Element, key('Tab')), false);
	assert.equal(hexInputKeeps(document.querySelector('[data-testid="color-red"]') as unknown as Element, key('Escape')), false);
	assert.equal(hexInputKeeps(document.querySelector('input.other') as unknown as Element, key('Escape')), false);
});

test("Escape in a hex input with a dropdown menu open is the menu's (DropdownMenuContent's capture listener closes it first: the canvas background's picker in the main menu)", () => {
	document.body.innerHTML = '<div class="color-picker-content"><input class="color-picker-input"></div>';
	const hex = document.querySelector('input.color-picker-input') as unknown as Element;
	const escape = new window.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as KeyboardEvent;
	assert.equal(escapeStaysInHex(hex, escape), true, 'no menu open: the hex input keeps it');
	document.body.insertAdjacentHTML('beforeend', '<div class="dropdown-menu"></div>');
	assert.equal(escapeStaysInHex(hex, escape), false, 'the main menu open: it closes');
	(document.querySelector('.dropdown-menu') as unknown as HTMLElement).style.display = 'none';
	assert.equal(escapeStaysInHex(hex, escape), true, 'a hidden copy of a menu is not open');
});

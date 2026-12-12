import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { arrangeActions, arrangeForButton, showArrange } from '../parts/excalidraw/arrange.ts';
import type { Editor } from '../parts/excalidraw/state.ts';

// Align, distribute, group and ungroup as the selection panel captures their buttons: each button runs its action, and its
// `hidden` follows the action's predicate. The engine is reduced to the grouping it is asked about.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, HTMLButtonElement: window.HTMLButtonElement });

const LABELS: Record<string, string> = {
	'labels.alignTop': 'Align top', 'labels.alignBottom': 'Align bottom', 'labels.alignLeft': 'Align left', 'labels.alignRight': 'Align right',
	'labels.centerVertically': 'Center vertically', 'labels.centerHorizontally': 'Center horizontally',
	'labels.distributeHorizontally': 'Distribute horizontally', 'labels.distributeVertically': 'Distribute vertically',
	'labels.group': 'Group selection', 'labels.ungroup': 'Ungroup selection',
};

type El = { id: string; groupIds: string[]; frameId: null };
function editor(selected: El[], selectedGroupIds: Record<string, boolean> = {}) {
	const engine = {
		CaptureUpdateAction: { IMMEDIATELY: 'IMMEDIATELY', EVENTUALLY: 'EVENTUALLY' },
		KEYS: { CTRL_OR_CMD: 'metaKey', G: 'g', ARROW_UP: 'ArrowUp', ARROW_DOWN: 'ArrowDown', ARROW_LEFT: 'ArrowLeft', ARROW_RIGHT: 'ArrowRight' },
		CODES: { H: 'KeyH', V: 'KeyV' },
		t: (key: string) => LABELS[key] ?? key,
		// one entry per outermost group, as groups.ts counts a selection
		getSelectedElementsByGroup: (els: El[]) => [...new Map(els.map((el) => [el.groupIds.at(-1) ?? el.id, el])).values()],
		isFrameLikeElement: () => false,
		isElementInGroup: (el: El, id: string) => el.groupIds.includes(id),
		frameAndChildrenSelectedTogether: () => false,
		getSelectedGroupIds: (state: { selectedGroupIds: Record<string, boolean> }) => Object.keys(state.selectedGroupIds).filter((id) => state.selectedGroupIds[id]),
	};
	const scene = { getSelectedElements: () => selected, getNonDeletedElementsMap: () => new Map() };
	const state = { selectedElementIds: Object.fromEntries(selected.map((el) => [el.id, true])), selectedGroupIds, editingGroupId: null };
	return { e: engine, state, scene, host: { scene }, arrange: arrangeActions(engine as never) } as unknown as Editor;
}

const el = (id: string, ...groupIds: string[]): El => ({ id, groupIds, frameId: null });
const panel = () => {
	document.body.innerHTML = `<div class="selected-shape-actions">${Object.values(LABELS).map((label) => `<button type="button" class="ToolIcon_type_button ToolIcon ToolIcon_type_button--show" aria-label="${label}"></button>`).join('')}<button type="button" class="ToolIcon_type_button" aria-label="Duplicate"></button></div>`;
	return (label: string) => document.querySelector(`button[aria-label="${label}"]`) as unknown as HTMLButtonElement;
};

test('each panel button runs the action its label names; any other button runs none', () => {
	const ed = editor([el('a'), el('b')]);
	const button = panel();
	assert.equal(arrangeForButton(ed, button('Align left'))?.name, 'alignLeft');
	assert.equal(arrangeForButton(ed, button('Center vertically'))?.name, 'alignVerticallyCentered');
	assert.equal(arrangeForButton(ed, button('Distribute vertically'))?.name, 'distributeVertically');
	assert.equal(arrangeForButton(ed, button('Ungroup selection'))?.name, 'ungroup');
	assert.equal(arrangeForButton(ed, button('Duplicate')), undefined);
});

test('two ungrouped shapes show align and group; three show distribute too; a selected group shows ungroup only', () => {
	const button = panel();
	const hidden = () => Object.fromEntries(Object.values(LABELS).map((label) => [label, button(label).hidden]));
	showArrange(editor([el('a'), el('b')]));
	assert.deepEqual(hidden(), { 'Align top': false, 'Align bottom': false, 'Align left': false, 'Align right': false, 'Center vertically': false, 'Center horizontally': false, 'Distribute horizontally': true, 'Distribute vertically': true, 'Group selection': false, 'Ungroup selection': true });
	assert.equal(button('Distribute horizontally').classList.contains('ToolIcon'), false);
	assert.equal(button('Distribute horizontally').classList.contains('ToolIcon_type_button--hide'), true);
	showArrange(editor([el('a'), el('b'), el('c')]));
	assert.equal(button('Distribute horizontally').hidden, false);
	assert.equal(button('Distribute horizontally').classList.contains('ToolIcon_type_button--show'), true);
	showArrange(editor([el('a', 'g'), el('b', 'g')], { g: true }));
	assert.deepEqual(Object.entries(hidden()).filter(([, off]) => !off).map(([label]) => label), ['Ungroup selection']);
});

test('the keys are the actions\' own: Cmd/Ctrl+Shift with an arrow aligns, Alt+H and Alt+V distribute, Cmd/Ctrl+G groups and with Shift ungroups', () => {
	const ed = editor([el('a'), el('b')]);
	const key = (init: Partial<KeyboardEvent>) => Object.values(ed.arrange).filter((a) => a.keyTest?.({ metaKey: false, shiftKey: false, altKey: false, ...init } as KeyboardEvent, ed.state, [], ed.host)).map((a) => a.name);
	assert.deepEqual(key({ metaKey: true, shiftKey: true, key: 'ArrowUp' }), ['alignTop']);
	assert.deepEqual(key({ metaKey: true, shiftKey: true, key: 'ArrowRight' }), ['alignRight']);
	assert.deepEqual(key({ altKey: true, code: 'KeyH' }), ['distributeHorizontally']);
	assert.deepEqual(key({ altKey: true, metaKey: true, code: 'KeyV' }), []);
	assert.deepEqual(key({ metaKey: true, key: 'g' }), ['group']);
	assert.deepEqual(key({ metaKey: true, shiftKey: true, key: 'G' }), ['ungroup']);
});

test('group does nothing when its predicate is false (the selection already is one group)', () => {
	const ed = editor([el('a', 'g'), el('b', 'g')], { g: true });
	assert.equal(ed.arrange.group!.perform([], ed.state, null, ed.host), false);
});

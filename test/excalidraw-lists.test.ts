import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { showContextMenu } from '../parts/excalidraw/context-menu.ts';
import { paletteInput, paletteKey, startPalette } from '../parts/excalidraw/palette.ts';
import { searchInput, startSearch, stopSearch } from '../parts/excalidraw/search.ts';
import type { Editor } from '../parts/excalidraw/state.ts';

// The rows the command palette and the search give the page's declared lists (mmlist), and the context menu's items as its predicates
// show them. The engine is reduced to what these read; fuzzy keeps the commands whose haystack holds the query's letters in order, those starting with it first.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, CustomEvent: window.CustomEvent, HTMLInputElement: window.HTMLInputElement, Node: window.Node, requestAnimationFrame: () => 0 });

const LABELS: Record<string, string> = { 'buttons.darkMode': 'Dark mode', 'toolBar.rectangle': 'Rectangle', 'toolBar.library': 'Library', 'search.texts': 'Texts', 'labels.group': 'Group selection', 'labels.link.create': 'Add link', 'labels.elementLock.lock': 'Lock', 'labels.elementLock.unlock': 'Unlock' };
const inOrder = (query: string, text: string) => [...query].every(((at) => (ch: string) => (at = text.indexOf(ch, at) + 1) > 0)(0));

function editor(elements: Record<string, any>[] = []) {
	const container = document.createElement('div') as unknown as HTMLElement;
	document.body.append(container as unknown as Node);
	const lists: { name: string; items: Record<string, unknown>[] }[] = [];
	container.addEventListener('mmlist', (event) => lists.push((event as unknown as CustomEvent).detail));
	const e = {
		t: (key: string) => LABELS[key] ?? key,
		THEME: { DARK: 'dark' },
		deburr: (s: string) => s,
		fuzzy: { filter: (q: string, list: { haystack: string }[], o: { extract: (c: { haystack: string }) => string }) => list.filter((c) => inOrder(q, o.extract(c))).map((original) => ({ original, score: o.extract(original).startsWith(q) ? 1 : 0 })) },
		isFrameLikeElement: () => false,
		isLinearElement: () => false,
		isLineElement: () => false,
		isElbowArrow: () => false,
		hasStrokeColor: () => true,
		hasFillStyle: () => true,
		isTextElement: (el: { type: string }) => el.type === 'text',
		getSelectedGroupIds: () => [],
		getSelectedElementsByGroup: (els: unknown[]) => els,
		getFontString: () => '20px Excalifont',
		measureText: (text: string) => ({ width: text.length * 10, height: 25 }),
		DEFAULT_SIDEBAR: { name: 'default' },
		CANVAS_SEARCH_TAB: 'search',
		lodashDebounce: () => Object.assign(() => {}, { cancel() {} }),
	};
	const ed = {
		container,
		e,
		state: { theme: 'light', viewModeEnabled: false, selectedElementIds: {}, selectedGroupIds: {}, openDialog: null, openSidebar: null, contextMenu: null } as Record<string, any>,
		scene: {
			getNonDeletedElements: () => elements,
			getSelectedElements: (state: { selectedElementIds: Record<string, boolean> }) => elements.filter((el) => state.selectedElementIds[el.id]),
			getSceneNonce: () => 1,
			getNonDeletedElementsMap: () => new Map(),
		},
		host: { visibleElements: elements, editorInterface: { formFactor: 'desktop' } } as Record<string, any>,
		shown: new Set<string>(), shownVariant: new Map<string, string | undefined>(),
		properties: {},
		arrange: {},
		repaint() {},
	};
	ed.host.scene = ed.scene;
	return { ed: ed as unknown as Editor & typeof ed, lists };
}

test('the palette gives its rows before it opens: every available command by category in order, the first selected; a search keeps the matches', () => {
	const { ed, lists } = editor();
	startPalette(ed);
	const rows = lists.at(-1)!;
	assert.equal(rows.name, 'command-palette-results');
	const groups = [...new Set(rows.items.map((item) => item.group))];
	assert.deepEqual(groups, ['App', 'Export', 'Editor', 'Tools', 'Elements', 'Links']);
	assert.deepEqual(rows.items[0], { key: 'Dark mode', group: 'App', class: 'command-item item-selected', title: '', label: 'Dark mode', icon: 'Dark mode', shortcut: 'Dark mode' });
	assert.equal(rows.items.some((item) => item.label === 'Group selection'), false, 'group needs a selection of two');
	ed.state.openDialog = { name: 'commandPalette' };
	const input = document.createElement('input') as unknown as HTMLInputElement;
	const dialog = document.createElement('div');
	dialog.className = 'command-palette-dialog';
	dialog.append(input as unknown as Node);
	document.body.append(dialog);
	input.value = 'rect';
	assert.equal(paletteInput(ed, input), true);
	const found = lists.at(-1)!.items;
	assert.equal(found[0]!.label, 'Rectangle');
	assert.equal(found[0]!.class, 'command-item item-selected');
	assert.equal(found.every((item) => item.label !== 'Library'), true);
	const event = { key: 'ArrowDown', preventDefault() {} } as KeyboardEvent;
	assert.equal(paletteKey(ed, event), true);
	assert.equal(lists.at(-1)!.items.find((item) => item.class === 'command-item item-selected')?.label, found[1]!.label);
});

test("the search's rows: each match's preview around it and the match itself, under Texts, as the query is written", () => {
	const elements = [
		{ id: 'b', type: 'text', y: 50, text: 'Say hello', originalText: 'Say hello', textAlign: 'left', lineHeight: 1.25 },
		{ id: 'a', type: 'text', y: 10, text: 'Hello world', originalText: 'Hello world', textAlign: 'left', lineHeight: 1.25 },
	];
	const { ed, lists } = editor(elements);
	ed.state.openSidebar = { name: 'default', tab: 'search' };
	const input = document.createElement('input') as unknown as HTMLInputElement;
	const box = document.createElement('div');
	box.className = 'layer-ui__search';
	box.append(input as unknown as Node);
	document.body.append(box);
	input.value = 'hel';
	assert.equal(searchInput(ed, input), true);
	startSearch(ed);
	assert.deepEqual(lists.at(-1)!.items, [
		{ key: 'a0', group: 'Texts', class: 'layer-ui__result-item', preview: ['', 'lo world'], match: 'hel' },
		{ key: 'b4', group: 'Texts', class: 'layer-ui__result-item', preview: ['Say  ', 'lo'], match: 'hel' },
	]);
	assert.equal(ed.state.searchMatches.matches.length, 2);
	stopSearch(ed);
	assert.equal(ed.state.searchMatches, null);
});

test("the element menu shows the items whose predicates hold, a separator only between shown items, and the lock's label for the selection", () => {
	const { ed } = editor([{ id: 'r', type: 'rectangle', locked: true }]);
	ed.container.innerHTML = '<div class="popover context-menu-popover"><ul class="context-menu"><li data-testid="cut"><button class="context-menu-item"><div class="context-menu-item__label">Cut</div></button></li><hr><li data-testid="hyperlink"><button class="context-menu-item"><div class="context-menu-item__label">Add link</div></button></li><hr><li data-testid="sendBackward"><button class="context-menu-item"><div class="context-menu-item__label">Send backward</div></button></li><hr><li data-testid="toggleElementLock"><button class="context-menu-item"><div class="context-menu-item__label">Lock</div></button></li></ul></div>';
	ed.state.selectedElementIds = { r: true };
	ed.state.contextMenu = { top: 0, left: 0, items: [] };
	ed.host.editorInterface.formFactor = 'phone';
	showContextMenu(ed);
	const rows = [...ed.container.querySelectorAll('ul > *')] as unknown as HTMLElement[];
	assert.deepEqual(rows.map((row) => row.hidden), [false, false, false, false, true, true, false]);
	assert.equal(ed.container.querySelector('[data-testid="toggleElementLock"] .context-menu-item__label')!.textContent, 'Unlock');
});

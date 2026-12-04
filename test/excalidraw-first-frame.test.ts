import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { followContextMenu } from '../parts/excalidraw/context-menu.ts';
import type { Editor } from '../parts/excalidraw/state.ts';
import { followWelcome, showWelcome } from '../parts/excalidraw/toolbar.ts';

// Markless renders a declared state's arm again with the markup convert captured (the welcome screen shown, the context menu where it was
// captured): the editor writes its own look into what was inserted before the frame paints, not on its next frame.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, MutationObserver: window.MutationObserver, Element: window.Element, Node: window.Node, CustomEvent: window.CustomEvent, CSS: { escape: (s: string) => s } });

const settled = () => new Promise((resolve) => queueMicrotask(() => resolve(undefined)));

function editor(state: Record<string, unknown>, elements: unknown[] = []) {
	const container = document.createElement('div');
	document.body.replaceChildren(container);
	const ed = { container, state: { isLoading: false, showWelcomeScreen: true, zenModeEnabled: false, activeTool: { type: 'selection' }, preferredSelectionTool: { type: 'selection' }, ...state }, scene: { getElementsIncludingDeleted: () => elements, getNonDeletedElements: () => elements, getSelectedElements: () => [] }, shown: new Set<string>(), repaint() {} };
	return ed as unknown as Editor & { container: HTMLElement };
}

const WELCOME = '<div class="welcome-screen-center"><div class="welcome-screen-decor">Your drawings are saved in your browser\'s storage.</div></div>';

test('the welcome screen Markless renders again after a delete is hidden as it is inserted, deleted elements counting as drawn', async () => {
	const ed = editor({}, [{ id: 'a', isDeleted: true }]);
	followWelcome(ed);
	ed.container.insertAdjacentHTML('beforeend', WELCOME);
	await settled();
	for (const el of ed.container.querySelectorAll<HTMLElement>('.welcome-screen-center, .welcome-screen-decor')) assert.equal(el.style.display, 'none');
});

test('renderWelcomeScreen: shown on an empty scene with the preferred selection tool, not with another tool or in zen mode', () => {
	const ed = editor({});
	ed.container.innerHTML = WELCOME;
	showWelcome(ed);
	assert.equal((ed.container.querySelector('.welcome-screen-center') as HTMLElement).style.display, '');
	Object.assign(ed.state, { activeTool: { type: 'rectangle' } });
	showWelcome(ed);
	assert.equal((ed.container.querySelector('.welcome-screen-center') as HTMLElement).style.display, 'none');
	Object.assign(ed.state, { activeTool: { type: 'selection' }, zenModeEnabled: true });
	showWelcome(ed);
	assert.equal((ed.container.querySelector('.welcome-screen-center') as HTMLElement).style.display, 'none');
});

test('the context menu Markless inserts at its captured place is placed at the pointer as it is inserted', async () => {
	const ed = editor({ width: 1280, height: 800, contextMenu: { top: 478, left: 300, items: [] } });
	followContextMenu(ed);
	ed.container.insertAdjacentHTML('beforeend', '<div class="popover context-menu-popover" tabindex="-1" style="top: 300px; left: 700px;"><ul class="context-menu"></ul></div>');
	await settled();
	const menu = ed.container.querySelector<HTMLElement>('.context-menu-popover')!;
	assert.deepEqual([menu.style.left, menu.style.top], ['300px', '478px']);
});

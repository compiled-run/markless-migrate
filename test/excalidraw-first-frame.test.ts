import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { followContextMenu } from '../parts/excalidraw/context-menu.ts';
import type { Editor } from '../parts/excalidraw/state.ts';
import { showWelcome, welcomeBeforeStart } from '../parts/excalidraw/toolbar.ts';

// Markless renders a declared state's arm again with the markup convert captured (the welcome screen shown, the context menu where it was
// captured): the editor writes its own look into what was inserted before the frame paints, not on its next frame.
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

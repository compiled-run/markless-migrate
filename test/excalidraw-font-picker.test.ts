import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { catalog } from '../parts/excalidraw/font-picker.ts';
import { showMinimap } from '../parts/excalidraw/minimap.ts';
import type { Editor } from '../parts/excalidraw/state.ts';

// useFontCatalog's lists as the font picker shows them, and the minimap's toggle following minimapEnabled.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, CustomEvent: window.CustomEvent, requestAnimationFrame: () => 0 });

const FONT_FAMILY = { Virgil: 1, Helvetica: 2, Cascadia: 3, Excalifont: 5, Nunito: 6, 'Lilita One': 7, 'Comic Shanns': 8, 'Liberation Sans': 9 };
function editor(sceneFamilies: number[]) {
	const meta = (m: object = {}) => ({ metadata: m, fontFaces: [] });
	const registered = new Map<number, unknown>([
		[1, meta({ deprecated: true })], [2, meta({ deprecated: true })], [3, meta({ deprecated: true })], [5, meta()], [6, meta()], [7, meta()], [8, meta()], [9, meta({ private: true })],
	]);
	return { e: { FONT_FAMILY }, host: { fonts: { instance: { registered, getSceneFamilies: () => sceneFamilies } } } } as unknown as Editor;
}
const names = (fonts: readonly { text: string }[]) => fonts.map((font) => font.text);

test("the scene's fonts come first, then ours in their order; deprecated ones only when chosen; private ones never", () => {
	const { scene, available } = catalog(editor([8]), 8, '');
	assert.deepEqual([names(scene), names(available)], [['Comic Shanns'], ['Excalifont', 'Nunito', 'Lilita One']]);
	assert.deepEqual(names(catalog(editor([5]), 1, '').available), ['Nunito', 'Comic Shanns', 'Lilita One', 'Virgil']);
});

test('Quick search keeps the fonts whose name holds the term, any case', () => {
	const { scene, available } = catalog(editor([5]), 5, 'LI');
	assert.deepEqual([names(scene), names(available)], [['Excalifont'], ['Lilita One']]);
	assert.deepEqual(names([...catalog(editor([5]), 5, 'zzz').scene, ...catalog(editor([5]), 5, 'zzz').available]), []);
});

test("the minimap button's page toggle is told when minimapEnabled changes elsewhere (the context menu, the palette)", () => {
	document.body.innerHTML = '<div class="excalidraw"><button data-testid="button-minimap" aria-pressed="false"></button></div>';
	const container = document.querySelector('.excalidraw') as unknown as HTMLElement;
	const told: unknown[] = [];
	container.querySelector('button')!.addEventListener('mmset', (event) => told.push((event as CustomEvent).detail));
	const ed = { container, state: { minimapEnabled: true }, repaint() {} } as unknown as Editor;
	showMinimap(ed);
	assert.deepEqual(told, [true]);
});

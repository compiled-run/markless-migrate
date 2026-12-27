import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { applyLanguage, languageInput, startLanguage } from '../parts/excalidraw/i18n.ts';
import type { Editor } from '../parts/excalidraw/state.ts';

// The interface's language: each captured English string is set from the chosen locale by the key en.json gives it, a string two keys
// translate differently is left as captured, the labels the original composes are composed again, and English comes back as captured.
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, MutationObserver: window.MutationObserver, NodeFilter: window.NodeFilter, Text: window.Text, Element: window.Element, HTMLSelectElement: window.HTMLSelectElement });

const EN = { buttons: { close: 'Close', lightMode: 'Light mode', darkMode: 'Dark mode', systemMode: 'System mode' }, toolBar: { rectangle: 'Rectangle', lock: 'Keep selected tool active after drawing' }, element: { rectangle: 'Rectangle' }, helpDialog: { or: 'or' }, labels: { theme: 'Theme', liveCollaboration: 'Live collaboration...', drawingCanvas: 'Drawing canvas' }, colors: { black: 'Black', red: 'Red', transparent: 'Transparent' } };
const ID = { buttons: { close: 'Tutup', lightMode: 'Mode terang', darkMode: 'Mode gelap', systemMode: 'Mode sistem' }, toolBar: { rectangle: 'Persegi', lock: 'Biarkan alat aktif' }, element: { rectangle: 'Persegi panjang' }, helpDialog: { or: 'atau' }, labels: { theme: 'Tema', liveCollaboration: 'Kolaborasi langsung...', drawingCanvas: 'Kanvas' }, colors: { black: 'Hitam', red: 'Merah', transparent: 'Transparan' } };
const LOCALES: Record<string, object> = { en: EN, 'id-ID': ID };

function editor() {
	let current = { code: 'en', label: 'English' };
	const lookup = (data: object, key: string) => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], data) as string | undefined;
	const cached: string[] = [];
	const engine = {
		enLangData: EN,
		defaultLang: { code: 'en', label: 'English' },
		languages: [{ code: 'en', label: 'English' }, { code: 'id-ID', label: 'Bahasa Indonesia' }, { code: 'ar-SA', label: 'العربية', rtl: true }],
		getLanguage: () => current,
		setLanguage: async (lang: { code: string; rtl?: boolean }) => {
			current = lang as typeof current;
			document.documentElement.dir = lang.rtl ? 'rtl' : 'ltr';
			document.documentElement.lang = lang.code;
		},
		t: (key: string) => lookup(LOCALES[current.code] ?? EN, key) ?? lookup(EN, key) ?? key,
		getShortcutFromShortcutName: () => 'Shift+Option+D',
		languageKeys: { regions: { 'Modal Dialog command-palette-dialog': { keys: { Rectangle: 'toolBar.rectangle' }, untranslated: ['Close'], fixedAtLoad: [] } } },
		languageDetector: { cacheUserLanguage: (code: string) => void cached.push(code), detect: () => cached.at(-1) ?? 'en' },
	};
	return { ed: { e: engine, toolChanged() {}, repaint() {} } as unknown as Editor, cached };
}

const PAGE = `<div class="excalidraw">
<button data-testid="toolbar-rectangle" title="Rectangle — R or 2" aria-label="Rectangle" aria-keyshortcuts="R or 2"></button>
<button data-testid="toolbar-lock" title="Keep selected tool active after drawing — Q" aria-label="Keep selected tool active after drawing"></button>
<label>Theme</label><div class="RadioGroup"><div class="RadioGroup__choice" title="Light mode - Shift+Option+D"><input aria-label="Light mode - Shift+Option+D" type="radio" name="theme"></div>
<div class="RadioGroup__choice" title="Dark mode - Shift+Option+D"><input aria-label="Dark mode - Shift+Option+D" type="radio" name="theme"></div>
<div class="RadioGroup__choice" title="System mode"><input aria-label="System mode" type="radio" name="theme"></div></div>
<span class="kind"> Rectangle </span><button class="close"> Close </button><span class="name">Untitled drawing</span>
<select class="dropdown-select dropdown-select__language"><option value="en">English</option><option value="id-ID">Bahasa Indonesia</option><option value="ar-SA">العربية</option></select></div>`;

const $ = (selector: string) => document.querySelector(selector)!;

test('choosing a language sets each captured string from its key, composes the composed labels, and leaves strings two keys disagree on', async () => {
	document.body.innerHTML = PAGE;
	const { ed, cached } = editor();
	const select = $('select') as unknown as HTMLSelectElement;
	select.value = 'id-ID';
	assert.equal(languageInput(ed, select as unknown as Element), true);
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.deepEqual(cached, ['id-ID']);
	assert.equal($('.close').textContent, ' Tutup ');
	assert.equal($('label').textContent, 'Tema');
	assert.equal($('.kind').textContent, ' Rectangle ');
	assert.equal($('.name').textContent, 'Untitled drawing');
	assert.deepEqual(['title', 'aria-label', 'aria-keyshortcuts'].map((name) => $('[data-testid="toolbar-rectangle"]').getAttribute(name)), ['Persegi — R atau 2', 'Persegi', 'R atau 2']);
	assert.equal($('[data-testid="toolbar-lock"]').getAttribute('title'), 'Biarkan alat aktif — Q');
	assert.deepEqual([...document.querySelectorAll('.RadioGroup input')].map((input) => input.getAttribute('aria-label')), ['Mode terang - Shift+Option+D', 'Mode gelap - Shift+Option+D', 'Mode sistem']);
	assert.equal(document.documentElement.lang, 'id-ID');
});

test('English comes back as captured; a string its owner wrote since is taken as the new English', async () => {
	document.body.innerHTML = PAGE;
	const { ed } = editor();
	await applyLanguage(ed, 'id-ID');
	$('.name').textContent = 'Close';
	await applyLanguage(ed, 'en');
	assert.equal($('.close').textContent, ' Close ');
	assert.equal($('[data-testid="toolbar-rectangle"]').getAttribute('title'), 'Rectangle — R or 2');
	assert.equal($('.name').textContent, 'Close');
	await applyLanguage(ed, 'id-ID');
	assert.equal($('.name').textContent, 'Tutup');
	assert.equal(($('select') as unknown as HTMLSelectElement).value, 'id-ID');
});

test('a right-to-left language sets the document direction as setLanguage does; an unknown code falls back to English', async () => {
	document.body.innerHTML = PAGE;
	const { ed } = editor();
	await applyLanguage(ed, 'ar-SA');
	assert.equal(document.documentElement.dir, 'rtl');
	await applyLanguage(ed, 'xx-XX');
	assert.deepEqual([document.documentElement.dir, document.documentElement.lang], ['ltr', 'en']);
});

test("in a dialog the original's recorded key picks among en.json's keys, and a string it keeps in English stays English there only", async () => {
	document.body.innerHTML = `${PAGE}<div class="Modal Dialog command-palette-dialog"><span class="kind"> Rectangle </span><span class="close">Close</span></div>`;
	const { ed } = editor();
	await applyLanguage(ed, 'id-ID');
	assert.deepEqual([...document.querySelectorAll('.kind')].map((el) => el.textContent), [' Rectangle ', ' Persegi ']);
	assert.deepEqual([...document.querySelectorAll('.close')].map((el) => el.textContent), [' Tutup ', 'Close']);
});

test("a palette swatch's label is the colour's name in the language, then the hex and hotkey as captured", async () => {
	document.body.innerHTML = `<div class="color-picker-content--default"><button data-testid="color-black" title="Black #1e1e1e — r" aria-label="Black — r"></button><button data-testid="color-transparent" title="Transparent — q" aria-label="Transparent — q"></button></div>${PAGE}`;
	const { ed } = editor();
	const select = $('select') as unknown as HTMLSelectElement;
	select.value = 'id-ID';
	languageInput(ed, select as unknown as Element);
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.deepEqual([$('[data-testid="color-black"]').getAttribute('title'), $('[data-testid="color-black"]').getAttribute('aria-label'), $('[data-testid="color-transparent"]').getAttribute('aria-label')], ['Hitam #1e1e1e — r', 'Hitam — r', 'Transparan — q']);
});

test("ShareDialog's headings are labels.liveCollaboration without its dots, as ShareDialog composes them", async () => {
	document.body.innerHTML = `${PAGE}<div class="Modal Dialog"><div class="ShareDialog"><div class="ShareDialog__picker__header">Live collaboration</div><h3 class="ShareDialog__active__header">Live collaboration</h3></div></div>`;
	const { ed } = editor();
	await applyLanguage(ed, 'id-ID');
	assert.deepEqual([...document.querySelectorAll('.ShareDialog [class$="__header"]')].map((el) => el.textContent), ['Kolaborasi langsung', 'Kolaborasi langsung']);
	await applyLanguage(ed, 'en');
	assert.equal($('.ShareDialog__picker__header').textContent, 'Live collaboration');
});

test("a language detected at load is the one the canvas is first rendered in: its fallback text is in it, though nothing has been drawn", async () => {
	document.body.innerHTML = `${PAGE}<canvas class="excalidraw__canvas interactive">Drawing canvas</canvas>`;
	const { ed, cached } = editor();
	cached.push('id-ID');
	Object.assign(ed, { interactive: $('canvas.interactive') });
	await startLanguage(ed);
	assert.equal($('canvas.interactive').textContent, 'Kanvas');
});

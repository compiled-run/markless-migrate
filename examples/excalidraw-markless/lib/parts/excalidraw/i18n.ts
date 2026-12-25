// The interface's language: excalidraw-app's language detection and LanguageList, the engine's setLanguage (its locale files are chunks
// loaded on demand), and the captured English text and labels set from the chosen locale by the key en.json gives each string.
import { setState, type Editor } from './state.ts';
import { TOOLS } from './toolbar.ts';
import { writeCanvasLabel } from './render.ts';

const SELECT = 'select.dropdown-select__language';
const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'aria-keyshortcuts'] as const;
// Inside these the text is the scene's or the user's, never the interface's; a canvas's own text is written when it renders (render.ts).
const SKIP = 'script, style, textarea, svg, canvas, .excalidraw-wysiwyg';
// actionZindex's four panel buttons in the panel's order: each title's key and shortcut (macOS, elsewhere).
const LAYERS = [['labels.sendToBack', 'CtrlOrCmd+Alt+[', 'CtrlOrCmd+Shift+['], ['labels.sendBackward', 'CtrlOrCmd+[', 'CtrlOrCmd+['], ['labels.bringForward', 'CtrlOrCmd+]', 'CtrlOrCmd+]'], ['labels.bringToFront', 'CtrlOrCmd+Alt+]', 'CtrlOrCmd+Shift+]']] as const;

/** What deploy/excalidraw/language-keys.ts recorded from the original, by the dialog a string sits in: the key it uses where en.json has several, and the strings it shows in English in every language. */
interface Recorded {
	readonly regions: Readonly<Record<string, { readonly keys: Readonly<Record<string, string>>; readonly untranslated: readonly string[]; readonly fixedAtLoad: readonly string[] }>>;
}
// What the strings the app fixes when it mounts (its palette commands) read in the language it started in.
const atStart = new Map<string, string>();
const regionOf = (element: Element | null) => element?.closest('.Modal')?.className.trim() ?? 'page';

interface Language {
	readonly code: string;
	readonly label: string;
	readonly rtl?: boolean;
}

/** A captured string and what this part last wrote in its place: a different value means its owner wrote it since. */
interface Seen {
	english: string;
	written: string;
}

const texts = new WeakMap<Text, Seen>();
const attributes = new WeakMap<Element, Map<string, Seen>>();
let keysByEnglish: Map<string, readonly string[]> | undefined;
let observer: MutationObserver | undefined;
// The page has one editor; the observer works for the one that set the language last.
let active: Editor | undefined;

/** en.json flattened: each English string with the keys that give it. */
function index(ed: Editor): Map<string, readonly string[]> {
	if (keysByEnglish) return keysByEnglish;
	const found = new Map<string, string[]>();
	const walk = (node: Record<string, unknown>, path: string) => {
		for (const [key, value] of Object.entries(node)) {
			const full = path ? `${path}.${key}` : key;
			if (typeof value === 'string') found.set(value, [...(found.get(value) ?? []), full]);
			else if (value && typeof value === 'object') walk(value as Record<string, unknown>, full);
		}
	};
	walk(ed.e.enLangData, '');
	keysByEnglish = found;
	return found;
}

/**
 * The chosen language's string for an English one where it sits: none for the original's own English; the key recorded for that dialog
 * where en.json has several; else its key's translation, when every key en.json has for it translates alike.
 */
function translate(ed: Editor, english: string, element: Element | null): string | undefined {
	const trimmed = english.trim();
	const keys = trimmed && index(ed).get(trimmed);
	if (!keys) return undefined;
	const recorded = (ed.e.languageKeys as Recorded).regions[regionOf(element)];
	if (recorded?.untranslated.includes(trimmed)) return undefined;
	if (recorded?.fixedAtLoad.includes(trimmed)) {
		const fixed = atStart.get(trimmed);
		return fixed === undefined ? undefined : english.replace(trimmed, fixed);
	}
	const chosen = recorded?.keys[trimmed];
	const translations = new Set((chosen ? [chosen] : keys).map((key) => ed.e.t(key)));
	if (translations.size !== 1) return undefined;
	const [value] = translations;
	return value ? english.replace(trimmed, value) : undefined;
}

// Texts the original composes from a key: ShareDialog's headings are labels.liveCollaboration without its dots.
const COMPOSED_TEXT: readonly (readonly [selector: string, key: string, compose: (text: string) => string])[] = [
	['.ShareDialog__picker__header, .ShareDialog__active__header', 'labels.liveCollaboration', (text) => text.replace(/\./g, '')],
];

/** A text the original composes from a key, in the current language, when it reads as that key composes it in English. */
function composedText(ed: Editor, node: Text, english: string): string | undefined {
	const trimmed = english.trim();
	for (const [selector, key, compose] of COMPOSED_TEXT) {
		if (!node.parentElement?.matches(selector)) continue;
		const en = key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], ed.e.enLangData);
		if (typeof en === 'string' && compose(en) === trimmed) return english.replace(trimmed, compose(ed.e.t(key)));
	}
	return undefined;
}

function setText(ed: Editor, node: Text): void {
	const seen = texts.get(node);
	const english = seen && seen.written === node.data ? seen.english : node.data;
	const next = composedText(ed, node, english) ?? translate(ed, english, node.parentElement) ?? english;
	texts.set(node, { english, written: next });
	if (node.data !== next) node.data = next;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The labels the original composes from several strings, as their components compose them: Tools.tsx's tool buttons (getToolShortcut),
 * LockButton, the theme choices of MainMenu's DefaultItems.ToggleTheme, PickerColorList's swatches and ColorInput's eye dropper trigger. Undefined for any other element.
 */
function composed(ed: Editor, element: Element, name: string, english: string): string | undefined {
	const { e } = ed;
	// PickerColorList's swatch: the colour's name, then its hex and hotkey as captured.
	const swatch = element.matches('.color-picker-content--default > button[data-testid^="color-"]') ? element.getAttribute('data-testid') : null;
	const colorName = swatch && (name === 'title' || name === 'aria-label') ? swatch.slice('color-'.length).replace(/\d+/, '') : undefined;
	const enName = colorName ? (e.enLangData as { colors: Record<string, string> }).colors[colorName] : undefined;
	if (enName && english.startsWith(enName)) return e.t(`colors.${colorName}`) + english.slice(enName.length);
	const testId = element.getAttribute('data-testid');
	const type = testId?.startsWith('toolbar-') ? testId.slice('toolbar-'.length) : undefined;
	if (type === 'lock') return name === 'title' ? `${e.t('toolBar.lock')} — Q` : name === 'aria-label' ? e.t('toolBar.lock') : undefined;
	const tool = type ? TOOLS[type] : undefined;
	if (type && tool?.letters[0]) {
		const letter = capitalize(tool.letters[0]);
		const shortcut = tool.numeric !== undefined ? `${letter} ${e.t('helpDialog.or')} ${tool.numeric}` : letter;
		const label = capitalize(e.t(`toolBar.${type}`));
		return name === 'title' ? `${label} — ${shortcut}` : name === 'aria-label' ? label : name === 'aria-keyshortcuts' ? shortcut : undefined;
	}
	// actionChangeFillStyle's first choice: Hachure (or Zigzag) with the Alt-click shortcut.
	if (element.matches('[data-testid="fill-hachure"]') && (name === 'title' || name === 'aria-label')) {
		const labels = (e.enLangData as { labels: Record<string, string> }).labels;
		const click = ` (${e.getShortcutKey('Alt-Click')})`;
		const key = ['hachure', 'zigzag'].find((k) => english === `${labels[k]}${click}`);
		if (key) return `${e.t(`labels.${key}`)}${click}`;
	}
	// ColorInput's eye dropper trigger: labels.eyeDropper, then the shortcuts with an English "or".
	if (element.matches('.excalidraw-eye-dropper-trigger') && name === 'title') return `${e.t('labels.eyeDropper')} — ${e.KEYS.I.toLocaleUpperCase()} or ${e.getShortcutKey('Alt')} `;
	if (element.matches('.zIndexButton') && name === 'title') {
		const layer = LAYERS[[...element.parentElement!.querySelectorAll('.zIndexButton')].indexOf(element)];
		return layer && `${e.t(layer[0])} — ${e.getShortcutKey(e.isDarwin ? layer[1] : layer[2])}`;
	}
	const choice = element.closest('.RadioGroup__choice');
	const input = choice?.querySelector('input[name="theme"]');
	if (!choice || !input || (name !== 'title' && name !== 'aria-label')) return undefined;
	const index = [...choice.parentElement!.children].indexOf(choice);
	const shortcut = e.getShortcutFromShortcutName('toggleTheme');
	return [`${e.t('buttons.lightMode')} - ${shortcut}`, `${e.t('buttons.darkMode')} - ${shortcut}`, e.t('buttons.systemMode')][index];
}

function setAttributes(ed: Editor, element: Element): void {
	let seen = attributes.get(element);
	for (const name of ATTRIBUTES) {
		const value = element.getAttribute(name);
		if (value === null) continue;
		seen ??= new Map();
		const before = seen.get(name);
		const english = before && before.written === value ? before.english : value;
		const next = composed(ed, element, name, english) ?? translate(ed, english, element) ?? english;
		seen.set(name, { english, written: next });
		if (value !== next) element.setAttribute(name, next);
	}
	if (seen) attributes.set(element, seen);
}

/** Every interface string under the node, in the current language. */
function setAll(ed: Editor, root: Node): void {
	if (root instanceof Text) {
		if (!root.parentElement?.closest(SKIP)) setText(ed, root);
		return;
	}
	if (!(root instanceof Element) || root.closest(SKIP)) return;
	setAttributes(ed, root);
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (node) => (node instanceof Element && node.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node instanceof Text) setText(ed, node);
		else setAttributes(ed, node as Element);
	}
}

/** Markless renders captured English into the page as states change: what it adds is set in the current language too. */
function follow(): void {
	if (observer) return;
	observer = new MutationObserver((records) => {
		const ed = active;
		if (!ed || ed.e.getLanguage().code === ed.e.defaultLang.code) return;
		for (const record of records) {
			if (record.type === 'childList') for (const node of record.addedNodes) setAll(ed, node);
			else if (record.type === 'characterData' && record.target instanceof Text) setAll(ed, record.target);
			else if (record.type === 'attributes' && record.target instanceof Element && !record.target.closest(SKIP)) setAttributes(ed, record.target);
		}
	});
	observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...ATTRIBUTES] });
}

/**
 * InitializeApp's setLanguage, then the whole interface again in that language; the list shows it as chosen. A language chosen in the
 * list is App.updateLanguage's update; the one the app starts in is set before the app first renders, so it is no update of the state.
 */
export async function applyLanguage(ed: Editor, code: string, atStart = false): Promise<void> {
	const { e } = ed;
	const language: Language = e.languages.find((lang: Language) => lang.code === code) || e.defaultLang;
	await e.setLanguage(language);
	active = ed;
	if (language.code !== e.defaultLang.code) follow();
	setAll(ed, document.body);
	for (const select of document.querySelectorAll<HTMLSelectElement>(SELECT)) select.value = language.code;
	// App.updateLanguage's setAppState({}): an update, so a save; at start the app renders in the language with its first state.
	if (!atStart) setState(ed, {});
	ed.toolChanged();
	ed.repaint();
}

/** language-detector's getPreferredLanguage: the detected language's first listed match, else English. */
function preferredLanguage(ed: Editor): string {
	const { e } = ed;
	const detected = e.languageDetector.detect();
	const language = Array.isArray(detected) ? detected[0] : detected;
	return (language ? e.languages.find((lang: Language) => lang.code.startsWith(language))?.code : null) || e.defaultLang.code;
}

/** The app's language at start (appLangCodeAtom), cached as useAppLangCode does. */
export async function startLanguage(ed: Editor): Promise<void> {
	const code = preferredLanguage(ed);
	ed.e.languageDetector.cacheUserLanguage(code);
	// InitializeApp's setLanguage runs for English too, and sets <html dir>.
	if (code === ed.e.defaultLang.code) {
		await ed.e.setLanguage(ed.e.defaultLang);
		return;
	}
	await ed.e.setLanguage(ed.e.languages.find((lang: Language) => lang.code === code) || ed.e.defaultLang);
	for (const region of Object.values((ed.e.languageKeys as Recorded).regions)) {
		for (const english of region.fixedAtLoad) {
			const keys = index(ed).get(english) ?? [];
			const translations = new Set(keys.map((key) => ed.e.t(key)));
			if (translations.size === 1) atStart.set(english, [...translations][0]!);
		}
	}
	await applyLanguage(ed, code, true);
	// InitializeApp renders the app once the detected language is set: the canvas is first rendered in it.
	writeCanvasLabel(ed);
}

/** LanguageList's onChange: the chosen code becomes the app's language and is cached. */
export function languageInput(ed: Editor, target: Element): boolean {
	if (!(target instanceof HTMLSelectElement) || !target.matches(SELECT)) return false;
	ed.e.languageDetector.cacheUserLanguage(target.value);
	// The app renders again with the new code at once, a props update (its onChange, and so the save, come before the locale file arrives).
	setState(ed, {});
	ed.repaint();
	void applyLanguage(ed, target.value);
	return true;
}

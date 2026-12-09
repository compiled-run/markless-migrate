// Records, from the original itself, which captured English strings its t() calls give and with which key: each state is opened in
// English and in other languages (chosen from the menu after load, as a visitor does, and detected at load), the strings are read in
// document order, and a string's translations pick the one en.json key that gives all of them. A string the original shows in English
// in every language chosen after load is its own (or fixed when the app mounted: translated only when the language is detected at load).
// Strings are told apart by the dialog they sit in (the closest .Modal's class): one English string can be t() output in a menu and an
// app constant in the palette.
// Usage: node deploy/excalidraw/language-keys.ts <old url>   (writes examples/excalidraw-markless/lib/site/excalidraw-language-keys.json)
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';

const [url = 'http://127.0.0.1:4560/'] = process.argv.slice(2);
const app = join(import.meta.dirname, '../../examples/excalidraw-markless');
const locales = join(app, 'vendor/excalidraw/packages/excalidraw/locales');
const LANGUAGES = ['id-ID', 'de-DE'];

const drag = async (page: Page, x0: number, y0: number, x1: number, y1: number) => {
	await page.mouse.move(x0, y0);
	await page.mouse.down();
	for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
	await page.mouse.up();
};
const STATES: Record<string, (page: Page) => Promise<void>> = {
	start: async () => {},
	'main menu': (page) => page.click('[data-testid="main-menu-trigger"]'),
	preferences: async (page) => {
		await page.click('[data-testid="main-menu-trigger"]');
		await page.click('.dropdown-menu__submenu-trigger');
	},
	'rectangle tool': (page) => page.click('[data-testid="toolbar-rectangle"]'),
	'text tool': (page) => page.click('[data-testid="toolbar-text"]'),
	'arrow selected': async (page) => {
		await page.click('[data-testid="toolbar-arrow"]');
		await drag(page, 400, 300, 640, 480);
	},
	'three shapes selected': async (page) => {
		for (const [tool, x] of [['rectangle', 300], ['ellipse', 460], ['diamond', 700]] as const) {
			await page.click(`[data-testid="toolbar-${tool}"]`);
			await drag(page, x, 300, x + 100, 400);
		}
		await drag(page, 250, 250, 850, 470);
	},
	help: (page) => page.keyboard.press('Shift+Slash'),
	palette: (page) => page.keyboard.press('ControlOrMeta+/'),
	'export image': async (page) => {
		await page.click('[data-testid="main-menu-trigger"]');
		await page.click('[data-testid="image-export-button"]');
	},
	'save to': async (page) => {
		await page.click('[data-testid="main-menu-trigger"]');
		await page.click('[data-testid="json-export-button"]');
	},
	'reset the canvas': async (page) => {
		await page.click('[data-testid="main-menu-trigger"]');
		await page.click('[data-testid="clear-canvas-button"]');
	},
	'find on canvas': async (page) => {
		await page.click('[data-testid="main-menu-trigger"]');
		await page.click('[data-testid="search-menu-button"]');
	},
	'zoom menu': (page) => page.click('[data-testid="zoom-menu-trigger"]'),
	'more tools': (page) => page.click('.App-toolbar__extra-tools-trigger'),
	// Start session opens a socket to the room server and reads the room's store: both blocked (ROOM_HOSTS).
	'collab session': async (page) => {
		// The welcome screen's third item: Live collaboration (Open, Help, then it).
		await page.locator('.welcome-screen-menu-item').nth(2).click();
		await page.click('.ShareDialog__picker__button button');
	},
};

// Live collaboration's hosts: nothing this script runs may reach them.
const ROOM_HOSTS = /(^|\.)(excalidraw\.com|firebaseio\.com|firebaseapp\.com|appspot\.com|cloudfunctions\.net|googleapis\.com)$/;

interface Found {
	readonly region: string;
	readonly value: string;
}

async function read(language: string, state: string, chosen: boolean): Promise<Found[]> {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
		await page.route((u) => ROOM_HOSTS.test(u.hostname), (route) => route.abort());
		await page.routeWebSocket((u) => ROOM_HOSTS.test(u.hostname), (socket) => void socket.close());
		if (!chosen) await page.addInitScript((code) => localStorage.setItem('i18nextLng', code), language);
		await page.goto(url, { waitUntil: 'load' });
		await page.waitForSelector('canvas.excalidraw__canvas.interactive');
		await page.waitForTimeout(1500);
		page.setDefaultTimeout(4000);
		if (chosen) {
			await page.click('[data-testid="main-menu-trigger"]');
			await page.selectOption('select.dropdown-select__language', language);
			await page.waitForTimeout(1200);
			await page.keyboard.press('Escape');
			await page.waitForTimeout(300);
		}
		await STATES[state]!(page);
		await page.waitForTimeout(800);
		return await page.evaluate(() => {
			const found: { region: string; value: string }[] = [];
			const region = (el: Element) => el.closest('.Modal')?.className.trim() ?? 'page';
			const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (node) => (node instanceof Element && node.matches('script, style, svg, option, textarea') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				if (node instanceof Text) {
					if (node.data.trim() && node.parentElement) found.push({ region: region(node.parentElement), value: node.data.trim() });
				} else if (node instanceof Element) {
					for (const name of ['aria-label', 'title', 'placeholder']) {
						const value = node.getAttribute(name);
						if (value?.trim()) found.push({ region: region(node), value: value.trim() });
					}
				}
			}
			return found;
		});
	} finally {
		await browser.close();
	}
}

const flat = (node: Record<string, unknown>, path = '', out = new Map<string, string>()) => {
	for (const [key, value] of Object.entries(node)) {
		const full = path ? `${path}.${key}` : key;
		if (typeof value === 'string') out.set(full, value);
		else if (value && typeof value === 'object') flat(value as Record<string, unknown>, full, out);
	}
	return out;
};
const load = async (code: string) => flat(JSON.parse(await readFile(join(locales, `${code}.json`), 'utf8')) as Record<string, unknown>);
const en = await load('en');
const translations = Object.fromEntries(await Promise.all(LANGUAGES.map(async (code) => [code, await load(code)] as const)));
const keysOf = new Map<string, string[]>();
for (const [key, value] of en) keysOf.set(value, [...(keysOf.get(value) ?? []), key]);

// region + English -> language -> what the original showed in its place, with the language chosen after load and detected at load
const seen = new Map<string, Map<string, Set<string>>>();
const atLoad = new Map<string, Map<string, Set<string>>>();
const skipped: string[] = [];
for (const state of Object.keys(STATES)) {
	const english = await read('en', state, false).catch(() => null);
	if (!english) {
		skipped.push(`${state}: could not be opened`);
		continue;
	}
	for (const code of LANGUAGES) {
		for (const [chosen, into] of [[true, seen], [false, atLoad]] as const) {
			const other = await read(code, state, chosen).catch(() => null);
			if (!other || other.length !== english.length) {
				skipped.push(`${state} in ${code}${chosen ? '' : ' at load'}: ${other ? `${other.length} strings against ${english.length}` : 'could not be opened'}`);
				continue;
			}
			english.forEach(({ region, value }, i) => {
				if (!keysOf.has(value)) return;
				const id = `${region}\u0000${value}`;
				const byLanguage = into.get(id) ?? new Map<string, Set<string>>();
				byLanguage.set(code, (byLanguage.get(code) ?? new Set()).add(other[i]!.value));
				into.set(id, byLanguage);
			});
		}
	}
}

const regions: Record<string, { keys: Record<string, string>; untranslated: string[]; fixedAtLoad: string[] }> = {};
const unresolved: string[] = [];
for (const [id, byLanguage] of seen) {
	const [region, value] = id.split('\u0000') as [string, string];
	const entry = (regions[region] ??= { keys: {}, untranslated: [], fixedAtLoad: [] });
	const candidates = keysOf.get(value)!;
	// The original's own English: it stays in every language where some candidate key would have changed it.
	const kept = [...byLanguage].every(([code, shown]) => shown.size === 1 && shown.has(value)) && [...byLanguage.keys()].some((code) => candidates.some((key) => (translations[code]!.get(key) || value) !== value));
	if (kept) {
		const loaded = atLoad.get(id);
		if (loaded && [...loaded].some(([, shown]) => !shown.has(value))) entry.fixedAtLoad.push(value);
		else entry.untranslated.push(value);
		continue;
	}
	const fits = candidates.filter((key) => [...byLanguage].every(([code, shown]) => shown.size === 1 && shown.has(translations[code]!.get(key) || value)));
	if (fits.length === 1 && candidates.length > 1) entry.keys[value] = fits[0]!;
	else if (fits.length === 0) unresolved.push(`${region}: "${value}" shown as ${[...byLanguage].map(([code, shown]) => `${code} ${[...shown].join(' / ')}`).join(', ')}`);
}

const out = join(app, 'lib/site/excalidraw-language-keys.json');
await writeFile(out, `${JSON.stringify({ source: url, languages: LANGUAGES, states: Object.keys(STATES), regions }, null, '\t')}\n`);
console.log(`${seen.size} strings in ${Object.keys(regions).length} regions; keys chosen for ${Object.values(regions).reduce((n, r) => n + Object.keys(r.keys).length, 0)}, the original's own English ${Object.values(regions).reduce((n, r) => n + r.untranslated.length, 0)}`);
if (skipped.length) console.log(`not compared:\n  ${skipped.join('\n  ')}`);
if (unresolved.length) console.log(`no single key fits:\n  ${unresolved.join('\n  ')}`);

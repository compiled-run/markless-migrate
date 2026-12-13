// A page that writes shortcuts by the visitor's platform, as many editors do: "Open Cmd+O" and "Export Cmd+Shift+E" on a Mac
// and an iPhone, "Open Ctrl+O" and "Export Ctrl+Shift+E" elsewhere, and a panel a click reveals whose button is named
// "Send to back — Cmd+Option+[" on a Mac and "Send to back — Ctrl+Shift+[" elsewhere, in its title. Loaded and its declared
// state reached as each pinned platform, the platforms fall into two classes and what differs is learned, the panel's
// title included; the port writes each text for each class, and the head script picks the visitor's before the first paint.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { body, outer, parseDocument } from '../src/convert/dom.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';
import { aligned, holdsPlatformText, platformHead, platformText, platformValues, platformWriting, textByClass, writePlatformText, type PlatformText } from '../src/convert/platform-text.ts';
import { capturePlatforms, pinPlatform, type PlatformCapture } from '../src/convert/platforms.ts';

const PAGE = `<!doctype html><html><head><title>Editor</title></head><body><main><p id="open"></p><p id="export"></p><p>Save your work</p><button type="button" id="shape">Shape</button><section id="panel"></section><button type="button" id="color">Color</button><div id="popover"></div></main><script>
const mac = /Mac|iPod|iPhone|iPad/.test(navigator.platform);
const key = mac ? 'Cmd' : 'Ctrl';
document.getElementById('open').textContent = 'Open ' + key + '+O';
document.getElementById('export').textContent = 'Export ' + key + '+Shift+E';
document.getElementById('shape').addEventListener('click', () => {
	document.getElementById('panel').innerHTML = '<button type="button" title="Send to back — ' + (mac ? 'Cmd+Option+[' : 'Ctrl+Shift+[') + '">Back</button>';
});
document.getElementById('color').addEventListener('click', () => {
	document.getElementById('popover').innerHTML = '<button type="button" id="shade">Shade</button>';
	document.getElementById('shade').addEventListener('click', () => {
		document.getElementById('popover').insertAdjacentHTML('beforeend', '<button type="button" title="Pick color from canvas — ' + key + '+I">Pick</button>');
	});
});
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'shape-chosen', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Shape', nth: 0 } }] },
	// Reached with its popover open first: the steps act inside what `open` shows.
	{ name: 'shade-chosen', routes: '^/$', open: { role: 'button', name: 'Color', nth: 0 }, steps: [{ action: 'click', target: { role: 'button', name: 'Shade', nth: 0 } }] },
];

let site: Server;
let browser: Browser;
let capture: PlatformCapture;
let dir: string;
before(async () => {
	site = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
	browser = await chromium.launch();
	dir = await mkdtemp(join(tmpdir(), 'convert-platforms-'));
	capture = await capturePlatforms(browser, `http://127.0.0.1:${(site.address() as AddressInfo).port}`, '/', dir, STATES, STATES);
});
after(async () => {
	await browser.close();
	site.close();
	await rm(dir, { recursive: true, force: true });
});

const loadOf = (platform: string) => capture.pinned.find((p) => p.platform === platform)!.texts;

test('loaded and its declared state reached as each pinned platform, the page falls into a Mac class and an other class, the revealed title included', () => {
	assert.deepEqual(loadOf('MacIntel'), ['Open Cmd+O', 'Export Cmd+Shift+E', 'Save your work', 'Shape', 'Color']);
	assert.deepEqual(loadOf('Win32'), ['Open Ctrl+O', 'Export Ctrl+Shift+E', 'Save your work', 'Shape', 'Color']);
	const mac = capture.states.find((s) => s.platform === 'MacIntel')!.states.find((s) => s.name === 'shape-chosen')!.texts;
	assert.ok(mac.includes('Send to back — Cmd+Option+['), JSON.stringify(mac));
	assert.deepEqual(capture.states.map((s) => s.platform).sort(), ['MacIntel', 'Win32'], 'one platform of each class, a Mac and Windows among them');
	const known = platformText(capture, loadOf('MacIntel'))!;
	assert.deepEqual(known.classes.map((c) => [...c].sort()), [['MacIntel', 'iPhone'], ['Linux x86_64', 'Win32']]);
	assert.deepEqual(textByClass('Send to back — Cmd+Option+[', known), ['Send to back — Cmd+Option+[', 'Send to back — Ctrl+Shift+[']);
	assert.deepEqual(known.words, [['Cmd', 'Ctrl'], ['Option', 'Shift']], 'converting on a Mac, Option becomes Shift wherever it stands');
});

test('converting on Linux, a word that changes in one text and stays in another is not learned as a word; each text seen is still written by platform', () => {
	const known = platformText(capture, loadOf('Linux x86_64'))!;
	assert.deepEqual(known.classes[0]!.slice().sort(), ['Linux x86_64', 'Win32'], 'the first class is the one the page convert writes from');
	assert.deepEqual(known.words, [['Ctrl', 'Cmd']], 'Shift became Option in one text and stayed Shift in another');
	assert.deepEqual(textByClass('Send to back — Ctrl+Shift+[', known), ['Send to back — Ctrl+Shift+[', 'Send to back — Cmd+Option+['], 'the whole text as seen');
	assert.deepEqual(textByClass('Export Ctrl+Shift+E', known), ['Export Ctrl+Shift+E', 'Export Cmd+Shift+E']);
});

const MAC_HOST: PlatformCapture = {
	route: '/',
	pinned: [
		{ platform: 'MacIntel', texts: ['Open Cmd+O', 'Help ?'] },
		{ platform: 'Win32', texts: ['Open Ctrl+O', 'Help ?'] },
		{ platform: 'Linux x86_64', texts: ['Open Ctrl+O', 'Help ?'] },
		{ platform: 'iPhone', texts: ['Open Cmd+O', 'Help ?'] },
	],
	states: [],
};

test('a text holding a platform word is written for each class; one holding none, or a word inside another, is left alone', () => {
	const known = platformText(MAC_HOST, ['Open Cmd+O', 'Help ?'])!;
	assert.deepEqual(known.classes, [['MacIntel', 'iPhone'], ['Win32', 'Linux x86_64']]);
	assert.deepEqual(textByClass('Export Cmd+Shift+E', known), ['Export Cmd+Shift+E', 'Export Ctrl+Shift+E']);
	assert.equal(textByClass('Help ?', known), undefined);
	assert.equal(textByClass('Cmdlet runner', known), undefined, 'a word is matched whole');
	const doc = parseDocument('<!doctype html><html><head></head><body><button>Open <kbd>Cmd+O</kbd></button><textarea>Cmd+O</textarea><p>Plain</p></body></html>');
	assert.equal(writePlatformText(body(doc), known), 1);
	assert.equal(outer(body(doc)), '<body><button>Open <kbd><span data-mm-platform="0">Cmd+O</span><span data-mm-platform="1">Ctrl+O</span></kbd></button><textarea>Cmd+O</textarea><p>Plain</p></body>');
	assert.equal(platformText(MAC_HOST, ['Something else']), undefined, 'a page convert writes from that no platform loaded tells no class');
});

test('a text-bearing attribute the platforms write otherwise carries every class\'s value; another attribute does not', () => {
	const known = platformText(MAC_HOST, ['Open Cmd+O', 'Help ?'])!;
	const values = platformWriting.run(known, () => platformValues([{ name: 'title', value: 'Open — Cmd+O' }, { name: 'aria-label', value: 'Help' }, { name: 'data-key', value: 'Cmd+O' }]));
	assert.deepEqual(JSON.parse(values!), [['title', ['Open — Cmd+O', 'Open — Ctrl+O']]]);
	assert.equal(platformValues([{ name: 'title', value: 'Open — Cmd+O' }]), undefined, 'outside a convert writing platform text, nothing');
});

test('the head script shows only the visitor\'s class\'s text from the first paint, and attributes take its value, also on markup inserted later; <html> carries no mark the original\'s does not', async () => {
	const known: PlatformText = platformText(MAC_HOST, ['Open Cmd+O', 'Help ?'])!;
	const { script } = platformHead(known);
	const values = JSON.stringify([['title', ['Open — Cmd+O', 'Open — Ctrl+O']]]).replace(/"/g, '&quot;');
	for (const [platform, shown, title] of [['MacIntel', 'Cmd+O', 'Open — Cmd+O'], ['iPhone', 'Cmd+O', 'Open — Cmd+O'], ['Win32', 'Ctrl+O', 'Open — Ctrl+O'], ['FreeBSD amd64', 'Ctrl+O', 'Open — Ctrl+O']] as const) {
		const context = await browser.newContext();
		try {
			await context.addInitScript(pinPlatform, { platform, mobile: false });
			const page = await context.newPage();
			await page.setContent(`<!doctype html><html><head><script>${script}</script></head><body><kbd><span data-mm-platform="0">Cmd+O</span><span data-mm-platform="1">Ctrl+O</span></kbd><button title="Open — Cmd+O" data-mm-platform-values="${values}">Open</button></body></html>`);
			assert.equal(await page.innerText('kbd'), shown, platform);
			assert.deepEqual(await page.evaluate(() => document.documentElement.getAttributeNames()), [], `${platform}: <html> as the page wrote it`);
			assert.equal(await page.getAttribute('button', 'title'), title, `${platform}: the parsed button`);
			await page.evaluate((v) => document.body.insertAdjacentHTML('beforeend', `<div><button id="late" title="Open — Cmd+O" data-mm-platform-values='${v}'>Open</button></div>`), JSON.stringify([['title', ['Open — Cmd+O', 'Open — Ctrl+O']]]));
			await page.waitForFunction((t) => document.getElementById('late')!.title === t, title, { timeout: 2000 });
		} finally {
			await context.close();
		}
	}
});

test('a page needs the head script when its own markup holds a platform text, in a text node or an attribute', () => {
	const known = platformText(MAC_HOST, ['Open Cmd+O', 'Help ?'])!;
	const page = (html: string) => body(parseDocument(`<!doctype html><html><head></head><body>${html}</body></html>`));
	assert.equal(holdsPlatformText([page('<main><p>Not found</p><button>Open <kbd>Cmd+O</kbd></button></main>')], known), true);
	assert.equal(holdsPlatformText([page('<main><button title="Open — Cmd+O">Open</button></main>')], known), true);
	assert.equal(holdsPlatformText([page('<main><p>Not found</p></main>')], known), false);
	assert.equal(holdsPlatformText([page('<main><textarea>Cmd+O</textarea></main>')], known), false, 'a text field holds no markup to write');
});

test("the head script gives an attribute the visitor's platform value only where it holds one of the recorded values: a value the page writes itself (a translation) is left alone, and the two never take turns", async () => {
	const known = platformText(MAC_HOST, ['Open Cmd+O', 'Help ?'])!;
	const { script } = platformHead(known);
	const values = JSON.stringify([['title', ['Open — Cmd+O', 'Open — Ctrl+O']]]).replace(/"/g, '&quot;');
	const context = await browser.newContext();
	try {
		await context.addInitScript(pinPlatform, { platform: 'Win32', mobile: false });
		const page = await context.newPage();
		await page.setContent(`<!doctype html><html><head><script>${script}</script></head><body><button title="Open — Cmd+O" data-mm-platform-values="${values}">Open</button></body></html>`);
		assert.equal(await page.getAttribute('button', 'title'), 'Open — Ctrl+O', 'the recorded value is the visitor\'s');
		// The page switches its language: its own code writes the label in another language, as a re-render does, each frame.
		const writes = await page.evaluate(
			() =>
				new Promise<number>((done) => {
					const button = document.querySelector('button')!;
					let n = 0;
					new MutationObserver(() => n++).observe(button, { attributes: true, attributeFilter: ['title'] });
					button.title = 'Buka — Ctrl+O';
					setTimeout(() => done(n), 500);
				}),
		);
		assert.equal(await page.getAttribute('button', 'title'), 'Buka — Ctrl+O', "the page's own value stays");
		assert.equal(writes, 1, 'the page wrote it once and nothing wrote it back');
		await page.evaluate(() => void (document.querySelector('button')!.title = 'Open — Cmd+O'));
		await page.waitForFunction(() => document.querySelector('button')!.title === 'Open — Ctrl+O', undefined, { timeout: 2000 });
	} finally {
		await context.close();
	}
});

// A Mac names a modifier "Option" where other platforms name two different keys: "Cmd+Option+[" is "Ctrl+Shift+[" elsewhere
// (another shortcut), while "Shift+Option+C" and "Distribute horizontally — Option+H" are "Shift+Alt+C" and "... Alt+H".
const OPTION_HOST: PlatformCapture = {
	route: '/',
	pinned: [
		{ platform: 'MacIntel', texts: ['Open Cmd+O', 'Send to back — Cmd+Option+[', 'Copy styles Shift+Option+C', 'Distribute horizontally — Option+H', 'Option'] },
		{ platform: 'Win32', texts: ['Open Ctrl+O', 'Send to back — Ctrl+Shift+[', 'Copy styles Shift+Alt+C', 'Distribute horizontally — Alt+H', 'Alt'] },
		{ platform: 'Linux x86_64', texts: ['Open Ctrl+O', 'Send to back — Ctrl+Shift+[', 'Copy styles Shift+Alt+C', 'Distribute horizontally — Alt+H', 'Alt'] },
		{ platform: 'iPhone', texts: ['Open Cmd+O', 'Send to back — Cmd+Option+[', 'Copy styles Shift+Option+C', 'Distribute horizontally — Option+H', 'Option'] },
	],
	states: [],
};

test('a word that changes otherwise in different texts is learned with the words beside it, where it always changed alike beside them', () => {
	const known = platformText(OPTION_HOST, OPTION_HOST.pinned[0]!.texts)!;
	assert.deepEqual(known.words, [['Cmd', 'Ctrl']], 'Option alone is not one word on the other platforms');
	// A text no capture held (the theme choice in a menu no capture opened under each platform) takes the pair seen before.
	assert.deepEqual(textByClass('Light mode - Shift+Option+D', known), ['Light mode - Shift+Option+D', 'Light mode - Shift+Alt+D']);
	assert.deepEqual(textByClass('Bring to front — Cmd+Option+]', known), ['Bring to front — Cmd+Option+]', 'Bring to front — Ctrl+Shift+]']);
	assert.equal(textByClass('Paste Option+Q', known), undefined, 'after a word never seen before it, Option is left as it is');
	const doc = parseDocument('<!doctype html><html><head></head><body><input type="radio" aria-label="Dark mode - Shift+Option+D"></body></html>');
	const values = platformWriting.run(known, () => platformValues(body(doc).childNodes.flatMap((n) => ('attrs' in n ? n.attrs : []))));
	assert.deepEqual(JSON.parse(values!), [['aria-label', ['Dark mode - Shift+Option+D', 'Dark mode - Shift+Alt+D']]]);
});

// A help dialog lists each key of a shortcut in a <kbd> of its own: "Cmd", "Option", "[" on a Mac and "Ctrl", "Shift", "[" elsewhere
// for one shortcut, "Cmd", "Option", "C" and "Ctrl", "Alt", "C" for another.
const KEYS_HOST: PlatformCapture = {
	route: '/',
	pinned: [
		{ platform: 'MacIntel', texts: ['Send to back', 'Cmd', 'Option', '[', 'Copy styles', 'Cmd', 'Option', 'C', 'Zen mode', 'Option', 'Z'] },
		{ platform: 'Win32', texts: ['Send to back', 'Ctrl', 'Shift', '[', 'Copy styles', 'Ctrl', 'Alt', 'C', 'Zen mode', 'Alt', 'Z'] },
		{ platform: 'Linux x86_64', texts: ['Send to back', 'Ctrl', 'Shift', '[', 'Copy styles', 'Ctrl', 'Alt', 'C', 'Zen mode', 'Alt', 'Z'] },
		{ platform: 'iPhone', texts: ['Send to back', 'Cmd', 'Option', '[', 'Copy styles', 'Cmd', 'Option', 'C', 'Zen mode', 'Option', 'Z'] },
	],
	states: [],
};

test('a text that changes otherwise in different places is written beside the texts around it where it stands', () => {
	const known = platformText(KEYS_HOST, KEYS_HOST.pinned[0]!.texts)!;
	assert.deepEqual(known.exact, [['Cmd', 'Ctrl']], '"Option" alone is two different keys elsewhere');
	const doc = parseDocument('<!doctype html><html><head></head><body><p>Send to back<kbd>Cmd</kbd><kbd>Option</kbd><kbd>[</kbd></p><p>Copy styles<kbd>Cmd</kbd><kbd>Option</kbd><kbd>C</kbd></p><p>Zen mode<kbd>Option</kbd><kbd>Z</kbd></p><p>Paste<kbd>Option</kbd><kbd>Q</kbd></p></body></html>');
	assert.equal(writePlatformText(body(doc), known), 5);
	const span = (mac: string, other: string) => `<kbd><span data-mm-platform="0">${mac}</span><span data-mm-platform="1">${other}</span></kbd>`;
	assert.equal(
		outer(body(doc)),
		`<body><p>Send to back${span('Cmd', 'Ctrl')}${span('Option', 'Shift')}<kbd>[</kbd></p><p>Copy styles${span('Cmd', 'Ctrl')}${span('Option', 'Alt')}<kbd>C</kbd></p><p>Zen mode${span('Option', 'Alt')}<kbd>Z</kbd></p><p>Paste<kbd>Option</kbd><kbd>Q</kbd></p></body>`,
		'beside a text never seen beside it, "Option" is left as it is',
	);
});

test('captures of different lengths (one platform lists one more key) are paired along what they share, so the keys of every other shortcut are still learned', () => {
	const mac = ['Flip', 'Shift', 'H', 'Send to back', 'Cmd', 'Option', '[', 'Copy styles', 'Cmd', 'Option', 'C'];
	const other = ['Flip', 'Shift', 'H', 'Extra', 'Send to back', 'Ctrl', 'Shift', '[', 'Copy styles', 'Ctrl', 'Alt', 'C'];
	assert.deepEqual(aligned(mac, other), [[0, 0], [1, 1], [2, 2], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11]]);
	assert.deepEqual(aligned(['a', 'x', 'b'], ['a', 'y', 'z', 'b']), [[0, 0], [2, 3]], 'a stretch of another length on each side pairs nothing');
	const capture: PlatformCapture = {
		route: '/',
		pinned: [
			{ platform: 'MacIntel', texts: mac },
			{ platform: 'Win32', texts: other },
			{ platform: 'Linux x86_64', texts: other },
			{ platform: 'iPhone', texts: mac },
		],
		states: [],
	};
	const known = platformText(capture, mac)!;
	assert.deepEqual(textByClass('Option', known, { before: 'Cmd', after: '[' }), ['Option', 'Shift']);
	assert.deepEqual(textByClass('Option', known, { before: 'Cmd', after: 'C' }), ['Option', 'Alt']);
});

test("a declared state reached with a popover open is recorded by platform too: its popover is opened before its steps", () => {
	const of = (platform: string) => capture.states.find((s) => s.platform === platform)!.states.find((s) => s.name === 'shade-chosen')?.texts ?? [];
	assert.ok(of('MacIntel').includes('Pick color from canvas — Cmd+I'), JSON.stringify(of('MacIntel')));
	assert.ok(of('Win32').includes('Pick color from canvas — Ctrl+I'), JSON.stringify(of('Win32')));
});

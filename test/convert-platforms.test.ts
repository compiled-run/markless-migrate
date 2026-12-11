// A page that writes a shortcut by the visitor's platform, as many editors do ("Open Cmd+O" on a Mac and iPhone, "Open Ctrl+O"
// elsewhere): loaded as each pinned platform, the platforms fall into two classes and the word that differs is learned; the
// port's text holds both, and the head script picks the visitor's before the first paint.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { body, outer, parseDocument } from '../src/convert/dom.ts';
import { holdsPlatformText, platformHead, platformText, textByClass, writePlatformText } from '../src/convert/platform-text.ts';
import { capturePlatforms, pinPlatform, type PlatformCapture } from '../src/convert/platforms.ts';

const PAGE = `<!doctype html><html><head><title>Editor</title></head><body><main><p id="open"></p><p>Save your work</p></main><script>
const mac = /Mac|iPod|iPhone|iPad/.test(navigator.platform);
document.getElementById('open').textContent = 'Open ' + (mac ? 'Cmd' : 'Ctrl') + '+O';
</script></body></html>`;

let site: Server;
let browser: Browser;
before(async () => {
	site = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
	await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
	browser = await chromium.launch();
});
after(async () => {
	await browser.close();
	site.close();
});

test('loaded as each pinned platform, the page falls into a Mac class and an other class, and the word that differs is learned', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'convert-platforms-'));
	try {
		const capture = await capturePlatforms(browser, `http://127.0.0.1:${(site.address() as AddressInfo).port}`, '/', dir);
		const known = platformText(capture);
		assert.ok(known, JSON.stringify(capture));
		const classes = known.classes.map((c) => [...c].sort());
		assert.deepEqual(classes.slice().sort(), [['Linux x86_64', 'Win32'], ['MacIntel', 'iPhone']]);
		const mac = classes.findIndex((c) => c.includes('MacIntel'));
		assert.deepEqual(known.words.map((w) => w[mac]), ['Cmd']);
		assert.deepEqual(known.words.map((w) => w[1 - mac]), ['Ctrl']);
		assert.equal(capture.host.join('|'), known.classes[0]!.includes('MacIntel') ? 'Open Cmd+O|Save your work' : 'Open Ctrl+O|Save your work', 'the first class is the one the host matched');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

const MAC_HOST: PlatformCapture = {
	route: '/',
	host: ['Open Cmd+O', 'Help ?'],
	pinned: [
		{ platform: 'MacIntel', texts: ['Open Cmd+O', 'Help ?'] },
		{ platform: 'Win32', texts: ['Open Ctrl+O', 'Help ?'] },
		{ platform: 'Linux x86_64', texts: ['Open Ctrl+O', 'Help ?'] },
		{ platform: 'iPhone', texts: ['Open Cmd+O', 'Help ?'] },
	],
};

test('a text holding a platform word is written for each class; one holding none, or a word inside another, is left alone', () => {
	const known = platformText(MAC_HOST)!;
	assert.deepEqual(known.classes, [['MacIntel', 'iPhone'], ['Win32', 'Linux x86_64']]);
	assert.deepEqual(textByClass('Export Cmd+Shift+E', known), ['Export Cmd+Shift+E', 'Export Ctrl+Shift+E']);
	assert.equal(textByClass('Help ?', known), undefined);
	assert.equal(textByClass('Cmdlet runner', known), undefined, 'a word is matched whole');
	const doc = parseDocument('<!doctype html><html><head></head><body><button>Open <kbd>Cmd+O</kbd></button><textarea>Cmd+O</textarea><p>Plain</p></body></html>');
	assert.equal(writePlatformText(body(doc), known), 1);
	assert.equal(outer(body(doc)), '<body><button>Open <kbd><span data-mm-platform="0">Cmd+O</span><span data-mm-platform="1">Ctrl+O</span></kbd></button><textarea>Cmd+O</textarea><p>Plain</p></body>');
});

test('the head script marks <html> with the visitor\'s class before the first paint, and only that class\'s text shows', async () => {
	const known = platformText(MAC_HOST)!;
	const { script, css } = platformHead(known);
	for (const [platform, shown] of [['MacIntel', 'Cmd+O'], ['iPhone', 'Cmd+O'], ['Win32', 'Ctrl+O'], ['FreeBSD amd64', 'Ctrl+O']] as const) {
		const context = await browser.newContext();
		try {
			await context.addInitScript(pinPlatform, { platform, mobile: false });
			const page = await context.newPage();
			await page.setContent(`<!doctype html><html><head><script>${script}</script></head><body><kbd><span data-mm-platform="0">Cmd+O</span><span data-mm-platform="1">Ctrl+O</span></kbd></body></html>`);
			// The script inserts its rule itself, so a page carries one tag for both.
			assert.equal(await page.evaluate(() => document.head.querySelectorAll('style').length), 1);
			assert.equal(css.length > 0, true);
			assert.equal(await page.innerText('kbd'), shown, platform);
		} finally {
			await context.close();
		}
	}
});

test('a page needs the head script when its own markup holds a platform word, whichever route learned it', () => {
	const known = platformText(MAC_HOST)!;
	const page = (html: string) => body(parseDocument(`<!doctype html><html><head></head><body>${html}</body></html>`));
	assert.equal(holdsPlatformText([page('<main><p>Not found</p><button>Open <kbd>Cmd+O</kbd></button></main>')], known), true);
	assert.equal(holdsPlatformText([page('<main><p>Not found</p></main>')], known), false);
	assert.equal(holdsPlatformText([page('<main><textarea>Cmd+O</textarea></main>')], known), false, 'a text field holds no markup to write');
});

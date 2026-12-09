// A page whose script renders other markup at widths convert's two captures (1280 and 390 px) miss: a share button that
// shows its label from 1440 px up and its icon below, and a phone toolbar that measures itself and shows two more tools
// once it is wider than 400 px. The port shows what the old page shows at 450 and at 1440 px, as check resizes to them.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { convert } from '../src/convert/index.ts';
import { rangesMedia, widthDistance, widthEdges } from '../src/convert/width-copies.ts';

const ICON = '<svg class="share-icon" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M2 10h16"></path></svg>';

const PAGE = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Board</title><style>
body { margin: 0; font: 16px/1.4 sans-serif }
header { display: flex; justify-content: space-between; padding: 8px }
.tools { display: flex; gap: 8px; padding: 8px }
.tools button { min-width: 48px }
@media (max-width: 450px) { .tools { gap: 4px } }
</style></head><body><div id="app"><header><h1>Board</h1><button type="button" class="share" aria-label="Share"></button></header><div id="bar"></div><main><p>Draw here.</p></main></div><script>
const wide = matchMedia('(min-width: 1440px)');
const phone = matchMedia('(max-width: 599px)');
const share = () => { document.querySelector('.share').innerHTML = wide.matches ? 'Share' : ${JSON.stringify(ICON)}; };
const tool = (name) => '<button type="button" class="tool">' + name + '</button>';
let observer;
const bar = () => {
	const holder = document.getElementById('bar');
	observer?.disconnect();
	if (!phone.matches) {
		holder.innerHTML = '<nav class="tools desktop-tools" aria-label="Tools">' + ['Pen', 'Eraser', 'Text', 'Image', 'Frame'].map(tool).join('') + '</nav>';
		return;
	}
	holder.innerHTML = '<div class="phone-bar"><div class="tools phone-tools" role="toolbar" aria-label="Tools"></div></div>';
	const nav = holder.querySelector('.phone-tools');
	const fill = () => {
		const roomy = nav.getBoundingClientRect().width > 400;
		const html = ['Pen', 'Eraser', ...(roomy ? ['Image', 'Frame'] : [])].map(tool).join('') + '<button type="button" class="more" aria-haspopup="menu">More</button>';
		if (nav.innerHTML !== html) nav.innerHTML = html;
	};
	fill();
	observer = new ResizeObserver(fill);
	observer.observe(nav);
};
wide.addEventListener('change', share);
phone.addEventListener('change', bar);
share();
bar();
</script></body></html>`;

const serve = (html: string): Promise<{ server: Server; origin: string }> =>
	new Promise((done) => {
		const server = createServer((req, res) => {
			const ok = new URL(req.url ?? '/', 'http://x').pathname === '/';
			res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end(ok ? html : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
		});
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});

async function convertApp(origin: string): Promise<{ app: string; page: string; css: string; lines: string[]; ms: number }> {
	const app = await mkdtemp(join(tmpdir(), 'capture-widths-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'capture-widths', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	const lines: string[] = [];
	const started = Date.now();
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	const ms = Date.now() - started;
	const page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const css: string[] = [];
	const read = async (dir: string): Promise<void> => {
		for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
			if (entry.isDirectory()) await read(join(dir, entry.name));
			else if (entry.name.endsWith('.css')) css.push(await readFile(join(dir, entry.name), 'utf8'));
		}
	};
	await read(join(app, 'public'));
	return { app, page, css: css.join('\n'), lines, ms };
}

// What a visitor sees of the header and toolbar: each shown button's text, or its label when it shows an icon.
function shownControls(): string[] {
	const shown = (el: Element) => el.checkVisibility();
	return [...document.querySelectorAll('button')].filter(shown).map((b) => {
		const text = (b as HTMLElement).innerText.trim();
		const icon = [...b.querySelectorAll('svg')].some(shown);
		return `${text || b.getAttribute('aria-label')}${icon ? ' (icon)' : ''}`;
	});
}

// The old page loaded at the desktop's width and resized to `width`, as check resizes a page.
async function oldAt(browser: Browser, origin: string, width: number): Promise<string[]> {
	const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	try {
		await page.goto(origin);
		await page.setViewportSize({ width, height: 800 });
		await page.waitForTimeout(300);
		return await page.evaluate(shownControls);
	} finally {
		await page.close();
	}
}

// The port's page markup (its tags as written, with no binding on this page) under the port's stylesheets at `width`.
async function portAt(browser: Browser, markup: string, css: string, width: number): Promise<string[]> {
	const page = await browser.newPage({ viewport: { width, height: 800 } });
	try {
		await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body>${markup}</body></html>`);
		return await page.evaluate(shownControls);
	} finally {
		await page.close();
	}
}

// The body markup the page component returns: from its first tag to the last closing tag.
const markupOf = (page: string) => page.slice(page.indexOf('<div id="app"'), page.lastIndexOf('</div>') + '</div>'.length);

let server: Server;
let origin: string;
let browser: Browser;
let converted: Awaited<ReturnType<typeof convertApp>>;
before(async () => {
	({ server, origin } = await serve(PAGE));
	browser = await chromium.launch();
	converted = await convertApp(origin);
});
after(async () => {
	server.close();
	await browser?.close();
	if (converted) await rm(converted.app, { recursive: true, force: true });
});

for (const width of [1280, 390, 450, 1440]) {
	test(`the port shows the controls the old page shows at ${width} px`, { timeout: 60_000 }, async () => {
		const old = await oldAt(browser, origin, width);
		const port = await portAt(browser, markupOf(converted.page), converted.css, width);
		assert.deepEqual(port, old, `at ${width} px\n${converted.page}\n${converted.lines.join('\n')}`);
	});
}

test('the widths either side of each width edge a media query names are read from its parsed form', () => {
	assert.deepEqual(widthEdges('(max-width: 450px)'), [450, 451]);
	assert.deepEqual(widthEdges('screen and (min-width: 40em)'), [639, 640]);
	assert.deepEqual(widthEdges('(width >= 1440px)'), [1439, 1440]);
	assert.deepEqual(widthEdges('(400px < width <= 800px)'), [400, 401, 800, 801]);
	assert.deepEqual(widthEdges('(prefers-color-scheme: dark)'), []);
	assert.deepEqual(widthEdges('(min-height: 600px)'), [], 'a height is no width');
});

test('a copy is marked with the media query of exactly its widths, touching ranges joined', () => {
	assert.equal(rangesMedia([{ lo: 1440, hi: Infinity }]), '(min-width: 1440px)');
	assert.equal(rangesMedia([{ lo: 450, hi: 600 }]), '(min-width: 450px) and (max-width: 599.98px)');
	assert.equal(rangesMedia([{ lo: -Infinity, hi: 450 }, { lo: 600, hi: Infinity }]), '(max-width: 449.98px), (min-width: 600px)');
	assert.equal(rangesMedia([{ lo: 450, hi: 451 }, { lo: 451, hi: 600 }]), '(min-width: 450px) and (max-width: 599.98px)');
});

test('one more of a repeated tool and a label in place of an icon are differences of a width; attributes alone are not', () => {
	const doc = (inner: string) => `<!doctype html><html><head></head><body>${inner}</body></html>`;
	assert.equal(widthDistance(doc('<div><button class="tool">Pen</button></div>'), doc('<div><button class="tool" style="width: 9px">Pen</button></div>')), 0);
	assert.ok(widthDistance(doc('<div><button class="tool">Pen</button></div>'), doc('<div><button class="tool">Pen</button><button class="tool">Image</button></div>')) > 0);
	assert.ok(widthDistance(doc('<button class="share"><svg></svg></button>'), doc('<button class="share">Share</button>')) > 0);
});

test('convert time on this page', () => {
	console.log(`convert of one route took ${converted.ms} ms`);
});

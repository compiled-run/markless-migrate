// Same input on the original and the port: choose a tool, set properties from its panel, draw; then the static and interactive canvases
// compared pixel by pixel, with the clock, Math.random and crypto.getRandomValues frozen the same way on both pages.
// Usage: node deploy/excalidraw/compare-panel.ts <old url> <new url> [out dir]
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pixelmatch from 'pixelmatch';
import { chromium, type Page } from 'playwright';
import { PNG } from 'pngjs';

const [oldUrl = 'http://127.0.0.1:4560/', newUrl = 'http://127.0.0.1:4561/', out = join(process.env.HOME ?? '.', 'reports/excalidraw-port')] = process.argv.slice(2);
const SIZE = { width: 1280, height: 800 };

const FREEZE = () => {
	let seed = 42;
	const next = () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	Date.now = () => 1700000000000;
	Math.random = next;
	crypto.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
		if (array) {
			const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
			for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(next() * 256);
		}
		return array;
	};
};

type Step = (page: Page) => Promise<void>;
const PANEL = '.selected-shape-actions';
const key = (k: string): Step => (page) => page.keyboard.press(k);
const tool = (name: string): Step => (page) => page.click(`[data-testid="toolbar-${name}"]`);
const pick = (color: string): Step => (page) => page.click(`${PANEL} [data-testid="color-top-pick-${color}"]`);
const fill = (style: string): Step => (page) => page.click(`${PANEL} [data-testid="fill-${style}"]`);
const radio = (name: string, i: number): Step => (page) => page.locator(`${PANEL} input[type="radio"][name="${name}"]`).nth(i).locator('xpath=..').click();
const opacity = (value: number): Step => (page) => page.locator(`${PANEL} input[data-testid="opacity"]`).fill(String(value));
const drag = (x0: number, y0: number, x1: number, y1: number): Step => async (page) => {
	await page.mouse.move(x0, y0);
	await page.mouse.down();
	for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
	await page.mouse.up();
};
const action = (label: string): Step => (page) => page.click(`${PANEL} button[aria-label="${label}"]`);
const layer = (i: number): Step => (page) => page.locator(`${PANEL} .zIndexButton`).nth(i).click();
const menuItem = (testId: string): Step => async (page) => {
	await page.click('[data-testid="main-menu-trigger"]');
	await page.click(`[data-testid="${testId}"]`);
};
const preference = (label: string): Step => async (page) => {
	await page.click('[data-testid="main-menu-trigger"]');
	await page.click('.dropdown-menu__submenu-trigger');
	await page.locator('.excalidraw-main-menu-preferences-submenu [role="menuitem"]').filter({ hasText: label }).first().click();
	await page.keyboard.press('Escape');
};
const canvasColour = (hex: string): Step => async (page) => {
	await page.click('[data-testid="main-menu-trigger"]');
	await page.click('[aria-label="Canvas background"][data-openpopup="canvasBackground"]');
	await page.locator('input.color-picker-input[aria-label="Canvas background"]').fill(hex);
};
const zoomItem = (testId: string): Step => async (page) => {
	await page.click('[data-testid="zoom-menu-trigger"]');
	await page.click(`[data-testid="${testId}"]`);
};
const type = (text: string): Step => (page) => page.keyboard.type(text);
const click = (x: number, y: number): Step => (page) => page.mouse.click(x, y);

const JOURNEYS: Readonly<Record<string, readonly Step[]>> = {
	'rectangle panel open, every property set, no drawing': [tool('rectangle'), pick('#e03131'), pick('#ffc9c9'), radio('stroke-width', 2), radio('strokeStyle', 1), radio('sloppiness', 0), radio('edges', 0), opacity(60)],
	'rectangle, every captured shape property, draw': [tool('rectangle'), pick('#e03131'), pick('#ffc9c9'), radio('stroke-width', 2), radio('strokeStyle', 1), radio('sloppiness', 0), radio('edges', 0), opacity(60), drag(400, 300, 640, 480)],
	'rectangle, every shape property, draw': [tool('rectangle'), pick('#e03131'), pick('#ffc9c9'), fill('cross-hatch'), radio('stroke-width', 2), radio('strokeStyle', 1), radio('sloppiness', 0), radio('edges', 0), opacity(60), drag(400, 300, 640, 480)],
	'rectangle, stroke colour': [tool('rectangle'), pick('#1971c2'), drag(400, 300, 640, 480)],
	'rectangle, background, solid fill': [tool('rectangle'), pick('#a5d8ff'), fill('solid'), drag(400, 300, 640, 480)],
	'rectangle, background, hachure fill': [tool('rectangle'), pick('#b2f2bb'), fill('hachure'), drag(400, 300, 640, 480)],
	'rectangle, thin stroke': [tool('rectangle'), radio('stroke-width', 0), drag(400, 300, 640, 480)],
	'rectangle, dotted stroke': [tool('rectangle'), radio('strokeStyle', 2), drag(400, 300, 640, 480)],
	'rectangle, cartoonist': [tool('rectangle'), radio('sloppiness', 2), drag(400, 300, 640, 480)],
	'rectangle, opacity 30': [tool('rectangle'), pick('#ffec99'), opacity(30), drag(400, 300, 640, 480)],
	'diamond, colours, sharp edges': [tool('diamond'), pick('#2f9e44'), pick('#ffec99'), radio('edges', 0), drag(400, 300, 640, 480)],
	'ellipse, colours, bold dashed': [tool('ellipse'), pick('#f08c00'), pick('#a5d8ff'), radio('stroke-width', 2), radio('strokeStyle', 1), drag(400, 300, 640, 480)],
	'arrow, sharp, stroke colour': [tool('arrow'), pick('#e03131'), radio('arrowtypes', 0), drag(400, 300, 640, 480)],
	'line, dashed, architect': [tool('line'), radio('strokeStyle', 1), radio('sloppiness', 0), drag(400, 300, 640, 480)],
	'pen, stroke colour, constant pressure': [tool('freedraw'), pick('#1971c2'), radio('strokeOptions.variability', 0), drag(400, 300, 640, 480)],
	'text, large, right aligned, colour': [tool('text'), pick('#e03131'), radio('font-size', 2), radio('text-align', 2), click(500, 400), type('Hello'), key('Escape')],
	'arrow panel open': [tool('arrow'), pick('#1971c2'), radio('arrowtypes', 2)],
	'text panel open': [tool('text'), radio('font-size', 3), radio('text-align', 1)],
	'rectangle drawn, then stroke, background, bold, dotted from the selection panel': [tool('rectangle'), drag(400, 300, 640, 480), pick('#e03131'), pick('#a5d8ff'), radio('stroke-width', 2), radio('strokeStyle', 2)],
	'rectangle drawn, then cartoonist, sharp, opacity 50 from the selection panel': [tool('rectangle'), drag(400, 300, 640, 480), radio('sloppiness', 2), radio('edges', 0), opacity(50)],
	'diamond drawn, then green background from the selection panel': [tool('diamond'), drag(400, 300, 640, 480), pick('#b2f2bb')],
	'ellipse drawn, then architect, dashed from the selection panel': [tool('ellipse'), drag(400, 300, 640, 480), radio('sloppiness', 0), radio('strokeStyle', 1)],
	'arrow drawn, then elbow arrow type from the selection panel': [tool('arrow'), drag(400, 300, 640, 480), radio('arrowtypes', 2)],
	'line drawn, then blue stroke, bold from the selection panel': [tool('line'), drag(400, 300, 640, 480), pick('#1971c2'), radio('stroke-width', 2)],
	'two filled rectangles, the second sent to back': [tool('rectangle'), pick('#ffc9c9'), drag(400, 300, 640, 480), tool('rectangle'), pick('#a5d8ff'), drag(500, 380, 740, 560), layer(0)],
	'two filled rectangles, the second sent backward': [tool('rectangle'), pick('#ffc9c9'), drag(400, 300, 640, 480), tool('rectangle'), pick('#a5d8ff'), drag(500, 380, 740, 560), layer(1)],
	'rectangle drawn, duplicated from the panel': [tool('rectangle'), drag(400, 300, 640, 480), action('Duplicate')],
	'rectangle drawn, deleted from the panel': [tool('rectangle'), drag(400, 300, 640, 480), action('Delete')],
	'help dialog from the main menu': [menuItem('help-menu-item')],
	'help dialog from the menu, then Escape': [menuItem('help-menu-item'), key('Escape')],
	'help dialog from ?, then a press on the backdrop': [key('Shift+Slash'), click(20, 400)],
	'export image dialog from the main menu': [menuItem('image-export-button')],
	'main menu open': [(page) => page.click('[data-testid="main-menu-trigger"]')],
	'Preferences submenu open': [(page) => page.click('[data-testid="main-menu-trigger"]'), (page) => page.click('.dropdown-menu__submenu-trigger')],
	'Preferences, Toggle grid, then a rectangle off the grid': [preference('Toggle grid'), tool('rectangle'), drag(403, 297, 617, 463)],
	'canvas background colour picker open': [(page) => page.click('[data-testid="main-menu-trigger"]'), (page) => page.click('[aria-label="Canvas background"][data-openpopup="canvasBackground"]')],
	'canvas background typed as ffd8a8, then a rectangle': [canvasColour('ffd8a8'), key('Escape'), key('Escape'), tool('rectangle'), drag(400, 300, 640, 480)],
	'zoom menu, Zoom in, then a rectangle': [zoomItem('zoom-menu-zoomIn'), tool('rectangle'), drag(400, 300, 640, 480)],
	'More tools open': [(page) => page.click('[title="More tools"]')],
	'two rectangles, settings kept for the second': [tool('rectangle'), pick('#e03131'), radio('stroke-width', 2), drag(300, 200, 500, 350), tool('rectangle'), drag(700, 300, 900, 500)],
};

async function canvases(page: Page): Promise<Record<string, Buffer>> {
	const urls = await page.evaluate(() => Object.fromEntries(['static', 'interactive'].map((kind) => [kind, document.querySelector<HTMLCanvasElement>(`canvas.excalidraw__canvas.${kind}`)!.toDataURL('image/png')])));
	return Object.fromEntries(Object.entries(urls).map(([kind, url]) => [kind, Buffer.from(url.split(',')[1]!, 'base64')]));
}

function differ(a: Buffer, b: Buffer): number {
	const [pa, pb] = [PNG.sync.read(a), PNG.sync.read(b)];
	if (pa.width !== pb.width || pa.height !== pb.height) return Number.POSITIVE_INFINITY;
	return pixelmatch(pa.data, pb.data, null, pa.width, pa.height, { threshold: 0.1 });
}

async function run(url: string, steps: readonly Step[], shot?: string): Promise<{ canvases: Record<string, Buffer>; storage: string | null; missing: number }> {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
		await page.addInitScript(FREEZE);
		await page.goto(url, { waitUntil: 'load' });
		await page.waitForSelector('canvas.excalidraw__canvas.interactive');
		await page.waitForTimeout(1500);
		page.setDefaultTimeout(3000);
		let missing = 0;
		for (const step of steps) {
			// A control the page does not show is counted, and the journey goes on as a visitor would.
			await step(page).catch(() => missing++);
			await page.waitForTimeout(120);
		}
		await page.waitForTimeout(800);
		if (shot) await page.screenshot({ path: shot });
		const state = await page.evaluate(() => localStorage.getItem('excalidraw'));
		return { canvases: await canvases(page), storage: state, missing };
	} finally {
		await browser.close();
	}
}

const only = process.env.ONLY;
const shots = process.env.SHOTS !== '0';
await mkdir(out, { recursive: true });
const rows: string[] = [];
let failed = 0;
for (const [name, steps] of Object.entries(JOURNEYS)) {
	if (only && !name.includes(only)) continue;
	const slug = name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
	const old = await run(oldUrl, steps, shots ? join(out, `${slug}-original.png`) : undefined);
	const port = await run(newUrl, steps, shots ? join(out, `${slug}-port.png`) : undefined);
	const diffs = ['static', 'interactive'].map((kind) => differ(old.canvases[kind]!, port.canvases[kind]!));
	const strip = (s: string | null) => JSON.stringify((JSON.parse(s ?? '[]') as Record<string, unknown>[]).map(({ id, updated, ...rest }) => rest));
	const stored = strip(old.storage) === strip(port.storage) ? 'same' : 'differs';
	if (diffs.some((d) => d !== 0)) failed++;
	const missing = `${old.missing}/${port.missing}`;
	rows.push(`| ${name} | ${diffs[0]} | ${diffs[1]} | ${stored} | ${missing} |`);
	console.log(`${name}: static ${diffs[0]}, interactive ${diffs[1]}, stored elements ${stored}, controls missing (original/port) ${missing}`);
	if (diffs.some((d) => d !== 0)) {
		await writeFile(join(out, `${slug}-static-original.png`), old.canvases.static!);
		await writeFile(join(out, `${slug}-static-port.png`), port.canvases.static!);
	}
}
console.log(`| Input | Static | Interactive | Stored elements (ids aside) | Controls missing (original/port) |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}`);
process.exitCode = failed ? 1 : 0;

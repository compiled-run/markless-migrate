// Logs every draw from the engine's shared seeded Random (roughjs Random, Date.now() frozen) with the stack that made it,
// mapped through the page's source maps where it has them, for one journey on one page.
// Usage: node deploy/excalidraw/random-draws.ts <url> <journey: text | link | paste | dblclick> [out.json]
import { writeFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { chromium, type Page } from 'playwright';

const [url = 'http://127.0.0.1:4560/', journey = 'text', out] = process.argv.slice(2);

const PROBE = () => {
	Date.now = () => 1700000000000;
	const chain = new Map<number, number>();
	let state = 1700000000000 | 0;
	for (let i = 0; i < 4000; i++) {
		chain.set(state, i);
		state = Math.imul(48271, state);
	}
	const imul = Math.imul;
	const draws: { index: number; stack: string }[] = [];
	(window as unknown as { __draws: typeof draws }).__draws = draws;
	Math.imul = (a: number, b: number) => {
		if (a === 48271 && chain.has(b)) draws.push({ index: chain.get(b)! + 1, stack: new Error().stack ?? '' });
		return imul(a, b);
	};
};

const drag = async (page: Page, x0: number, y0: number, x1: number, y1: number) => {
	await page.mouse.move(x0, y0);
	await page.mouse.down();
	for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
	await page.mouse.up();
};

const JOURNEYS: Record<string, (page: Page) => Promise<void>> = {
	async text(page) {
		await page.click('[data-testid="toolbar-text"]');
		await page.mouse.click(500, 400);
		await mark(page, 'typing');
		await page.keyboard.type('He');
		await page.keyboard.press('Escape');
	},
	async link(page) {
		await page.click('[data-testid="toolbar-rectangle"]');
		await drag(page, 400, 300, 640, 480);
		await mark(page, 'link');
		await page.click('.selected-shape-actions button[aria-label="Add link"]');
		await page.keyboard.type('excalidraw.com');
		await page.keyboard.press('Enter');
	},
	async paste(page) {
		await page.click('[data-testid="toolbar-rectangle"]');
		await drag(page, 400, 300, 640, 480);
		await mark(page, 'copy');
		await page.keyboard.press('ControlOrMeta+c');
		await page.mouse.move(900, 600);
		await mark(page, 'paste');
		await page.keyboard.press('ControlOrMeta+v');
	},
	async dblclick(page) {
		await page.click('[data-testid="toolbar-rectangle"]');
		await drag(page, 400, 300, 640, 480);
		await mark(page, 'dblclick');
		await page.mouse.dblclick(520, 390);
		await page.keyboard.type('Hi');
		await page.keyboard.press('Escape');
		await mark(page, 'enter');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Ho');
		await page.keyboard.press('Escape');
	},
};

async function mark(page: Page, name: string) {
	await page.waitForTimeout(300);
	await page.evaluate((n) => (window as unknown as { __draws: { index: number; stack: string }[] }).__draws.push({ index: -1, stack: `MARK ${n}` }), name);
}

const maps = new Map<string, SourceMap | null>();
async function mapFrame(frame: string): Promise<string> {
	const hit = /(https?:\/\/[^\s)]+):(\d+):(\d+)/.exec(frame);
	if (!hit) return frame.trim();
	const [, file, line, column] = hit;
	if (!maps.has(file!)) {
		const map = await fetch(`${file}.map`).then((r) => (r.ok ? r.text() : null)).catch(() => null);
		maps.set(file!, map ? new SourceMap(JSON.parse(map)) : null);
	}
	const consumer = maps.get(file!);
	if (!consumer) return frame.trim();
	const pos = consumer.findEntry(Number(line) - 1, Number(column) - 1) as { originalSource?: string; originalLine?: number; name?: string };
	return `${pos.name ?? '?'} ${pos.originalSource}:${(pos.originalLine ?? -1) + 1}`;
}

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
	await page.addInitScript(PROBE);
	await page.goto(url, { waitUntil: 'load' });
	await page.waitForSelector('canvas.excalidraw__canvas.interactive');
	await page.waitForTimeout(1500);
	await mark(page, 'start');
	await JOURNEYS[journey]!(page);
	await page.waitForTimeout(800);
	const draws = await page.evaluate(() => (window as unknown as { __draws: { index: number; stack: string }[] }).__draws);
	const mapped = [];
	for (const draw of draws) {
		const frames = draw.stack.split('\n').slice(2, 14);
		mapped.push({ index: draw.index, frames: draw.index < 0 ? [draw.stack] : await Promise.all(frames.map(mapFrame)) });
	}
	const text = JSON.stringify(mapped, null, 1);
	if (out) await writeFile(out, text);
	else console.log(text);
} finally {
	await browser.close();
}

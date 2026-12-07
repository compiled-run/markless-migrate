// The Radix Toast port's viewport keys in a real browser, on the markup convert renders for Radix's Toast story: F8, and
// Tab from the most recent toast to the least and out into the page, as @radix-ui/react-toast's viewport does.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import ts from 'typescript';
import { registryModule } from '../src/convert/parts.ts';

const PARTS = join(import.meta.dirname, '..', 'parts');

let browser: Browser;
before(async () => {
	browser = await chromium.launch();
});
after(() => browser.close());

const toast = (n: number) =>
	`<li tabindex="0" data-state="open" data-swipe-direction="right" data-radix-collection-item="" data-testid="toast-${n}" style="user-select: none; touch-action: none;"><div>Toast ${n} title</div><div>Toast ${n} description</div><button type="button" aria-label="Close" data-radix-toast-announce-exclude="">Toast button ${n}.1</button><button type="button" data-radix-toast-announce-exclude="" data-radix-toast-announce-alt="Go">Toast button ${n}.2</button></li>`;

// The viewport as Radix renders it, without the focus proxies (the page Markless renders gets no nodes from a part).
async function open(count: number): Promise<Page> {
	const page = await browser.newPage();
	const registry = registryModule(['radix/toast'], '.');
	const markup = `<main><button>Add toast</button><div style="display:flex"><button>Focusable before viewport</button><div role="region" aria-label="Notifications (F8)" tabindex="-1"><ol tabindex="-1">${Array.from({ length: count }, (_, i) => toast(i + 1)).join('')}</ol></div><button>Focusable after viewport</button></div></main>`;
	await page.route('http://parts.test/**', async (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><body>${markup}<script type="module">import { behave, listen } from '/parts/registry.ts'; listen(); for (const type of ['keydown', 'focusin']) document.querySelector('main').addEventListener(type, behave); window.ready = true;</script></body></html>` });
		const text = path === '/parts/registry.ts' ? registry : await readFile(join(PARTS, path.replace(/^\/parts\//, '')), 'utf8');
		return route.fulfill({ contentType: 'text/javascript', body: ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText });
	});
	await page.goto('http://parts.test/');
	await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
	return page;
}

const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.textContent?.trim() ?? '');

async function presses(page: Page, keys: readonly string[]): Promise<string[]> {
	const out: string[] = [];
	for (const key of keys) {
		await page.keyboard.press(key);
		out.push(await focused(page));
	}
	return out;
}

test('Tab runs from the most recent toast to the least, each toast then its buttons, and out past either edge', async () => {
	const page = await open(2);
	await page.getByText('Focusable before viewport').focus();
	assert.deepEqual(await presses(page, Array(7).fill('Tab')), ['toast-2', 'Toast button 2.1', 'Toast button 2.2', 'toast-1', 'Toast button 1.1', 'Toast button 1.2', 'Focusable after viewport']);
	assert.deepEqual(await presses(page, Array(7).fill('Shift+Tab')), ['Toast button 1.2', 'Toast button 1.1', 'toast-1', 'Toast button 2.2', 'Toast button 2.1', 'toast-2', 'Focusable before viewport']);
	await page.close();
});

test('F8 focuses the viewport: Tab goes on to the most recent toast, Shift+Tab back into the page', async () => {
	const page = await open(2);
	await page.getByText('Add toast').focus();
	await page.keyboard.press('F8');
	assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'OL');
	assert.deepEqual(await presses(page, ['Tab']), ['toast-2']);
	await page.keyboard.press('F8');
	assert.deepEqual(await presses(page, ['Shift+Tab']), ['Focusable before viewport']);
	await page.close();
});

test('a click in a toast keeps focus where it was pressed, and no toast leaves the page tabbing past the viewport', async () => {
	const page = await open(2);
	await page.getByText('Add toast').focus();
	await page.getByText('Toast button 1.1').click();
	assert.equal(await focused(page), 'Toast button 1.1');
	await page.close();
	const empty = await open(0);
	await empty.getByText('Focusable before viewport').focus();
	assert.deepEqual(await presses(empty, ['Tab', 'Shift+Tab']), ['Focusable after viewport', 'Focusable before viewport']);
	await empty.close();
});

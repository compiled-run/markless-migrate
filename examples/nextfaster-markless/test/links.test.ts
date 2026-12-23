import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import { SHOP } from './shop.ts';

const CATEGORY = '/products/studio-pencils';
const SHELF = `${CATEGORY}/pocket-studio-pencils`;
let browser: Browser;
beforeAll(async () => {
	browser = await chromium.launch({ channel: 'chromium' });
});
afterAll(() => browser.close());

async function open(path: string): Promise<Page> {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	const page = await context.newPage();
	await page.goto(SHOP + path, { waitUntil: 'networkidle' });
	return page;
}
const link = (page: Page, path: string) => page.locator(`main a[href="${path}"]`);
const at = (page: Page) => new URL(page.url()).pathname;

test('a link moves on when the mouse goes down, once, and Back undoes it', async () => {
	const page = await open(CATEGORY);
	const before = await page.evaluate(() => history.length);
	await link(page, SHELF).hover();
	await page.mouse.down();
	await page.waitForURL(SHOP + SHELF);
	await page.mouse.up();
	await page.waitForTimeout(300);
	expect(at(page)).toBe(SHELF);
	expect(await page.evaluate(() => history.length)).toBe(before + 1);
	await page.goBack();
	await page.locator('main h2').first().waitFor();
	expect(at(page)).toBe(CATEGORY);
});

test('the right button, and the keys that open a new tab, stay the browser’s own', async () => {
	const page = await open(CATEGORY);
	await link(page, SHELF).click({ button: 'right' });
	const [tab] = await Promise.all([
		page.context().waitForEvent('page'),
		link(page, SHELF).click({ modifiers: ['ControlOrMeta'] }),
	]);
	await tab.waitForURL(SHOP + SHELF);
	expect(at(page)).toBe(CATEGORY);
});

test('the keyboard follows a link, and a link to the page shown stays there', async () => {
	const page = await open(CATEGORY);
	await link(page, SHELF).focus();
	await page.keyboard.press('Enter');
	await page.waitForURL(SHOP + SHELF);
	const home = page.getByRole('link', { name: 'NextFaster' });
	await home.click();
	await page.waitForURL(SHOP + '/');
	await page.waitForTimeout(300);
	await home.click();
	await page.waitForTimeout(300);
	expect(at(page)).toBe('/');
	expect(await page.locator('main').innerText()).toContain('Explore');
});

test('a page’s pictures are asked for when the pointer is over its link', async () => {
	const page = await open(CATEGORY);
	await page.waitForTimeout(600);
	const asked: string[] = [];
	page.on('request', (request) => asked.push(new URL(request.url()).pathname));
	await link(page, SHELF).hover();
	await page.waitForTimeout(300);
	expect(asked.filter((path) => path.startsWith('/api/picture/')).length).toBeGreaterThan(5);
	expect(at(page)).toBe(CATEGORY);
});

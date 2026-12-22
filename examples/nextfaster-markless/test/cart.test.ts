import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import { name, SHOP } from './shop.ts';

const SHELF = '/products/studio-pencils/pocket-studio-pencils';
const A = `${SHELF}/alder-amber-pocket-studio-pencils`;
let browser: Browser;
beforeAll(async () => {
	browser = await chromium.launch({ channel: 'chromium' });
});
afterAll(() => browser.close());

/** A visitor's browser. Every cart change takes `slow` ms on the way there, so changes overlap. */
async function visitor(slow = 0): Promise<BrowserContext> {
	const context = await browser.newContext({
		extraHTTPHeaders: { 'x-real-ip': crypto.randomUUID() },
		viewport: { width: 1280, height: 800 },
	});
	if (slow)
		await context.route(/\/api\/(cart|sign)/, async (route) => {
			await new Promise((done) => setTimeout(done, slow));
			await route.continue();
		});
	return context;
}
async function open(context: BrowserContext, path: string): Promise<Page> {
	const page = await context.newPage();
	await page.goto(SHOP + path, { waitUntil: 'networkidle' });
	return page;
}
const cart = async (context: BrowserContext) => {
	const found = (await context.cookies(SHOP)).find((c) => c.name === 'cart');
	const items = JSON.parse(decodeURIComponent(found?.value ?? '[]')) as {
		productSlug: string;
		quantity: number;
	}[];
	return Object.fromEntries(items.map((item) => [item.productSlug, item.quantity]));
};
const badge = (page: Page) => page.locator('[data-cart-count]');
const add = (page: Page) => page.getByRole('button', { name: 'Add to cart' });
const settled = async (page: Page) => {
	await page.getByText('Item added to cart').waitFor();
	await page.waitForTimeout(100);
};

test('ten presses as fast as they come add ten', async () => {
	const context = await visitor(150);
	const page = await open(context, A);
	await add(page).evaluate((button: HTMLElement) => {
		for (let i = 0; i < 10; i++) button.click();
	});
	expect(await page.getByText('Adding to cart...').isVisible()).toBe(true);
	await settled(page);
	expect(await cart(context)).toEqual({ 'alder-amber-pocket-studio-pencils': 10 });
	expect(await badge(page).innerText()).toBe('10');
});

test('presses in two windows at once are all kept', async () => {
	const context = await visitor(100);
	const [one, two] = await Promise.all([
		open(context, A),
		open(context, `${SHELF}/alder-cobalt-pocket-studio-pencils`),
	]);
	await Promise.all(
		[one, two].map(async (page) => {
			for (let i = 0; i < 6; i++) {
				await add(page!).click();
				await page!.waitForTimeout(40);
			}
			await settled(page!);
		}),
	);
	expect(await cart(context)).toEqual({
		'alder-amber-pocket-studio-pencils': 6,
		'alder-cobalt-pocket-studio-pencils': 6,
	});
	const order = await open(context, '/order');
	expect(await badge(order).innerText()).toBe('12');
});

test('adding, then moving on at once, still adds, and the count follows', async () => {
	const context = await visitor(200);
	const page = await open(context, A);
	await add(page).click();
	await page.getByRole('link', { name: 'ORDER', exact: true }).click();
	await page.waitForURL('**/order');
	await expect.poll(() => badge(page).innerText()).toBe('1');
	expect(await cart(context)).toEqual({ 'alder-amber-pocket-studio-pencils': 1 });
	await expect.poll(() => page.getByRole('heading', { name: 'Alder Amber' }).count()).toBe(1);
});

test('removing: twice at once, and from two windows', async () => {
	const context = await visitor(100);
	const page = await open(context, A);
	await add(page).click();
	await settled(page);
	await page.goto(`${SHOP}${SHELF}/alder-cobalt-pocket-studio-pencils`, {
		waitUntil: 'networkidle',
	});
	await add(page).click();
	await settled(page);
	const [one, two] = await Promise.all([open(context, '/order'), open(context, '/order')]);
	const remove = (at: Page, what: string) => at.getByRole('button', { name: `Remove ${what}` });
	await Promise.all([
		remove(one!, 'Alder Amber').evaluate(
			(button: HTMLElement) => (button.click(), button.click()),
		),
		remove(two!, 'Alder Cobalt').click(),
	]);
	await expect.poll(() => cart(context)).toEqual({});
	// Whichever window's change came last shows an empty cart; the other shows it once it is opened again.
	for (const at of [one!, two!]) {
		await at.reload({ waitUntil: 'networkidle' });
		expect(await at.getByText('No items in cart').count()).toBe(1);
		expect(await badge(at).isVisible()).toBe(false);
	}
});

test('signed out empties the cart after the presses before it; signed in again starts empty', async () => {
	const context = await visitor(100);
	const page = await open(context, A);
	const user = name('zz');
	const corner = page.locator('header button').first();
	await corner.click();
	await page.getByPlaceholder('Username').fill(user);
	await page.getByPlaceholder('Password').fill('a long password');
	await page.getByRole('button', { name: 'Create login' }).click();
	await expect.poll(() => corner.innerText()).toBe(user);
	await add(page).click();
	await settled(page);
	expect(await badge(page).innerText()).toBe('1');

	// Two more and Sign Out before any of them is answered.
	await corner.click();
	await page.getByRole('button', { name: 'Sign Out' }).waitFor();
	await page.evaluate(() => {
		const press = (text: string) =>
			[...document.querySelectorAll('button')]
				.find((button) => button.textContent === text)!
				.click();
		press('Add to cart');
		press('Add to cart');
		press('Sign Out');
	});
	await expect.poll(() => corner.innerText()).toContain('Log in');
	await page.waitForTimeout(500);
	expect(await context.cookies(SHOP)).toEqual([]);
	expect(await badge(page).isVisible()).toBe(false);

	await corner.click();
	await page.getByPlaceholder('Username').fill(user);
	await page.getByPlaceholder('Password').fill('a wrong password');
	await page.keyboard.press('Enter');
	await page.getByText('Invalid username or password. Please try again.').waitFor();
	await page.getByPlaceholder('Password').fill('a long password');
	await page.keyboard.press('Enter');
	await expect.poll(() => corner.innerText()).toBe(user);
	expect(await cart(context)).toEqual({});
	const history = await open(context, '/order-history');
	expect(await history.getByText('You have no previous orders.').count()).toBe(1);
});

test('without scripts the forms still work', async () => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await open(context, A);
	await add(page).click();
	await page.waitForURL(`**${A}`);
	expect(await cart(context)).toEqual({ 'alder-amber-pocket-studio-pencils': 1 });
	await page.goto(`${SHOP}/order`);
	expect(await page.getByRole('heading', { name: 'Alder Amber' }).count()).toBe(1);
	await page.getByRole('button', { name: 'Remove Alder Amber' }).click();
	await page.getByText('No items in cart').waitFor();
});

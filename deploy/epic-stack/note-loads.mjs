#!/usr/bin/env node
// Presses links between two notes in many orders, on both speeds, and fails when a page asks the server for one note's address with
// another note's id, or when the note shown is not the one in the address. deploy/epic-stack/note-loads.mjs http://localhost:47350
import { chromium } from 'playwright';

const origin = process.argv[2] ?? 'http://localhost:47350';
const A = ['Basic Koala Facts', 'd27a197e'];
const B = ['Koalas like to cuddle', '414f0c09'];
const ORDERS = ['B', 'B B', 'B A', 'B A A', 'A', 'A B', 'B BACK', 'B BACK A', 'B BACK B', 'B BACK THEME', 'B THEME', 'THEME B', 'B BACK FORWARD B'];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const first = await context.newPage();
await first.goto(`${origin}/login`);
await first.waitForLoadState('networkidle');
await first.getByLabel('Username').fill('kody');
await first.getByLabel(/^Password$/).fill('kodylovesyou');
await first.getByRole('button', { name: 'Log in' }).click();
await first.waitForURL((url) => !url.pathname.startsWith('/login'));
await first.close();

let loads = 0;
let wrong = 0;
const fail = (order, hold, gap, what) => {
	wrong++;
	console.log(`WRONG ${order} (answers held ${hold} ms, ${gap} ms between presses): ${what}`);
};
for (const hold of [0, 600])
	for (const gap of [0, 30, 800])
		for (const order of ORDERS) {
			const page = await context.newPage();
			page.on('request', (request) => {
				const url = new URL(request.url());
				if (!url.pathname.startsWith('/api/load/')) return;
				loads++;
				const { noteId } = JSON.parse(url.searchParams.get('params'));
				const address = url.searchParams.get('url');
				if (noteId && !address.includes(noteId)) fail(order, hold, gap, `asks for ${address} with the id ${noteId}`);
			});
			await page.goto(`${origin}/users/kody/notes/${A[1]}`);
			await page.waitForLoadState('networkidle');
			await page.waitForTimeout(400);
			if (hold)
				await page.route(
					(url) => /fragment|\.data|api\/load/.test(url.href),
					async (route) => {
						await new Promise((done) => setTimeout(done, hold));
						await route.continue().catch(() => {});
					},
				);
			for (const step of order.split(' ')) {
				if (step === 'BACK') await page.evaluate(() => history.back());
				else if (step === 'FORWARD') await page.evaluate(() => history.forward());
				else if (step === 'THEME') await page.locator('form[action*=theme] button').first().click();
				else await page.getByRole('main').getByRole('link', { name: (step === 'A' ? A : B)[0], exact: true }).click({ noWaitAfter: true });
				await page.waitForTimeout(gap);
			}
			await page.waitForTimeout(1200 + hold * 2);
			const at = new URL(page.url()).pathname.split('/').pop();
			const [shown] = await page.locator('main h2').allInnerTexts();
			if (shown !== (at === A[1] ? A : B)[0]) fail(order, hold, gap, `at ${at} it shows "${shown}"`);
			await page.close();
		}
await browser.close();
console.log(`${loads} loads, ${wrong} wrong`);
process.exit(wrong || !loads ? 1 : 0);

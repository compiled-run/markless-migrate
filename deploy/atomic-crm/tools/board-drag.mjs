// Dragging a deal card on both sides, never dropped elsewhere (the original's database is only read): after each step,
// where every card stands, which column is marked, what screen readers were told and where the focus is.
//   node deploy/atomic-crm/tools/board-drag.mjs [case…]
import { launch } from './browser.mjs';

const browser = await launch();
const card = (page, column, n) => page.locator('[data-rfd-droppable-id]').nth(column).locator('[data-rfd-draggable-id]').nth(n);
const key = (k) => [k, (page) => page.keyboard.press(k)];
const keys = (column, n, ...ks) => [['focus', async (page) => card(page, column, n).focus()], ...ks.map((k) => key(k))];
const mouse = (x, y) => [`mouse ${x},${y}`, (page) => page.mouse.move(x, y, { steps: 8 })];
const grab = (column, n) => ['press', async (page) => {
	const b = await card(page, column, n).boundingBox();
	await page.mouse.move(b.x + 40, b.y + 30);
	await page.mouse.down();
}];
const finger = (type) => (x, y) => [`${type} ${x},${y}`, async (page) => {
	page.cdp ??= await page.context().newCDPSession(page);
	await page.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
}];
const CASES = {
	'keyboard, in its column': keys(0, 1, 'Space', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'Tab', 'Escape'),
	'keyboard, to other columns': keys(0, 2, 'Space', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'Escape'),
	'keyboard, back in place': keys(1, 0, 'Space', 'ArrowRight', 'ArrowLeft', 'Escape'),
	'keyboard, dropped where it was': keys(1, 1, 'Space', 'ArrowDown', 'ArrowUp', 'Space'),
	'keyboard, last card': keys(2, 5, 'Space', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Escape'),
	'keyboard, out of view': keys(0, 5, 'Space', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'Escape'),
	'keyboard, a click ends it': [...keys(0, 1, 'Space', 'ArrowDown'), ['click', (page) => page.mouse.click(5, 400)]],
	'mouse, in its column': [grab(0, 0), mouse(110, 300), mouse(110, 420), mouse(110, 330), key('Escape'), ['let go', (page) => page.mouse.up()]],
	'mouse, to other columns': [grab(0, 1), mouse(350, 320), mouse(350, 400), mouse(560, 380), mouse(420, 300), key('Escape'), ['let go', (page) => page.mouse.up()]],
	'mouse, over nothing': [grab(0, 1), mouse(400, 60), ['let go', (page) => page.mouse.up()]],
	'mouse, 4 px and let go': [grab(0, 1), ['4 px', async (page) => {
		const b = await card(page, 0, 1).boundingBox();
		await page.mouse.move(b.x + 44, b.y + 30);
	}], ['another button', (page) => page.keyboard.press('Escape')], ['let go', (page) => page.mouse.up()]],
	'finger held': [finger('touchStart')(110, 330), finger('touchMove')(130, 420), finger('touchMove')(350, 420), key('Escape'), finger('touchEnd')()],
};
const only = process.argv.slice(2);
const seen = {};
for (const [side, origin] of [['old', 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']]) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch: true });
	// nothing is written but the signing in
	if (side === 'old') await context.route('**/rest/v1/**', (route) => (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.continue() : route.abort()));
	const page = await context.newPage();
	page.setDefaultTimeout(8000);
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	for (const [name, steps] of Object.entries(CASES)) {
		if (only.length && !only.some((o) => name.includes(o))) continue;
		await page.goto('about:blank');
		await page.goto(`${origin}/deals`);
		await page.locator('[data-rfd-draggable-id]').first().waitFor();
		await page.waitForLoadState('networkidle');
		for (const [i, [step, run]] of steps.entries()) {
			await run(page);
			await page.waitForTimeout(800);
			const result = await page.evaluate(() => {
				const columns = [...document.querySelectorAll('[data-rfd-droppable-id]')];
				const cards = columns.map((c) => [...c.querySelectorAll('[data-rfd-draggable-id]')].map((k) => {
					const r = k.getBoundingClientRect();
					return `${k.dataset.rfdDraggableId}@${Math.round(r.x)},${Math.round(r.y)}`;
				}).join(' '));
				const at = document.activeElement;
				return { said: document.querySelector('[id^="rfd-announcement"]')?.textContent.replace(/\s+/g, ' ').trim(), marked: columns.filter((c) => c.classList.contains('bg-muted')).map((c) => c.dataset.rfdDroppableId).join(), scroll: Math.round(scrollY), address: location.href.replace(/^.*?:\d+(\/#)?/, '').replace(/\?.*/, ''), focus: at === document.body ? 'body' : at.dataset.rfdDraggableId ?? at.tagName, height: columns.map((c) => Math.round(c.getBoundingClientRect().height)).join(), cards };
			});
			(seen[`${name}: ${i + 1} ${step}`] ??= {})[side] = result;
		}
		await page.mouse.up();
	}
}
let bad = 0;
for (const [name, { old, new: neu }] of Object.entries(seen)) {
	const differ = Object.keys(old).filter((k) => JSON.stringify(old[k]) !== JSON.stringify(neu?.[k]));
	if (!differ.length) {
		console.log(`same ${name}: ${old.said ?? ''}`);
		continue;
	}
	bad++;
	console.log(`DIFFERENT ${name}`);
	for (const k of differ) {
		if (k !== 'cards') console.log(`  ${k}\n  - ${old[k]}\n  + ${neu?.[k]}`);
		else old.cards.forEach((c, i) => c !== neu?.cards[i] && console.log(`  column ${i}\n  - ${c}\n  + ${neu?.cards[i]}`));
	}
}
console.log(`${Object.keys(seen).length - bad} of ${Object.keys(seen).length} the same`);
await browser.close();
process.exit(bad ? 1 : 0);

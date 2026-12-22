// Moves of a deal card one after another, really saved (the port only): within its column, to another, and back; first
// each once the last has been drawn, then as fast as a hand does it, by mouse and by keyboard; with and without 300 ms
// added to every request. After each, the board must show it at once; at the end, a new load must show the same.
//   node deploy/atomic-crm/tools/board-moves.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`));
// The fast ones several times: whether a board drawn before the last move lands on it is a matter of milliseconds.
const HOW = ['waiting', 'fast', 'fast', 'fast', 'fast', 'keyboard'];
for (const delay of [0, 40, 300]) for (const how of HOW) {
	const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
	await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
	await page.goto(`${origin}/deals`);
	await page.waitForTimeout(1200);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: delay, downloadThroughput: -1, uploadThroughput: -1 });
	const board = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-rfd-droppable-id]')].map((c) => [c.dataset.rfdDroppableId, [...c.querySelectorAll('[data-rfd-draggable-id]')].map((k) => k.dataset.rfdDraggableId)])));
	const sums = () => page.evaluate(() => [...document.querySelectorAll('[data-rfd-droppable-id]')].map((c) => c.previousElementSibling.querySelector('p').textContent).join(' '));
	const box = (id) => page.locator(`[data-rfd-draggable-id="${id}"]`).boundingBox();
	const start = await board();
	const id = start.opportunity[0];
	const moves = [['its own column', 'opportunity', 2], ['another column', 'won', 0], ['back', 'opportunity', 0]];
	for (const [where, stage, index] of moves) {
		const name = `${delay} ms, ${how}, to ${where}`;
		const before = await board();
		const same = before[stage].includes(id);
		if (how === 'keyboard') {
			await page.locator(`[data-rfd-draggable-id="${id}"]`).focus();
			await page.keyboard.press('Space');
			const columns = Object.keys(before);
			const [from, to] = [columns.findIndex((c) => before[c].includes(id)), columns.indexOf(stage)];
			if (same) for (let i = before[stage].indexOf(id); i < index; i++) await page.keyboard.press('ArrowDown');
			for (let i = 0; i < Math.abs(to - from); i++) await page.keyboard.press(to > from ? 'ArrowRight' : 'ArrowLeft');
			await page.keyboard.press('Space');
		} else {
			const from = await box(id);
			const others = before[stage].filter((d) => d !== id);
			const at = await box(others[index]);
			await page.mouse.move(from.x + 40, from.y + 30);
			await page.mouse.down();
			await page.mouse.move(from.x + 48, from.y + 40, { steps: 3 });
			// the card's edge just past the middle of the one whose place it takes
			await page.mouse.move(at.x + 48, same ? at.y - from.height / 2 + 34 : at.y + 34, { steps: 10 });
			await page.waitForTimeout(260);
			await page.mouse.up();
		}
		// the card is put down within the half second its fall takes, whatever the network does
		await page.waitForFunction(([id, stage]) => { const c = document.querySelector(`[data-rfd-draggable-id="${id}"]`); return c && !c.style.position && c.closest('[data-rfd-droppable-id]').dataset.rfdDroppableId === stage; }, [id, stage], { timeout: 900 }).then(() => say(true, name), () => say(false, name, 'not in its column 0.9 s after it was let go'));
		const now = await board();
		if (how !== 'keyboard' && now[stage].indexOf(id) !== index) say(false, name, `at ${now[stage].indexOf(id)}, not ${index}`);
		if (how === 'waiting') await page.waitForTimeout(900 + delay * 9);
	}
	const shown = [JSON.stringify(await board()), await sums()];
	await page.waitForTimeout(1500 + delay * 14);
	const drawn = [JSON.stringify(await board()), await sums()];
	say(drawn.join() === shown.join(), `${delay} ms, ${how}: the server's board is the one shown`, drawn.join() === shown.join() ? '' : `\n  shown ${shown}\n  drawn ${drawn}`);
	await page.reload();
	await page.waitForTimeout(700 + delay * 3);
	const loaded = [JSON.stringify(await board()), await sums()];
	say(loaded.join() === shown.join(), `${delay} ms, ${how}: and so is a new load`, loaded.join() === shown.join() ? '' : `\n  shown  ${shown}\n  loaded ${loaded}`);
	say(!errors.length, `${delay} ms, ${how}: no error in the page`, errors.join(' | '));
	await context.close();
}
console.log(failed ? `${failed} failed` : 'all moves saved and shown');
await browser.close();
process.exit(failed ? 1 : 0);

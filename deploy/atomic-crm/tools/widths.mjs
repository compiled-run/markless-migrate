// A window that crosses 768 px and comes back at once must end with the layout of its width: a desktop's page made a phone's and
// back, and a phone's made a desktop's and back, 0 to 600 ms apart. Port only; each try has a page of its own.
//   node deploy/atomic-crm/tools/widths.mjs [origin]
import { launch } from './browser.mjs';

const ORIGIN = process.argv[2] ?? 'http://127.0.0.1:47360';
const browser = await launch();
let wrong = 0;
for (const [from, over, back, phone] of [[1280, 767, 768, false], [500, 768, 767, true]])
	for (const gap of [0, 5, 10, 14, 18, 22, 26, 30, 40, 60, 120, 600]) {
		const stayed = [];
		for (let run = 0; run < 3; run++) {
			const context = await browser.newContext({ viewport: { width: from, height: 800 } });
			await context.request.post(`${ORIGIN}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
			const page = await context.newPage();
			await page.goto(`${ORIGIN}/companies/52/show`);
			await page.waitForTimeout(1200);
			await page.setViewportSize({ width: over, height: 800 });
			await page.waitForTimeout(gap);
			await page.setViewportSize({ width: back, height: 800 });
			await page.waitForTimeout(1200);
			stayed.push(await page.evaluate(() => !!document.querySelector('nav[aria-label="CRM navigation"]')));
			await context.close();
		}
		const ok = stayed.every((is) => is === phone);
		if (!ok) wrong++;
		console.log(`${ok ? 'ok  ' : 'FAIL'}  ${from} px, ${over}, after ${gap} ms ${back}: ${stayed.map((is) => (is ? "a phone's" : "a desktop's")).join(', ')}`);
	}
await browser.close();
process.exitCode = wrong ? 1 : 0;

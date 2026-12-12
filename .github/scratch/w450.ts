// Scratch only: the 450 px toolbar and actions island on a hosted runner, as the check's freeze opens the page.
import { chromium } from 'playwright';
import { defaultEnv, LAUNCH, openPage } from '../../src/check/browser.ts';
import { blocker } from '../../src/check/trackers.ts';
const b = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
for (const width of [450, 451]) for (const port of [4560, 4561]) {
	const { page, context } = await openPage(b as never, defaultEnv(`http://127.0.0.1:${port}`, { block: blocker({ add: ['excalidraw.com', 'googleapis.com', 'firebaseio.com'] }) }), { width, height: 800, isMobile: false, name: 'w' } as never);
	await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
	for (const t of [1000, 3000]) {
		await page.waitForTimeout(t);
		console.log(width, port, `+${t}`, await page.evaluate(() => {
			const island = [...document.querySelectorAll<HTMLElement>('.mobile-shape-actions')].find((e) => e.checkVisibility());
			const bar = [...document.querySelectorAll<HTMLElement>('.mobile-toolbar')].find((e) => e.checkVisibility());
			return `island w=${island?.getBoundingClientRect().width.toFixed(2)} buttons=${[...(island?.querySelectorAll('button') ?? [])].filter((x) => x.checkVisibility()).map((x) => x.getAttribute('aria-label')).join(',')} | toolbar w=${bar?.getBoundingClientRect().width.toFixed(2)} tools=${[...(bar?.querySelectorAll('button') ?? [])].map((x) => x.getAttribute('aria-label')).join(',')} | fonts ${[...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).join('/')}`;
		}));
	}
	await context.close();
}
await b.close();

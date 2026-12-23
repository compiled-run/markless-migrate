import type { Page, PageScreenshotOptions } from 'playwright';

/**
 * A picture of the whole page. Chromium takes one of more than the window by making the window 1x1 for a moment, and tells the
 * page: `resize` and media queries fire, and an app that has a phone's layout of its own swaps it in and back, and is photographed
 * half drawn. The page's scripts rest while it is taken, so nothing answers a size the page never had.
 */
export async function fullPageShot(page: Page, options: Omit<PageScreenshotOptions, 'fullPage'> = {}): Promise<Buffer> {
	const take = () => page.screenshot({ ...options, fullPage: true });
	// The other engines take it without telling the page, and have no such switch.
	const session = await page.context().newCDPSession(page).catch(() => undefined);
	if (!session) return take();
	try {
		await session.send('Emulation.setScriptExecutionDisabled', { value: true });
		return await take();
	} finally {
		await session.send('Emulation.setScriptExecutionDisabled', { value: false }).catch(() => {});
		await session.detach().catch(() => {});
	}
}

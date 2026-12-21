import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { sampleScrollPage } from '../src/check/scroll-motion.ts';

// A bar that pulses for ever (a progress bar's skeleton pulse) beside a card the scroll position fades.
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Endless</title><style>
@keyframes pulse { 50% { opacity: .5 } }
.bar { position: fixed; inset: 0 0 auto; height: 3px; background: #000; animation: pulse .7s ease-in-out infinite }
main { height: 4000px }
</style></head><body><div class="bar"></div><main><div class="card">Card</div></main>
<script>addEventListener('scroll', () => (document.querySelector('.card').style.opacity = String(1 - scrollY / 8000)));</script>
</body></html>`;

let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

test('an animation that never ends is not read as moving with the scroll; what the scroll moves still is', async () => {
	const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	try {
		await tab.setContent(page);
		const { tracks } = await tab.evaluate(sampleScrollPage, { steps: 8, max: 60, want: [] });
		assert.deepEqual(tracks.map((t) => t.sig), ['div.card#0']);
	} finally {
		await tab.close();
	}
});

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { missingReaction } from '../src/check/journeys-compare.ts';
import { readReaction, snapshot, watchReaction, type StepResult } from '../src/check/journeys.ts';

// A menu as a React library mounts it on the original: put in on the press, then an effect tells its submenu's trigger it is
// collapsed. The port ships the same menu hidden, the trigger already collapsed, and shows it on the press.
const ORIGINAL = `<!doctype html><html lang="en"><body><main><button id="open" aria-haspopup="menu" aria-expanded="false">Open</button>
<button id="toggle" aria-expanded="false">Details</button></main>
<script>
document.getElementById('open').onclick = (e) => {
	e.currentTarget.setAttribute('aria-expanded', 'true');
	const menu = document.createElement('div');
	menu.setAttribute('role', 'menu');
	menu.innerHTML = '<div role="menuitem" id="sub" aria-haspopup="menu">Invite users</div><div role="menuitem">Profile</div>';
	document.body.append(menu);
	queueMicrotask(() => document.getElementById('sub').setAttribute('aria-expanded', 'false'));
};
document.getElementById('toggle').onclick = (e) => e.currentTarget.setAttribute('aria-expanded', 'true');
</script></body></html>`;
const PORT = `<!doctype html><html lang="en"><body><main><button id="open" aria-haspopup="menu" aria-expanded="false">Open</button>
<button id="toggle" aria-expanded="false">Details</button></main>
<div id="layer" hidden><div role="menu"><div role="menuitem" aria-haspopup="menu" aria-expanded="false">Invite users</div><div role="menuitem">Profile</div></div></div>
<script>
document.getElementById('open').onclick = (e) => {
	e.currentTarget.setAttribute('aria-expanded', 'true');
	document.getElementById('layer').hidden = false;
};
</script></body></html>`;

let browser: Browser;
let page: Page;
before(async () => {
	browser = await chromium.launch();
	page = await browser.newPage();
});
after(async () => {
	await browser?.close();
});

async function stepOn(html: string, step: () => void): Promise<StepResult> {
	await page.setContent(html);
	await page.evaluate(watchReaction);
	await page.evaluate(step);
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0))));
	const reaction = { ...(await page.evaluate(readReaction)), regions: [] };
	return { url: '', navigated: false, added: [], removed: [], requests: [], errors: [], reaction } as unknown as StepResult;
}

test('a state an element put in during the step is first given as it mounts is part of it appearing: the port that ships it already set answers the same', async () => {
	const open = () => document.getElementById('open')!.click();
	const old = await stepOn(ORIGINAL, open);
	assert.ok(!old.reaction!.changes.some((c) => c.includes('Invite users')), old.reaction!.changes.join('\n'));
	const port = await stepOn(PORT, open);
	assert.deepEqual(missingReaction([old], port).changes, []);
});

test('seeded: a state the step changes on an element that was there before, which the port leaves, stays missing', async () => {
	const toggle = () => document.getElementById('toggle')!.click();
	const old = await stepOn(ORIGINAL, toggle);
	const port = await stepOn(PORT, toggle);
	assert.deepEqual(missingReaction([old], port).changes, ['button "Details" aria-expanded: false → true']);
});

test('seeded: an element put in during the step that then changes a state it went in with still changes it', async () => {
	const result = await stepOn(ORIGINAL, () => {
		const item = document.createElement('div');
		item.setAttribute('role', 'menuitem');
		item.setAttribute('aria-expanded', 'true');
		item.textContent = 'Account';
		document.body.append(item);
		queueMicrotask(() => item.setAttribute('aria-expanded', 'false'));
	});
	assert.ok(result.reaction!.changes.includes('menuitem "Account" aria-expanded: true → false'), result.reaction!.changes.join('\n'));
});

// A page that names its public origin (og:url) in a link, served for the check from another address.
const named = (origin: string, link: string) => `<!doctype html><html lang="en"><head><meta property="og:url" content="${origin}/create"></head>
<body><main><a href="https://v0.dev/chat/api/open?url=${link}/init/v0?preset=a">Open in v0</a></main></body></html>`;

async function linksOf(html: string): Promise<string[]> {
	await page.route('http://port.test/**', (route) => route.fulfill({ contentType: 'text/html', body: html }));
	await page.goto('http://port.test/create');
	await page.unroute('http://port.test/**');
	return (await snapshot(page, ['http://port.test'])).filter((line) => line.startsWith('- /url:'));
}

test("a link naming the origin the page declares its own (og:url) reads as one on the origin it was served from", async () => {
	assert.deepEqual(await linksOf(named('https://public.example', 'https://public.example')), ['- /url: https://v0.dev/chat/api/open?url=/init/v0?preset=a']);
	assert.deepEqual(await linksOf(named('https://public.example', 'http://port.test')), ['- /url: https://v0.dev/chat/api/open?url=/init/v0?preset=a']);
});

test('seeded: a link naming an origin the page does not declare its own keeps it', async () => {
	assert.deepEqual(await linksOf(named('https://public.example', 'https://elsewhere.example')), ['- /url: https://v0.dev/chat/api/open?url=https://elsewhere.example/init/v0?preset=a']);
});

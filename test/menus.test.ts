import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { judgeMenus } from '../src/check/menus-compare.ts';
import { observeMenus } from '../src/check/menus.ts';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS, type Failure } from '../src/check/types.ts';

// A site whose header shows its links on a desktop and a menu button on a phone; `twice` opens the menu twice, offset, with items that do nothing; `dead` opens it once with items that do nothing.
const site = (broken: false | 'twice' | 'dead') => (path: string) => {
	const body = path === '/docs' ? '<h1>Docs</h1>' : '<h1>Home</h1><p id="note"></p>';
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Site</title><style>
body{margin:0;font:16px sans-serif} header{display:flex;gap:16px;padding:12px} .links{display:flex;gap:12px} #toggle{display:none}
@media (max-width: 700px) { .links{display:none} #toggle{display:block} }
[role=menu]{position:fixed;top:60px;left:20px;width:200px;background:#fff;border:1px solid #888;padding:8px} [role=menu] > *{display:block;padding:8px}
</style></head><body><header><nav aria-label="Main" class="links"><a href="/">Home</a><a href="/docs">Docs</a></nav>
<button id="toggle" aria-haspopup="menu" aria-expanded="false" aria-controls="menu">Menu</button></header>
<div role="menu" id="menu" aria-label="Site" hidden><a role="menuitem" href="/docs">Docs</a><button role="menuitem" id="join">Join the list</button></div>
<main>${body}</main><footer><a href="/docs">Docs</a></footer>
<script>
const menu = document.getElementById('menu');
const shut = () => { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); for (const c of document.querySelectorAll('.copy')) c.remove(); };
toggle.onclick = () => {
	menu.hidden = false;
	toggle.setAttribute('aria-expanded', 'true');
	${broken === 'dead' ? '' : broken ? "const copy = menu.cloneNode(true); copy.removeAttribute('id'); copy.className = 'copy'; copy.style.top = '68px'; copy.style.left = '28px'; document.body.append(copy); for (const a of document.querySelectorAll('[role=menuitem]')) a.addEventListener('click', (e) => e.preventDefault());" : "join.onclick = () => { shut(); const n = document.getElementById('note'); if (n) n.textContent = 'You joined the list'; };"}
};
</script></body></html>`;
};

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(pages: (path: string) => string): Promise<string> {
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		if (path !== '/' && path !== '/docs') return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(pages(path));
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

async function menus(old: (path: string) => string, next: (path: string) => string) {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	return judgeMenus('/', await observeMenus(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', VIEWPORTS));
}

const mine = (failures: readonly Failure[]) => failures.filter((f) => !f.accepted && /^(tap|click) .* at (desktop|mobile)|visible copies/.test(f.check));

test('a phone menu the port opens twice, whose items do nothing, is red at the phone width with touch: the copies, and each dead item', async () => {
	const { failures, menus: counts } = await menus(site(false), site('twice'));
	const checks = failures.map((f) => `${f.check}: ${f.actual}`);
	assert.ok(failures.some((f) => f.check === 'tap button "Menu" at mobile: visible copies' && /menu "Site" \(2 copies, the original shows 1\)/.test(f.actual)), JSON.stringify(checks));
	assert.ok(failures.some((f) => f.check === 'tap button "Menu" at mobile, then tap menuitem "Docs"' && /old: goes to \/docs/.test(f.expected)), JSON.stringify(checks));
	assert.ok(failures.some((f) => f.check === 'tap button "Menu" at mobile, then tap menuitem "Join the list"'), JSON.stringify(checks));
	assert.ok(failures.every((f) => f.viewport === 'mobile'), JSON.stringify(checks));
	assert.deepEqual(counts.find((c) => c.viewport === 'mobile'), { viewport: 'mobile', input: 'touch', openers: 1, opened: 1, pressed: 2, skipped: 0 });
	assert.equal(counts.find((c) => c.viewport === 'desktop')?.openers, 0);
});

test('a menu opened once whose items do nothing is red for each item, with what the original did and that the menu stays open', async () => {
	const { failures } = await menus(site(false), site('dead'));
	const join = failures.find((f) => f.check === 'tap button "Menu" at mobile, then tap menuitem "Join the list"');
	assert.ok(join, JSON.stringify(failures.map((f) => f.check)));
	assert.match(join.expected, /old: closes what was open/);
	assert.match(join.actual, /new: nothing happens: what it opened stays open and nothing else changes/);
	assert.ok(!failures.some((f) => /visible copies/.test(f.check)), JSON.stringify(failures.map((f) => f.check)));
});

test('the same menu on both sides, and links both pages show twice (header and footer), are no difference', async () => {
	const { failures, menus: counts } = await menus(site(false), site(false));
	assert.deepEqual(failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.equal(counts.find((c) => c.viewport === 'mobile')?.pressed, 2);
});

test('check runs it at every viewport when it taps on phones', async () => {
	const [a, b] = await Promise.all([serve(site(false)), serve(site('twice'))]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: VIEWPORTS, browser, concurrency: 1, touch: { profiles: ['android'] } });
	const red = mine(report.routes.flatMap((r) => r.failures));
	assert.ok(red.some((f) => f.check === 'tap button "Menu" at mobile: visible copies'), JSON.stringify(red.map((f) => f.check)));
	assert.ok(red.some((f) => /^tap button "Menu" at mobile, then tap menuitem/.test(f.check)), JSON.stringify(red.map((f) => f.check)));
});

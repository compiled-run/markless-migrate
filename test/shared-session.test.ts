import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { runCheck, stepsDone } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

interface App {
	readonly server: Server;
	readonly origin: string;
	readonly sessions: Set<string>;
	/** Session tokens in the order they were issued: the first is the role's own. */
	readonly issued: string[];
	/** The route's steps running when the role's own session was ended. */
	readonly ended: string[];
}

// A signed-in page with a visible "Log out" button and a user menu whose last item logs out too. Sessions live on the
// server and are deleted on use, so a press of either ends the session for every browser holding its cookie.
function app(name: string, endAfter?: number): Promise<App> {
	const sessions = new Set<string>();
	const issued: string[] = [];
	const ended: string[] = [];
	let loads = 0;
	const server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://x');
		const sid = /(?:^|; )sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
		if (req.method === 'POST' && url.pathname === '/session') {
			const token = randomUUID();
			sessions.add(token);
			issued.push(token);
			return void res.writeHead(303, { location: '/', 'set-cookie': `sid=${token}; Path=/; HttpOnly` }).end();
		}
		if (req.method === 'POST' && url.pathname === '/logout') {
			if (sid) sessions.delete(sid);
			if (sid && sid === issued[0]) ended.push(/running: (.*)\)$/.exec(stepsDone('/'))?.[1] ?? stepsDone('/'));
			return void res.writeHead(303, { location: '/', 'set-cookie': 'sid=; Path=/; Max-Age=0' }).end();
		}
		if (url.pathname === '/login') return void res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html lang="en"><title>Sign in</title><main><h1>Sign in</h1><form method="post" action="/session"><button>Sign in</button></form></main>');
		if (url.pathname !== '/') return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		// `endAfter`: the server itself ends the role's session after that many page loads of it, as a stage pressing Log out would.
		if (endAfter !== undefined && sid && sid === issued[0] && ++loads > endAfter) sessions.delete(sid);
		const signedIn = Boolean(sid && sessions.has(sid));
		const page = signedIn
			? `<p id="who">Signed in as Ada</p>
<form method="post" action="/logout"><button>Log out</button></form>
<button id="wave" onclick="document.getElementById('who').textContent += '!'">Wave</button>
<div><button id="m" aria-haspopup="menu" aria-expanded="false">Ada</button>
<div id="l" role="menu" hidden><a role="menuitem" tabindex="-1" href="/">Profile</a><button role="menuitem" tabindex="-1" id="tidy">Tidy</button><button role="menuitem" tabindex="-1" id="out">Log out</button></div></div>
<script>const its = [...l.children]; const close = () => { l.hidden = true; m.setAttribute('aria-expanded', 'false'); m.focus(); };
m.onclick = () => { if (!l.hidden) return close(); l.hidden = false; m.setAttribute('aria-expanded', 'true'); its[0].focus(); };
l.addEventListener('keydown', (e) => { const i = its.indexOf(document.activeElement); if (e.key === 'ArrowDown') { e.preventDefault(); its[(i + 1) % its.length].focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); its[(i + its.length - 1) % its.length].focus(); } if (e.key === 'Escape') close(); });
addEventListener('click', (e) => { if (!l.hidden && !l.contains(e.target) && e.target !== m) close(); });
tidy.onclick = close;
out.onclick = async () => { await fetch('/logout', { method: 'POST' }); location.href = '/login'; };</script>`
			: '<p id="who">Signed out</p><a href="/login">Sign in</a>';
		res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><title>Notes</title><main><h1>Notes</h1>${page}</main>`);
	});
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, origin: `http://${name}:${(server.address() as AddressInfo).port}`, sessions, issued, ended })));
}

let browser: Browser;
const opened: App[] = [];
const auth = { dir: '.', loginRoute: '/login', roles: { member: { login: [{ goto: '/login' }, { click: { role: 'button', name: 'Sign in' } }, { wait: '!/login' }] } } };
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	for (const a of opened) {
		a.server.closeAllConnections();
		a.server.close();
	}
});

test("no stage presses a control that ends the session in the role's shared session: it is still alive on both sides after every stage", async () => {
	// Different host names, so the old session's cookie goes only to the old app.
	const [old, next] = await Promise.all([app('127.0.0.1'), app('localhost')]);
	opened.push(old, next);
	const report = await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, auth, motion: {}, probes: {}, controls: {}, behaviours: true, shortcuts: true, longPress: true, reentry: true, layerDrag: true, touch: { profiles: ['android'] } });
	const member = report.routes.find((r) => r.role === 'member')!;
	assert.ok(member, JSON.stringify(report.routes.map((r) => r.role)));
	for (const [side, a] of [['old', old], ['new', next]] as const) assert.ok(a.issued.length, `${side}: the role signed in`);
	const ended = ([['old', old], ['new', next]] as const).filter(([, a]) => !a.sessions.has(a.issued[0]!)).map(([side, a]) => `${side}: ended during ${[...new Set(a.ended)].join(' | ')}`);
	assert.deepEqual(ended, [], "the role's own session is alive on both sides");
	// What the stages leave alone is said: the probes list Log out as left alone, control parity as held back.
	assert.ok(member.probes?.controls.some((c) => c.control === 'button "Log out"' && c.state.startsWith('left alone: it ends the session')), JSON.stringify(member.probes?.controls));
	assert.ok(member.controlParity?.heldBack?.some((k) => /Log out/.test(k)), JSON.stringify(member.controlParity));
	assert.deepEqual(member.failures.filter((f) => f.dimension === 'auth').map((f) => f.check), []);
	const lost = member.failures.filter((f) => /not found again|not on the page/.test(f.actual));
	assert.deepEqual(lost.map((f) => `${f.check}: ${f.actual}`), []);
});

test("a role's session that ends part way through a route's check is said, on the side it ended on, so the signed-out pages compared after it are never green", async () => {
	const [old, next] = await Promise.all([app('127.0.0.1', 6), app('localhost')]);
	opened.push(old, next);
	const report = await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, auth });
	const member = report.routes.find((r) => r.role === 'member')!;
	assert.ok(!old.sessions.has(old.issued[0]!) && next.sessions.has(next.issued[0]!), 'the old app ended the role\'s session, the new one kept it');
	const said = member.failures.filter((f) => f.dimension === 'auth' && /session/.test(f.check));
	assert.deepEqual(said.map((f) => f.check), ['the member session on the old app through the route\'s check'], JSON.stringify(member.failures.map((f) => f.check)));
	assert.match(said[0]!.actual, /^signed out by the end: the page no longer shows the role/);
	assert.ok(!member.ok);
});

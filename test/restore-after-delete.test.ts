import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

interface App {
	readonly server: Server;
	readonly origin: string;
	deletes: number;
	/** Whether each load of the page after the first delete found the note. */
	readonly loads: boolean[];
	there: boolean;
}

// A note's page with a Delete button that asks nothing: once pressed the note is gone from the server, for everyone.
function app(): Promise<App> {
	const self = { deletes: 0, loads: [] as boolean[], there: true } as unknown as App;
	const server = createServer((req, res) => {
		if (req.method === 'POST' && req.url === '/restore') {
			self.there = true;
			return void res.writeHead(204).end();
		}
		if (req.method === 'POST') {
			self.there = false;
			self.deletes++;
			return void res.writeHead(303, { location: '/' }).end();
		}
		if (req.url !== '/') return void res.writeHead(404).end();
		if (self.deletes) self.loads.push(self.there);
		const body = self.there ? '<h1>Groceries</h1><p id="p">Milk</p><button type="button" onclick="document.getElementById(\'p\').textContent += \'!\'">Shout</button><form method="post" action="/delete"><button>Delete</button></form>' : '<h1>Not found</h1>';
		res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><title>Note</title><main>${body}</main></html>`);
	});
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(Object.assign(self, { server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }))));
}

let browser: Browser;
const opened: App[] = [];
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

const check = async (commands: (a: App) => string | undefined) => {
	const [old, next] = await Promise.all([app(), app()]);
	opened.push(old, next);
	const [o, n] = [commands(old), commands(next)];
	const report = await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, motion: {}, ...(o && n ? { restore: { old: o, new: n } } : {}) });
	return { apps: [old, next], report };
};

test('what a journey deletes is put back by each side’s command before the journeys and stages after it', async () => {
	for (const a of (await check((x) => `curl -sf -X POST ${x.origin}/restore`)).apps) {
		assert.ok(a.deletes > 0, 'Delete was pressed for real');
		assert.ok(a.there, 'the note is back');
		// The page the deleting press itself lands on is the one load without the note.
		assert.equal(a.loads.filter((there) => !there).length, a.deletes, JSON.stringify(a.loads));
		assert.ok(a.loads.some((there) => there), 'later stages load the note');
	}
});

test('a command that fails stops the route, red, and says which side was not put back', async () => {
	const { report } = await check(() => 'echo no such database >&2; exit 3');
	assert.equal(report.ok, false);
	assert.match(report.routes[0]!.failures.map((f) => f.actual).join(' | '), /--restore-(old|new) failed, so what a journey deleted is not back: no such database/);
});

// A bare part of a control (the box of an arrow in a select's trigger) that changes a state as the control is used: the probes name it by
// the control it is in, so a form with other wrappers elsewhere reads the same; a part that no longer changes is still found.
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { checkProbes } from '../src/check/probes.ts';
import { VIEWPORTS } from '../src/check/types.ts';

const page = (name: string, marks = true) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Form</title></head><body><main>
<form><p>${name}</p><div>
<button id="rows" type="button" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-label="Rows">25<span aria-hidden="true" class="arrow">v</span></button>
<div id="list" role="listbox" aria-label="Rows" hidden style="position: absolute; background: #fff"><div role="option" tabindex="-1" aria-selected="true">25</div><div role="option" tabindex="-1" aria-selected="false">50</div></div>
</div></form></main>
<script>
const rows = document.getElementById('rows'), list = document.getElementById('list'), arrow = document.querySelector('.arrow');
const set = (open) => { list.hidden = !open; rows.setAttribute('aria-expanded', open); ${marks ? "arrow.toggleAttribute('data-popup-open', open);" : ''} if (open) list.firstElementChild.focus(); };
rows.onclick = () => set(list.hidden);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !list.hidden) { set(false); rows.focus(); } });
addEventListener('pointerdown', (e) => { if (!e.target.closest('#list, #rows')) set(false); });
</script></body></html>`;

const PAGES = { '/plain': page('Name Ada'), '/wrapped': page('<span>*</span> <span>Name</span> <span>Ada</span>'), '/unmarked': page('Name Ada', false) };
let browser: Browser;
const servers: Server[] = [];
const origins: Record<string, string> = {};
before(async () => {
	browser = await chromium.launch();
	for (const [path, html] of Object.entries(PAGES)) {
		const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
		await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
		servers.push(server);
		origins[path] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	}
});
after(async () => {
	await browser?.close();
	for (const server of servers) server.close();
});

const widgets = async (to: string) => {
	const { failures } = await checkProbes(browser, { old: defaultEnv(origins['/plain']!), new: defaultEnv(origins[to]!) }, '/', VIEWPORTS[0]!);
	return failures.filter((f) => /widget: /.test(`${f.expected} ${f.actual}`)).map((f) => `${f.expected} | ${f.actual}`);
};

test('a part of a control is named by the control, whatever wrappers the form around it has', async () => {
	assert.deepEqual(await widgets('/wrapped'), []);
});

test('a part that is not marked while the list is open is still found', async () => {
	const found = await widgets('/unmarked');
	assert.ok(found.some((line) => /span in button\[combobox\] #1: .*data-popup-open/.test(line)), found.join('\n'));
});

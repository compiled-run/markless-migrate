// convert's capture of the row a list on React state shows once its control is used, on a page that renders it as Radix's
// Toast does: the press portals a row into the viewport's list, away from where the source maps it.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { captureRows } from '../src/convert/state-rows.ts';

const PAGE = `<!doctype html><html><body><main><button id="add">Add toast</button><div><button>Focusable before viewport</button><div role="region" tabindex="-1"><ol tabindex="-1"></ol></div><button>Focusable after viewport</button></div></main><script>
let count = 0;
document.getElementById('add').addEventListener('click', () => {
	const n = ++count;
	document.querySelector('ol').insertAdjacentHTML('beforeend', '<li tabindex="0" class="_root_x_' + n + '" data-testid="toast-' + n + '"><div>Toast ' + n + ' title</div></li>');
	document.body.insertAdjacentHTML('beforeend', '<span role="status">Notification Toast ' + n + ' title</span>');
});
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser.close();
	server.close();
});

test('the control used once on a fresh load: the row it inserted into an element the page loaded with, and where', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'state-rows-'));
	try {
		const controls = [{ key: 'toasts', control: { sig: 'button||Add toast', nth: 0 } }];
		const got = await captureRows(browser, origin, '/', dir, controls);
		assert.deepEqual(got.rows, [{ key: 'toasts', inserted: [{ html: '<li tabindex="0" class="_root_x_1" data-testid="toast-1"><div>Toast 1 title</div></li>', parent: { sig: 'ol||', nth: 0 }, before: null }] }]);
		assert.ok(got.reached?.includes('_root_x_1'), JSON.stringify(got.reached));
		// A control the page does not have records no row.
		assert.deepEqual((await captureRows(browser, origin, '/', dir, [{ key: 'none', control: { sig: 'button||Remove', nth: 0 } }])).rows, []);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

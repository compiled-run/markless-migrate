import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { captureReveals } from '../src/convert/reveal.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A code view whose file tree chooses the file shown, and whose Copy copies the chosen file: what it copies is the code it
// shows. A second Copy writes a command shown nowhere on the page; a third sits in a code view behind its preview, with its code.
const PAGE = `<!doctype html><html><body><div class="viewer">
<nav><button type="button" data-file="0">page.tsx</button><button type="button" data-file="1">nav.tsx</button></nav>
<figure><figcaption><span>page.tsx</span><button type="button" class="copy" aria-label="Copy">c</button></figcaption><div class="code"><pre><code>export default function Page() {}
</code></pre></div></figure>
<button type="button" class="install" aria-label="Copy">npx add viewer</button>
</div><div class="behind" style="display: none"><figure><figcaption><button type="button" class="hidden-copy" aria-label="Copy">c</button></figcaption><pre><code>const hidden = true;</code></pre></figure></div><script>
const files = ['export default function Page() {}\\n', 'export function Nav() {}\\n'];
let active = 0;
for (const b of document.querySelectorAll('[data-file]')) b.addEventListener('click', () => {
	active = Number(b.dataset.file);
	document.querySelector('code').textContent = files[active];
});
document.querySelector('.copy').addEventListener('click', () => navigator.clipboard.writeText(files[active]));
document.querySelector('.install').addEventListener('click', () => navigator.clipboard.writeText('npx shadcn@latest add viewer'));
document.querySelector('.hidden-copy').addEventListener('click', () => navigator.clipboard.writeText('const hidden = true;'));
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser.close();
	server.close();
});

test('a copy control that copied the text of an element it sits by records where that element is shown, one that copied text shown nowhere records none, and one behind a view not shown copies and records where its view shows it', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'reveal-copy-shown-'));
	try {
		const capture = await captureReveals(browser, origin, '/', dir, [VIEWPORTS[0]!], [['button[aria-label="Copy"]', 'copy']], { controls: [], tag: 'listed-v2:' });
		assert.deepEqual(capture.reveals.map((r) => r.added), [
			[{ into: 'clipboard', before: -1, html: 'export default function Page() {}\n', from: { up: 2, tag: 'code', nth: 0 } }],
			[{ into: 'clipboard', before: -1, html: 'npx shadcn@latest add viewer' }],
			[{ into: 'clipboard', before: -1, html: 'const hidden = true;', from: { up: 2, tag: 'code', nth: 0 } }],
		]);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

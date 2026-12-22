// A logo on a blocked host: neither side gets it, so both show the initials and a port that crops the logo passes. With
// --stand-in-pictures both get the same drawn picture, and how each side draws it is compared.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../src/check/browser.ts';
import { runCheck } from '../src/check/run.ts';
import { standInPicture } from '../src/check/stand-in-picture.ts';
import { blocker, picturesOf, type BlockList } from '../src/check/trackers.ts';
import { VIEWPORTS } from '../src/check/types.ts';

let browser: Browser;
const servers: Server[] = [];
const reached: string[] = [];
let elsewhere = '';

async function serve(answer: (path: string) => string): Promise<number> {
	const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(answer(req.url ?? '/')));
	servers.push(server);
	await new Promise<void>((done) => server.listen(0, () => done()));
	return (server.address() as AddressInfo).port;
}
// Initials until the picture has loaded, as an avatar component draws it: blocked, the picture is never in the page.
const page = (fit: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Company</title></head><body><main><h1>Company</h1><div id="logo" style="width: 80px; height: 80px">AC</div>
<script>const img = new Image(); img.alt = 'Acme'; img.style = 'width: 80px; height: 80px; object-fit: ${fit}'; img.onload = () => document.getElementById('logo').replaceChildren(img); img.src = '${elsewhere}/logo.svg';</script></main></body></html>`;

before(async () => {
	browser = await chromium.launch();
	elsewhere = `http://localhost:${await serve((path) => (reached.push(path), ''))}`;
});
after(async () => {
	await browser?.close();
	for (const s of servers) s.close();
});

const failuresOf = async (block: BlockList) => {
	const [old, port] = [await serve(() => page('contain')), await serve(() => page('cover'))];
	const report = await runCheck({ oldOrigin: `http://127.0.0.1:${old}`, newOrigin: `http://127.0.0.1:${port}`, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, block, journeys: { maxJourneys: 5 } });
	// How it is drawn; a busy machine's times are not this test's.
	return report.routes[0]!.failures.filter((f) => !f.accepted && (f.dimension === 'css' || f.dimension === 'visual')).map((f) => `${f.actual}`);
};

test('a cropped logo on a blocked host is seen only with stand-in pictures', async () => {
	assert.deepEqual(await failuresOf({ add: ['localhost'] }), [], 'without them both sides show the initials');
	const found = await failuresOf({ add: ['localhost'], pictures: true });
	assert.ok(found.includes('object-fit: cover'), `the crop is a difference: ${found.join(' | ')}`);
	assert.deepEqual(reached, [], 'the host itself is asked for nothing');
});

test("only pictures, and only on the hosts --block names: a tracker's picture is its beacon", async () => {
	const block: BlockList = { add: ['localhost'], pictures: true };
	const own = `http://127.0.0.1:${await serve(() => '<!doctype html><title>x</title>')}`;
	const { context, page: tab } = await openPage(browser, defaultEnv(own, { block: blocker(block), pictures: picturesOf(block)! }), VIEWPORTS[0]!);
	try {
		await tab.goto(own);
		const asked = await tab.evaluate(async (host) => {
			const picture = (src: string) => new Promise((done) => { const i = new Image(); i.onload = () => done(`${i.naturalWidth}x${i.naturalHeight}`); i.onerror = () => done('none'); i.src = src; });
			return { ours: await picture(`${host}/a.png`), again: await picture(`${host}/a.png?2`), tracker: await picture('https://www.google-analytics.com/collect.gif'), data: await fetch(`${host}/a.json`).then(() => 'answered', () => 'none') };
		}, elsewhere);
		assert.match(String(asked.ours), /^(240x60|60x240|120x120)$/);
		assert.match(String(asked.again), /^(240x60|60x240|120x120)$/);
		assert.equal(asked.tracker, 'none');
		assert.equal(asked.data, 'none');
	} finally {
		await context.close();
	}
	assert.equal(standInPicture('https://a.example/1.png'), standInPicture('https://a.example/1.png'));
	assert.equal(picturesOf({ add: ['a.example'] }), undefined);
});

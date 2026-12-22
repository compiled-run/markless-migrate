import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { installParity } from '../src/check/control-parity-page.ts';

// Rendering again after a press, React rewrites a form's `javascript:` action and its inline scripts' text. The second
// button changes the page for a visitor: a text and a form's real address.
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Rewrites</title></head><body>
<main><form id="f" action="javascript:throw new Error('short')"><button id="quiet" type="button">Quiet</button><span><button id="send" type="button">Send</button></span><p id="note">Before</p></form>
<button id="loud" type="button">Loud</button></main><script id="env">window.ENV = 1</script>
<script>
const f = document.getElementById('f'), env = document.getElementById('env');
document.getElementById('quiet').onclick = () => { f.setAttribute('action', "javascript:throw new Error('a longer message')"); env.textContent = 'window.ENV = 2'; };
document.getElementById('send').onclick = (e) => { const input = document.createElement('input'); input.name = 'intent'; e.currentTarget.before(input); input.remove(); };
document.getElementById('loud').onclick = () => { document.getElementById('note').textContent = 'After'; f.setAttribute('action', '/real'); };
</script></body></html>`;

type Parity = { controls(): { key: string }[]; mark(key: string): boolean; arm(): unknown; read(): { affected: string[] } };


let browser: Browser;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
});

const press = async (name: string) => {
	const tab = await browser.newPage();
	try {
		await tab.setContent(page);
		await tab.evaluate(installParity);
		await tab.evaluate((n) => {
			const parity = (globalThis as unknown as { __markless_migrate_parity__: Parity }).__markless_migrate_parity__;
			parity.mark(parity.controls().find((c) => c.key.includes(n))!.key);
			parity.arm();
		}, name);
		await tab.getByRole('button', { name }).click();
		await tab.waitForTimeout(100);
		return (await tab.evaluate(() => (globalThis as unknown as { __markless_migrate_parity__: Parity }).__markless_migrate_parity__.read())).affected;
	} finally {
		await tab.close();
	}
};

test("a press after which a framework only rewrites its scripts and a form's javascript: action changes nothing", async () => {
	assert.deepEqual(await press('Quiet'), []);
});

test("a stand-in input put into the form and taken out within the press changes nothing", async () => {
	assert.deepEqual(await press('Send'), []);
});

test('a press that changes a text and a form address is still a change', async () => {
	assert.ok((await press('Loud')).length > 0);
});

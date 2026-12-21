// Dumps what a page of an app shows, as indented HTML, for writing the port's markup from the original's:
//   node deploy/atomic-crm/tools/dom.mjs <url> <out.html> [--as admin|member] [--mobile] [--click <text>] [--clicksel <css>] [--fill <css>::<text>]...
// Signs in through /#/login (old) or /login (port) first when --as is given. Outside hosts are blocked.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium, devices } = require('playwright');

const args = process.argv.slice(2);
const [url, out] = args;
const as = args.includes('--as') ? args[args.indexOf('--as') + 1] : undefined;
const mobile = args.includes('--mobile');
const clicks = args.flatMap((a, i) => (a === '--click' ? [{ text: args[i + 1] }] : a === '--clicksel' ? [{ sel: args[i + 1] }] : a === '--fill' ? [{ fill: args[i + 1] }] : []));
const users = { admin: ['janedoe@atomic.dev', 'atomic-crm-demo'], member: ['anibal.corkery37@hotmail.com', 'atomic-crm-demo'] };

const browser = await chromium.launch();
const context = await browser.newContext(mobile ? devices['Pixel 5'] : { viewport: { width: 1280, height: 800 } });
await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
const page = await context.newPage();
const origin = new URL(url).origin;
const hash = new URL(url).hash.startsWith('#/');
if (as) {
	await page.goto(hash ? `${origin}/#/login` : `${origin}/login`);
	await page.getByLabel('Email').fill(users[as][0]);
	await page.getByLabel('Password').fill(users[as][1]);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await page.waitForLoadState('networkidle');
}
await page.goto(url);
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1500);
for (const c of clicks) {
	if (c.fill) {
		const [sel, text] = c.fill.split('::');
		await page.locator(sel).first().click();
		await page.locator(sel).first().fill(text);
	} else await (c.sel ? page.locator(c.sel).first() : page.getByText(c.text, { exact: true }).first()).click();
	await page.waitForTimeout(800);
}
const html = await page.evaluate(() => {
	const lines = [];
	const walk = (node, depth) => {
		const pad = '  '.repeat(depth);
		if (node.nodeType === 3) {
			const t = node.textContent.replace(/\s+/g, ' ');
			if (t.trim()) lines.push(pad + JSON.stringify(t));
			return;
		}
		if (node.nodeType !== 1) return;
		const el = node;
		const tag = el.tagName.toLowerCase();
		if (tag === 'script' || tag === 'style') return;
		const attrs = [...el.attributes].map((a) => (a.value === '' ? a.name : `${a.name}="${a.name !== "class" && a.value.length > 400 ? a.value.slice(0, 400) + '…' : a.value}"`)).join(' ');
		if (tag === 'svg') {
			lines.push(`${pad}<svg ${attrs}>…</svg>`);
			return;
		}
		lines.push(`${pad}<${tag}${attrs ? ' ' + attrs : ''}>`);
		for (const child of el.childNodes) walk(child, depth + 1);
	};
	walk(document.body, 0);
	return lines.join('\n');
});
writeFileSync(out, `<!-- ${page.url()} title=${await page.title()} html.class=${await page.evaluate(() => document.documentElement.className)} -->\n${html}\n`);
console.log(`${page.url()} -> ${out} (${html.length} chars)`);
await browser.close();

// Writes the markup of a region of an original page as .tsrx-ready text, the starting point for writing the port's
// component by hand: the same tags, classes and attributes, lucide icons as <XIcon cls="..."/>, React/Base UI ids and
// handlers dropped, text kept (braces escaped). Signed in as admin.
//   node deploy/atomic-crm/tools/tsrx.mjs <url> <selector> [--mobile] [--click <text>]... [--clicksel <css>]...
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2);
const [url, selector] = args;
const clicks = args.flatMap((a, i) => (a === '--click' ? [{ text: args[i + 1] }] : a === '--clicksel' ? [{ sel: args[i + 1] }] : []));
const browser = await chromium.launch();
const context = await browser.newContext(args.includes('--mobile') ? devices['Pixel 5'] : { viewport: { width: 1280, height: 800 } });
await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
const page = await context.newPage();
const origin = new URL(url).origin;
await page.goto(`${origin}/#/login`);
await page.getByLabel('Email').fill('janedoe@atomic.dev');
await page.getByLabel('Password').fill('atomic-crm-demo');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForURL((u) => !/login/.test(u.href));
await page.goto(url);
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1500);
for (const c of clicks) {
	await (c.sel ? page.locator(c.sel).first() : page.getByText(c.text, { exact: true }).first()).click();
	await page.waitForTimeout(800);
}
const out = await page.locator(selector).first().evaluate((root) => {
	const VOID = new Set(['img', 'input', 'br', 'hr', 'meta', 'link', 'source', 'area', 'col', 'wbr']);
	const pascal = (n) => n.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
	const esc = (t) => t.replace(/[{}]/g, (c) => `{'${c}'}`).replace(/</g, '&lt;');
	const lines = [];
	const walk = (node, depth) => {
		const pad = '\t'.repeat(depth);
		if (node.nodeType === 3) {
			const t = node.textContent;
			if (!t.trim()) {
				if (t.length && node.previousSibling && node.nextSibling) lines.push(`${pad}{' '}`);
				return;
			}
			lines.push(pad + (/^\s|\s$/.test(t) ? `{${JSON.stringify(t)}}` : esc(t)));
			return;
		}
		if (node.nodeType !== 1) return;
		const tag = node.tagName.toLowerCase();
		const cls = node.getAttribute('class') ?? '';
		if (tag === 'svg' && /lucide-/.test(cls)) {
			const names = cls.split(' ').filter((c) => c.startsWith('lucide-'));
			const name = names[names.length - 1].slice(7);
			const rest = cls.split(' ').filter((c) => c !== 'lucide' && !c.startsWith('lucide-')).join(' ');
			lines.push(`${pad}<${pascal(name)}Icon${rest ? ` cls="${rest}"` : ''} />`);
			return;
		}
		const attrs = [...node.attributes]
			.filter((a) => !/^(id|for|aria-labelledby|aria-describedby|aria-controls|data-discover|data-rootownerid)$/.test(a.name) || !/_r_|base-ui|^_/.test(a.value) || a.name === 'data-discover')
			.filter((a) => a.name !== 'data-discover')
			.map((a) => {
				let v = a.value;
				if (a.name === 'href' && v.startsWith('#/')) v = v.slice(1);
				return v === '' ? `${a.name}=""` : `${a.name}=${JSON.stringify(v)}`;
			});
		const open = `${pad}<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}`;
		if (VOID.has(tag)) return void lines.push(`${open} />`);
		const kids = [...node.childNodes];
		if (!kids.length || (tag === 'svg')) return void lines.push(`${open}>${tag === 'svg' ? node.innerHTML : ''}</${tag}>`);
		lines.push(`${open}>`);
		for (const k of kids) walk(k, depth + 1);
		lines.push(`${pad}</${tag}>`);
	};
	walk(root, 0);
	return lines.join('\n');
});
console.log(out);
await browser.close();

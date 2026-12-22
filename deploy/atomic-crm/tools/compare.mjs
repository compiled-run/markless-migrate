// A quick look at both sides, page by page: the accessibility tree, and the place and style of every visible element
// that holds text, a picture or a control. Not the check: it clicks nothing and accepts nothing. It only reads.
//   node deploy/atomic-crm/tools/compare.mjs [--phone] [--member] [--full] [route...]
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const given = args.filter((a) => !a.startsWith('--'));
const ROUTES = has('--phone')
	? ['/', '/contacts', '/contacts/17/show', '/contacts/17/show?tab=tasks', '/contacts/17/show?tab=details', '/contacts/17/notes/373', '/companies/52/show', '/tasks', '/settings', '/changelog', '/deals', '/nowhere']
	: ['/', '/contacts', '/contacts/17/show', '/contacts/17', '/contacts/create', '/companies', '/companies/52/show', '/companies/52', '/companies/create', '/deals', '/deals/1/show', '/deals/1', '/deals/create', '/sales', '/sales/2', '/sales/create', '/settings', '/profile'];
const WHO = has('--member') ? 'anibal.corkery37@hotmail.com' : 'janedoe@atomic.dev';
const SIDES = [['old', 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']];
const browser = await chromium.launch();
const pages = {};
for (const [side, origin] of SIDES) {
	const context = await browser.newContext(has('--phone') ? { viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true, timezoneId: 'UTC' } : { viewport: { width: 1280, height: 800 }, timezoneId: 'UTC' });
	await context.route(/marmelab\.com|gravatar\.com|favicon\.show/, (r) => r.abort());
	const page = await context.newPage();
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill(WHO);
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	pages[side] = page;
}
const read = () => {
	const PROPS = ['color', 'backgroundColor', 'fontSize', 'fontWeight', 'lineHeight', 'padding', 'margin', 'borderColor', 'borderWidth', 'borderRadius', 'display', 'cursor', 'opacity', 'textAlign', 'whiteSpace', 'boxShadow', 'pointerEvents', 'gap'];
	const out = [];
	for (const el of document.querySelectorAll('body *')) {
		if (!el.getClientRects().length || el.closest('svg') !== null && el.tagName !== 'svg') continue;
		const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
		if (!own && !el.matches('svg, img, input, textarea, button, a, hr, [role="separator"], [data-slot="separator"], [data-slot="avatar"], [data-slot="card"], form')) continue;
		const r = el.getBoundingClientRect();
		const s = getComputedStyle(el);
		const name = own || el.getAttribute('aria-label') || el.getAttribute('placeholder') || [...el.classList].find((c) => c.startsWith('lucide-')) || el.dataset.slot || '';
		out.push({ key: `${el.tagName.toLowerCase()} "${name.slice(0, 50).replace(/\s/g, '')}"`, box: [r.x + scrollX, r.y + scrollY, r.width, r.height].map((n) => Math.round(n)), style: Object.fromEntries(PROPS.map((p) => [p, s[p]])) });
	}
	return { out, height: document.documentElement.scrollHeight };
};
const lines = (a, b) => {
	const m = a.length, n = b.length;
	const t = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
	for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
	const pairs = [], gone = [], extra = [];
	let i = 0, j = 0;
	while (i < m && j < n) if (a[i] === b[j]) pairs.push([i++, j++]); else if (t[i + 1][j] >= t[i][j + 1]) gone.push(i++); else extra.push(j++);
	while (i < m) gone.push(i++);
	while (j < n) extra.push(j++);
	return { pairs, gone, extra };
};
const some = (list, n = has('--full') ? 1e9 : 12) => [...list.slice(0, n), ...(list.length > n ? [`… ${list.length - n} more`] : [])];
for (const route of given.length ? given : ROUTES) {
	const got = {};
	for (const [side, origin] of SIDES) {
		const page = pages[side];
		await page.goto(origin + route);
		if (side === 'old') await page.reload();
		await page.waitForLoadState('networkidle');
		await page.waitForTimeout(700);
		got[side] = { ...(await page.evaluate(read)), tree: (await page.locator('body').ariaSnapshot()).split('\n').map((l) => l.replace('/url: "#', '/url: "').replace(/\/url: "(.*)"$/, '/url: $1').replace('/url: #/', '/url: /')) };
	}
	const { old, new: neu } = got;
	const tree = lines(old.tree, neu.tree);
	const el = lines(old.out.map((e) => e.key), neu.out.map((e) => e.key));
	const boxes = [], styles = new Map();
	for (const [i, j] of el.pairs) {
		const a = old.out[i], b = neu.out[j];
		if (a.box.some((v, k) => Math.abs(v - b.box[k]) > 1)) boxes.push(`${a.key}: ${a.box} → ${b.box}`);
		for (const [p, v] of Object.entries(a.style)) if (v !== b.style[p]) { const k = `${p}: ${v} → ${b.style[p]}`; styles.set(k, [...(styles.get(k) ?? []), a.key]); }
	}
	console.log(`\n== ${route}  height ${old.height} → ${neu.height}; ${el.pairs.length} elements paired; tree -${tree.gone.length} +${tree.extra.length}; places ${boxes.length}; styles ${styles.size}`);
	for (const l of some(tree.gone.map((i) => `  tree - ${old.tree[i].trim()}`))) console.log(l);
	for (const l of some(tree.extra.map((j) => `  tree + ${neu.tree[j].trim()}`))) console.log(l);
	for (const l of some(el.gone.map((i) => `  only on the original: ${old.out[i].key} at ${old.out[i].box}`))) console.log(l);
	for (const l of some(el.extra.map((j) => `  only on the port: ${neu.out[j].key} at ${neu.out[j].box}`))) console.log(l);
	for (const l of some(boxes, has('--full') ? 1e9 : 6)) console.log(`  place ${l}`);
	for (const l of some([...styles].map(([k, v]) => `${k}  (${v.length}: ${[...new Set(v)].slice(0, 3).join(', ')})`))) console.log(`  style ${l}`);
}
await browser.close();

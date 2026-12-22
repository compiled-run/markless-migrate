// Presses Export on both sides, in the four lists, plain and filtered, and for ticked contacts, and compares the files.
// It only reads. Use a fresh copy of the seed for the port.  node deploy/atomic-crm/tools/exports.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright');
const browser = await chromium.launch();
const sides = {};
for (const [side, origin] of [['old', 'http://localhost:47350/#'], ['new', 'http://127.0.0.1:47360']]) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, timezoneId: 'UTC' });
	const page = await context.newPage();
	page.setDefaultTimeout(15_000);
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	sides[side] = { page, origin };
}
// The original's own search column (a tsvector) is in its deals and ticked contacts; the port has no such column.
const without = (csv, column) => {
	const rows = [[]];
	let cell = '', quoted = false;
	for (let i = 0; i < csv.length; i++) {
		const c = csv[i];
		if (quoted) {
			if (c !== '"') cell += c;
			else if (csv[i + 1] === '"') cell += csv[i++];
			else quoted = false;
		} else if (c === '"') quoted = true;
		else if (c === ',') rows.at(-1).push(cell), (cell = '');
		else if (c === '\n') rows.at(-1).push(cell), (cell = ''), rows.push([]);
		else cell += c;
	}
	rows.at(-1).push(cell);
	const at = rows[0].indexOf(column);
	return JSON.stringify(at < 0 ? rows : rows.map((row) => row.filter((_, i) => i !== at)));
};
// Rows that tie in the sorted column come in no set order: the column's own sequence and the set of rows must be equal.
const equalButTies = (a, b, sort) => {
	const [x, y] = [a, b].map((text) => JSON.parse(without(text, 'fts')));
	const at = x[0].indexOf(sort);
	const column = (rows) => JSON.stringify(rows.map((row) => row[at]));
	const all = (rows) => JSON.stringify(rows.map((row) => JSON.stringify(row)).sort());
	return at >= 0 && JSON.stringify(x[0]) === JSON.stringify(y[0]) && column(x) === column(y) && all(x) === all(y);
};
const q = (filter, sort, order, perPage) => `?filter=${encodeURIComponent(JSON.stringify(filter))}&order=${order}&page=1&perPage=${perPage}&sort=${sort}`;
const CASES = [
	['/contacts', q({}, 'last_seen', 'DESC', 25)],
	['/contacts', q({ status: 'hot' }, 'first_name', 'ASC', 25)],
	['/contacts', q({}, 'last_seen', 'DESC', 25), 3],
	['/companies', q({}, 'name', 'ASC', 25)],
	['/companies', q({ q: 'an' }, 'name', 'ASC', 25)],
	['/deals', q({}, 'index', 'DESC', 100)],
	['/sales', q({}, 'first_name', 'ASC', 10)],
];
let bad = 0;
for (const [route, search, ticked] of CASES) {
	const files = {};
	for (const [side, { page, origin }] of Object.entries(sides)) {
		await page.goto(origin + route + search);
		await page.reload();
		await page.waitForLoadState('networkidle');
		for (let i = 0; i < (ticked ?? 0); i++) await page.locator('main [role="checkbox"]').nth(i).click();
		const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).last().click()]);
		files[side] = { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') };
	}
	const { old, new: neu } = files;
	const how = old.text === neu.text ? 'identical' : without(old.text, 'fts') === without(neu.text, 'fts') ? 'same but fts' : equalButTies(old.text, neu.text, new URLSearchParams(search).get('sort')) ? 'same but fts and the order of ties' : '';
	const same = old.name === neu.name && how !== '';
	if (!same) bad++;
	console.log(`${same ? how : 'DIFFERENT'}: ${route} ${decodeURIComponent(search).slice(0, 60)}${ticked ? ` ${ticked} ticked` : ''}: ${old.name} ${old.text.length} chars, ${neu.name} ${neu.text.length}`);
	if (!same) {
		const [a, b] = [old.text.split('\n'), neu.text.split('\n')];
		console.log(`  lines ${a.length} and ${b.length}\n  header - ${a[0].slice(0, 400)}\n  header + ${b[0].slice(0, 400)}`);
		const [x, y] = [old.text, neu.text].map((text) => JSON.parse(without(text, 'fts')));
		let shown = 0;
		for (let r = 0; r < Math.max(x.length, y.length); r++)
			for (let c = 0; c < Math.max(x[r]?.length ?? 0, y[r]?.length ?? 0); c++)
				if (x[r]?.[c] !== y[r]?.[c] && shown++ < 8) console.log(`  row ${r} ${x[0][c]} - ${JSON.stringify(x[r]?.[c])} + ${JSON.stringify(y[r]?.[c])}`);
		console.log(`  ${shown} cells differ`);
	}
}
console.log(`${CASES.length - bad} of ${CASES.length} the same`);
await browser.close();
process.exit(bad ? 1 : 0);

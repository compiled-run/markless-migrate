import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { parseModule } from '../src/convert/built-classes.ts';
import { codeClasses } from '../src/convert/class-facts.ts';
import { moduleLoads, opener, pathsOf } from '../src/convert/code-reach.ts';
import { usedStylesheets } from '../src/convert/used-css.ts';

async function app(files: Record<string, string>): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-code-reach-'));
	for (const [file, text] of Object.entries(files)) {
		await mkdir(dirname(join(dir, file)), { recursive: true });
		await writeFile(join(dir, file), text);
	}
	return dir;
}

/** The names a module loads on a page open at `route`. */
async function loaded(dir: string, text: string, route: string): Promise<string[]> {
	const file = join(dir, 'main.ts');
	const opens = opener();
	const { loads } = moduleLoads(parseModule(file, text), file);
	const out: string[] = [];
	for (const load of loads) if (await opens(load, pathsOf([route]))) out.push(load.file.slice(dir.length + 1));
	return out;
}

const TESTS = "export const isPreview = (path: string): boolean => /^\\/preview\\/[^/]+\\/?$/.test(path);\nexport function isDocs(path) { return /^\\/docs/.test(path); }\nexport const isOdd = (path) => window.odd || /^\\/odd/.test(path);\nexport const isSticky = (path) => /^\\/sticky/g.test(path);";

test("an import() behind a test of the page's path loads at the paths that pass, whether the pattern is there, in the module or in another", async () => {
	const dir = await app({ 'tests.ts': TESTS });
	try {
		const text = "import { isPreview, isDocs as docs } from './tests.ts';\nconst isView = (p) => /^\\/view/.test(p);\nif (isPreview(location.pathname)) void import('./preview.ts').then((m) => m.start());\nif (docs(location.pathname) && window.wide) import('./docs.ts');\nif (isView(location.pathname)) import('./view.ts'); else import('./other.ts');\nif (/^\\/create$/.test(location.pathname)) import('./create.ts');";
		assert.deepEqual(await loaded(dir, text, '/preview/card'), ['tests.ts', 'preview.ts', 'other.ts']);
		assert.deepEqual(await loaded(dir, text, '/docs/button?x=1'), ['tests.ts', 'docs.ts', 'other.ts']);
		assert.deepEqual(await loaded(dir, text, '/view/a'), ['tests.ts', 'view.ts', 'other.ts']);
		assert.deepEqual(await loaded(dir, text, '/create/'), ['tests.ts', 'other.ts', 'create.ts'], 'a page is open with the slash at the end or without');
		assert.deepEqual(await loaded(dir, text, '/'), ['tests.ts', 'other.ts']);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a test that cannot be read from the syntax tree lets its import() load on every page', async () => {
	const dir = await app({ 'tests.ts': TESTS });
	try {
		const at = (condition: string, before = "import { isPreview, isOdd, isSticky } from './tests.ts';") => loaded(dir, `${before}\nif (${condition}) import('./x.ts');`, '/');
		assert.ok(!(await at('isPreview(location.pathname)')).includes('x.ts'), 'the readable one');
		for (const condition of ['isOdd(location.pathname)', 'isSticky(location.pathname)', '!isPreview(location.pathname)', 'isPreview(location.pathname) || open', 'isPreview(path)', 'isPreview(location.hash)', 'unknown(location.pathname)']) assert.ok((await at(condition)).includes('x.ts'), condition);
		assert.ok((await at('isPreview(location.pathname)', "import { isPreview } from './tests.ts';\nconst location = { pathname: '/preview/a' };")).includes('x.ts'), 'a location of the module\'s own');
		assert.ok((await at('isPreview(location.pathname)', "import { isPreview } from './tests.ts';\nfunction f(isPreview) {}")).includes('x.ts'), 'a name declared twice');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('an import of types alone loads nothing', () => {
	const { loads } = moduleLoads(parseModule('/a.ts', "import type { A } from './t.ts';\nexport type { B } from './u.ts';\nimport { type C, d } from './v.ts';\nexport * from './w.ts';"), '/a.ts');
	assert.deepEqual(loads.map((l) => l.file), ['/v.ts', '/w.ts']);
});

test("each page keeps the rules of the lib/ code it can load at its own paths; a lib/ file no page imports counts for every page", async () => {
	const dir = await app({
		'document.tsui': "import { start } from './lib/start.ts';\n<body class=\"doc\"></body>",
		'lib/start.ts': "import { isPreview } from './paths.ts';\nexport const start = () => { if (isPreview(location.pathname)) void import('./preview.ts'); };",
		'lib/paths.ts': 'export const isPreview = (path: string): boolean => /^\\/preview\\/[^/]+$/.test(path);',
		'lib/preview.ts': 'document.body.classList.add(`style-${location.hash}`, "framed");',
		'lib/chart.ts': 'document.body.classList.add("chart");',
		'lib/icons/a.svg': '<svg class="icon"></svg>',
		'pages/index.tsui': '<div class="home"></div>',
		'pages/404.tsui': '<div class="gone"></div>',
		'pages/preview/card.tsui': '<div class="card"></div>',
		'pages/charts.tsui': "import '../lib/chart.ts';\n<div class=\"charts\"></div>",
		'public/site.css': '.doc{a:1}.home{a:2}.style-mira{a:3}.framed{a:4}.chart{a:5}.icon{a:6}.card{a:7}.charts{a:8}.gone{a:9}',
	});
	try {
		const head = [{ tag: 'link', attrs: { rel: 'stylesheet', href: '/site.css' } as Record<string, string> }];
		const pages: Record<string, string> = { '/': 'pages/index.tsui', '/preview/card': 'pages/preview/card.tsui', '/charts': 'pages/charts.tsui', '/not-found': 'pages/404.tsui' };
		const out = await usedStylesheets(dir, new Map(Object.entries(pages).map(([route, page]) => [route, { page, head, texts: [] }])));
		const cut = (route: string) => readFile(join(dir, 'public', out.heads.get(route)![0]!.attrs.href!), 'utf8');
		assert.equal(await cut('/'), '.doc{a:1}.home{a:2}.icon{a:6}');
		assert.equal(await cut('/preview/card'), '.doc{a:1}.style-mira{a:3}.framed{a:4}.icon{a:6}.card{a:7}');
		assert.equal(await cut('/charts'), '.doc{a:1}.chart{a:5}.icon{a:6}.charts{a:8}');
		assert.equal(await cut('/not-found'), '.doc{a:1}.style-mira{a:3}.framed{a:4}.icon{a:6}.gone{a:9}', 'the not-found page shows at any path');
		assert.deepEqual(out.everywhere, [join(dir, 'lib/icons/a.svg')]);
		// The cascade check asks the same question, and must hear the same answer.
		const code = codeClasses(dir, out.everywhere);
		assert.equal((await code(['pages/index.tsui', 'document.tsui'], ['/'])).floating.has('style-mira'), false);
		assert.equal((await code(['pages/preview/card.tsui', 'document.tsui'], ['/preview/card'])).floating.has('style-mira'), true);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

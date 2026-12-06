import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { partsManifest } from '../src/convert/parts-manifest.ts';

const dirs: string[] = [];
after(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

async function app(files: Record<string, string>): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'parts-manifest-'));
	dirs.push(dir);
	for (const [file, text] of Object.entries(files)) {
		await mkdir(dirname(join(dir, file)), { recursive: true });
		await writeFile(join(dir, file), text);
	}
	return dir;
}

// A shared region as convert writes it: one root, the page's path a key into a table of the values pages differ in.
const tabs = `import { state } from '@markless/core';
const VALUES = {"/a":{"v0":"radix-_R_1_-content","v1":"radix-_R_1_-content","v2":"Install"},"/b":{"v0":"radix-_R_9_-content","v1":"radix-_R_9_-content","v2":"Install"},"/c":{"v0":"radix-_R_2_-content","v1":"radix-_R_2_-content","v2":"Setup"}};

export default function Tabs({ path }: { readonly path: string }) @{
	const values = VALUES[path] ?? {};
	let tab = state("pnpm");
	<div class="tabs"><button aria-controls={values["v0"]}>pnpm</button><div id={values["v1"]}>{values["v2"]}</div></div>
}
`;
const copy = `export default function Copy({ path }: { readonly path: string }) @{
	void path;
	<button class="copy">Copy</button>
}
`;
const page = (path: string, extra = '') => `import type { PageProps } from '@markless/router';
import Tabs from '../components/tabs.tsrx';
import Copy from '../components/copy.tsrx';
const PAGE_SHOWN = true;
import { state } from '@markless/core';

export default function Page(_props: PageProps) @{
	const path = "${path}";
	let open = state(false);
	<>@if (PAGE_SHOWN) { <main><h1>{"Title"}</h1>${extra}<section><Tabs path={path} /><p>text</p><Copy path={path} /></section></main> }@if (PAGE_SHOWN) { <><template data-x="1"></template></> }</>
}
`;

test('each page’s instances: the component, where its root sits from the page’s first node, and the input it renders from', async () => {
	const dir = await app({ 'components/tabs.tsrx': tabs, 'components/copy.tsrx': copy, 'pages/a.tsrx': page('/a'), 'pages/b.tsrx': page('/b'), 'pages/c.tsrx': page('/c') });
	const { pages } = await partsManifest(dir);
	const a = pages['pages/a.tsrx']!;
	assert.deepEqual(
		a.map((i) => [i.component, i.path, i.tag]),
		[
			['components/tabs.tsrx', [0, 1, 0], 'div'],
			['components/copy.tsrx', [0, 1, 2], 'button'],
		],
	);
	assert.equal(a[1]!.input, pages['pages/c.tsrx']![1]!.input, 'a component that never reads its path takes no input from it');
	assert.equal(a[0]!.input, pages['pages/b.tsrx']![0]!.input, 'the ids a page derives count by how they point at each other');
	assert.notEqual(a[0]!.input, pages['pages/c.tsrx']![0]!.input, 'a value its markup shows that differs is another input');
});

test('an instance after an element the source does not place, or inside an @if on state, is left out', async () => {
	const dir = await app({
		'components/tabs.tsrx': tabs,
		'components/copy.tsrx': copy,
		'pages/a.tsrx': page('/a', '@if (open) { <aside>menu</aside> }'),
		'pages/b.tsrx': page('/b', '{open ? <aside /> : null}'),
	});
	const { pages } = await partsManifest(dir);
	assert.equal(pages['pages/a.tsrx'], undefined);
	assert.equal(pages['pages/b.tsrx'], undefined);
});

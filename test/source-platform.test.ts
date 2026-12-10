// Which routes' code reads the visitor's platform: a site whose HTML entry imports a module that imports a workspace package
// reading navigator.platform, beside a third-party package that reads it too (not followed), and a route whose graph reads none.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { platformGraph } from '../src/source/platform.ts';

let root: string;
let site: string;
const write = async (file: string, text: string) => {
	await mkdir(join(file, '..'), { recursive: true });
	await writeFile(file, text);
};

before(async () => {
	// The real path: the temporary folder can sit behind a link (/var on macOS), and the walk reports files where they are.
	root = await realpath(await mkdtemp(join(tmpdir(), 'source-platform-')));
	site = join(root, 'app');
	await write(join(site, 'index.html'), '<!doctype html><html><head><script type="module" src="/main.tsx"></script></head><body><div id="root"></div></body></html>');
	await write(join(site, 'main.tsx'), "import './styles.scss';\nimport { label } from './labels';\nimport { draw } from 'vendor-draw';\ndocument.getElementById('root')!.textContent = label('Open') + draw();\n");
	await write(join(site, 'labels.ts'), "import { isMac } from '@site/common';\nexport const label = (name: string) => `${name} ${isMac ? 'Cmd' : 'Ctrl'}+O`;\n");
	await write(join(site, 'plain.html'), '<!doctype html><html><head><script type="module" src="./plain.ts"></script></head><body></body></html>');
	await write(join(site, 'plain.ts'), "import { draw } from 'vendor-draw';\nexport const x = draw();\n");
	// The workspace package: linked from the site's node_modules to a folder outside any node_modules, its source named by a condition.
	await write(join(root, 'packages', 'common', 'package.json'), JSON.stringify({ name: '@site/common', exports: { '.': { source: './src/index.ts', default: './dist/index.js' } } }));
	await write(join(root, 'packages', 'common', 'src', 'index.ts'), "export const isMac = /Mac/.test(window.navigator.platform);\n");
	await mkdir(join(site, 'node_modules', '@site'), { recursive: true });
	await symlink(join(root, 'packages', 'common'), join(site, 'node_modules', '@site', 'common'));
	// A third-party package: its code is not the site's, and is not followed.
	await write(join(site, 'node_modules', 'vendor-draw', 'package.json'), JSON.stringify({ name: 'vendor-draw', main: './index.js' }));
	await write(join(site, 'node_modules', 'vendor-draw', 'index.js'), 'export const draw = () => navigator.userAgent;\n');
});

after(() => rm(root, { recursive: true, force: true }));

test("a route reads the visitor's platform when its module graph does, through the site's workspace packages", async () => {
	const g = await platformGraph(site, join(site, 'index.html'));
	assert.deepEqual(g.reads.map((r) => [r.what, r.file.slice(root.length), r.line]), [['navigator.platform', '/packages/common/src/index.ts', 1]]);
	assert.deepEqual(g.unresolved, [], 'the stylesheet import holds no code and is not left unresolved');
	assert.equal(g.modules, 4, 'index.html, main.tsx, labels.ts and the package source');
});

test("a route whose graph reads none reads none, though a third-party package it imports does", async () => {
	const g = await platformGraph(site, join(site, 'plain.html'));
	assert.deepEqual(g.reads, []);
	assert.deepEqual(g.unresolved, []);
});

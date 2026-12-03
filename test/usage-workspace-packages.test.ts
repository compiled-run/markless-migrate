import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { attr, body, find, parseDocument } from '../src/convert/dom.ts';
import { bindParts, useResolver } from '../src/convert/parts.ts';
import { usageResolver } from '../src/convert/usage.ts';
import type { LibrariesFile } from '../src/library/types.ts';
import { scanUsage, writeUsage } from '../src/usage/index.ts';

// The app imports its editor from a sibling workspace package; only that package imports Radix.
async function monorepo(): Promise<{ root: string; app: string; libraries: LibrariesFile }> {
	const root = await mkdtemp(join(tmpdir(), 'mm-workspace-'));
	const app = join(root, 'app');
	const ui = join(root, 'packages', 'ui');
	await mkdir(join(app, 'node_modules', '@acme'), { recursive: true });
	await mkdir(ui, { recursive: true });
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'app', dependencies: { '@acme/ui': 'workspace:*' } }));
	await writeFile(join(app, 'App.tsx'), 'import { Editor } from "@acme/ui";\nexport default function App() {\n\treturn <Editor />;\n}\n');
	await writeFile(join(ui, 'package.json'), JSON.stringify({ name: '@acme/ui', main: 'index.tsx', dependencies: { 'radix-ui': '1.4.3' } }));
	await writeFile(join(ui, 'index.tsx'), 'export { Editor } from "./menu";\n');
	await writeFile(join(ui, 'menu.tsx'), 'import { DropdownMenu } from "radix-ui";\nexport function Editor() {\n\treturn <DropdownMenu.Root><DropdownMenu.Trigger className="menu-trigger">Menu</DropdownMenu.Trigger><DropdownMenu.Content /></DropdownMenu.Root>;\n}\n');
	await symlink(ui, join(app, 'node_modules', '@acme', 'ui'), 'dir');
	const libraries = { libraries: [{ name: '@acme/ui', class: 'parity', exports: [{ name: 'Editor', kind: 'component', imports: [], sites: [{ file: 'App.tsx', line: 3, kind: 'element', routes: ['/'] }], props: {}, options: {}, reads: [], members: {} }] }] } as unknown as LibrariesFile;
	return { root, app, libraries };
}

const trigger = () => find(body(parseDocument('<body><button type="button" id="radix-:r1:" aria-haspopup="menu" aria-expanded="false" data-state="closed" class="menu-trigger">Menu</button></body>')), (e) => attr(e, 'aria-haspopup') === 'menu')!;

test('a library a workspace package of the app imports is used on the routes that render that package, and binds its part', async () => {
	const { root, app, libraries } = await monorepo();
	try {
		const usage = await scanUsage({ routes: [], source: app, libraries });
		const menu = usage.behaviours.find((b) => b.library === 'radix-ui' && b.feature === 'DropdownMenu.Trigger');
		assert.ok(menu, 'the package\'s Radix trigger is a behaviour of the app');
		assert.ok(menu.sites.some((s) => 'file' in s && s.file === '../packages/ui/menu.tsx'), 'named from the app\'s source folder');
		assert.deepEqual(menu.routes, ['/'], 'on the route that renders the package');
		const dir = join(root, 'state');
		await writeUsage(usage, dir);
		useResolver(await usageResolver(join(dir, 'usage.json'), app));
		const uses = new Set<string>();
		assert.deepEqual(bindParts(trigger(), uses)?.extra, ['data-mm-part="dropdown-menu-trigger"']);
		assert.deepEqual([...uses], ['radix/dropdown-menu']);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test('without the workspace package read, a trigger with no data-slot is bound to nothing', async () => {
	const { root, app, libraries } = await monorepo();
	try {
		const usage = await scanUsage({ routes: [], source: join(root, 'elsewhere'), libraries });
		assert.equal(usage.behaviours.some((b) => b.library === 'radix-ui'), false);
		const dir = join(root, 'state');
		await writeUsage(usage, dir);
		useResolver(await usageResolver(join(dir, 'usage.json'), app));
		const uses = new Set<string>();
		assert.equal(bindParts(trigger(), uses), undefined);
		assert.equal(uses.size, 0);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test('a workspace package the library catalog knows is that library, and its own imports are not the app\'s', async () => {
	const { root, app } = await monorepo();
	try {
		const cmdk = join(root, 'packages', 'cmdk');
		await mkdir(cmdk, { recursive: true });
		await writeFile(join(cmdk, 'package.json'), JSON.stringify({ name: 'cmdk', main: 'index.tsx' }));
		await writeFile(join(cmdk, 'index.tsx'), 'import { Dialog } from "radix-ui";\nexport function Command() {\n\treturn <Dialog.Trigger>Open</Dialog.Trigger>;\n}\n');
		await symlink(cmdk, join(app, 'node_modules', 'cmdk'), 'dir');
		const libraries = { libraries: [{ name: 'cmdk', class: 'parity', exports: [{ name: 'Command', kind: 'component', imports: [], sites: [{ file: 'App.tsx', line: 3, kind: 'element', routes: ['/'] }], props: {}, options: {}, reads: [], members: {} }] }] } as unknown as LibrariesFile;
		const usage = await scanUsage({ routes: [], source: app, libraries });
		assert.equal(usage.behaviours.some((b) => b.library === 'radix-ui'), false);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

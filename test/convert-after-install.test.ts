// What convert writes does not depend on whether the app's packages are installed yet. The pipeline converts before it
// installs the converted app's dependencies, and `dev` and a local convert may too, so a decision convert made from the
// installed Markless would be lost or changed on those ports. Here one old site is converted twice: into an app with nothing
// installed, which is then installed, and into the same app with its packages installed before convert. The two apps must be
// the same file for file, and the installed router must take the prefetch setting from the first as it would from the second.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { convert, type ConvertReport } from '../src/convert/index.ts';
import { PREFETCH_MODULE } from '../src/convert/prefetch-config.ts';

// Three pages linking each other; the old site fetches a link's page as the pointer goes over it.
const page = (title: string) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><main><h1>${title}</h1>
<nav><a href="/">Home</a> <a href="/about">About</a> <a href="/docs">Docs</a></nav></main><script>
for (const a of document.querySelectorAll('a')) a.addEventListener('pointerenter', () => fetch(a.getAttribute('href')), { once: true });
</script></body></html>`;
const PAGES: Record<string, string> = { '/': page('Home'), '/about': page('About'), '/docs': page('Docs') };

/** The packages an install puts in the app: the Markless the convert writes for, with the router's prefetch lists. */
async function install(app: string): Promise<void> {
	const router = join(app, 'node_modules', '@markless', 'router');
	const core = join(app, 'node_modules', '@markless', 'core');
	await mkdir(router, { recursive: true });
	await mkdir(core, { recursive: true });
	await writeFile(join(router, 'package.json'), JSON.stringify({ name: '@markless/router', version: '0.16.0', type: 'module', exports: { './vite': './vite.js' } }));
	await writeFile(join(router, 'vite.js'), "export const router = (options = {}) => ({ name: 'router', options });\nexport const PREFETCH_TRIGGERS = ['intent', 'viewport', 'idle'];\nexport const PREFETCH_NETWORKS = ['none', 'fast', 'all'];\n");
	await writeFile(join(core, 'package.json'), JSON.stringify({ name: '@markless/core', version: '0.16.0', type: 'module' }));
}

let server: Server;
let source: string;
const apps: string[] = [];
let uninstalled: { app: string; report: ConvertReport };
let installed: { app: string; report: ConvertReport };

async function converted(origin: string, installFirst: boolean): Promise<{ app: string; report: ConvertReport }> {
	const app = await mkdtemp(join(tmpdir(), installFirst ? 'after-install-present-' : 'after-install-absent-'));
	apps.push(app);
	await mkdir(join(app, '.migrate'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: Object.keys(PAGES).map((route) => ({ route, status: 200 })) }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'after-install', private: true, type: 'module', dependencies: { '@markless/core': '^0.16.0', '@markless/router': '^0.16.0' } }));
	if (installFirst) await install(app);
	const report = await convert({ old: origin, app, source, only: Object.keys(PAGES) });
	return { app, report };
}

/** Every file of the app convert wrote, by path from the app: its packages and its own state folder aside. */
async function files(app: string): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	for (const entry of await readdir(app, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const path = relative(app, join(entry.parentPath, entry.name));
		const top = path.split('/')[0];
		if (top === 'node_modules' || top === '.migrate') continue;
		out.set(path, await readFile(join(app, path), 'utf8'));
	}
	return out;
}

before(async () => {
	server = createServer((req, res) => {
		const html = PAGES[new URL(req.url ?? '/', 'http://x').pathname];
		res.writeHead(html ? 200 : 404, { 'content-type': 'text/html' }).end(html ?? '<!doctype html><title>Not found</title><main><h1>Not found</h1></main>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	source = await mkdtemp(join(tmpdir(), 'after-install-source-'));
	await writeFile(join(source, 'package.json'), JSON.stringify({ name: 'old', private: true, dependencies: {} }));
	[uninstalled, installed] = await Promise.all([converted(origin, false), converted(origin, true)]);
	await install(uninstalled.app);
});

after(async () => {
	server.close();
	for (const dir of [source, ...apps]) await rm(dir, { recursive: true, force: true });
});

test('an app converted before its packages are installed is, once installed, the app converted with them installed', async () => {
	const [before, after] = [await files(uninstalled.app), await files(installed.app)];
	assert.ok(before.has('vite.config.ts'), [...before.keys()].join('\n'));
	assert.deepEqual([...before.keys()].sort(), [...after.keys()].sort());
	for (const [path, text] of before) assert.equal(text, after.get(path), `${path} differs`);
	assert.deepEqual(uninstalled.report.prefetch?.setting, installed.report.prefetch?.setting);
	assert.equal(uninstalled.report.prefetch?.applied, true, uninstalled.report.prefetch?.notApplied);
});

test("the installed router takes the prefetch setting convert decided, read when vite.config.ts loads", async () => {
	const setting = uninstalled.report.prefetch!.setting;
	assert.ok((await readFile(join(uninstalled.app, 'vite.config.ts'), 'utf8')).includes(`routerPrefetch(${JSON.stringify(setting)}, routerModule)`));
	const { routerPrefetch } = (await import(pathToFileURL(join(uninstalled.app, PREFETCH_MODULE)).href)) as typeof import('../src/convert/prefetch-options.ts');
	const routerModule = (await import(pathToFileURL(createRequire(join(uninstalled.app, 'package.json')).resolve('@markless/router/vite')).href)) as object;
	assert.deepEqual(routerPrefetch(setting, routerModule), { prefetch: { ...setting } });
});

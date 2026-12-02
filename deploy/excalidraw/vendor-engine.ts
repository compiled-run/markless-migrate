// Copies Excalidraw's React-free engine (element model, Scene, renderer, app state) from the pinned commit into the port, unmodified.
// The file list is the module graph esbuild resolves from ENTRIES with the upstream app's own `excalidraw-source` condition.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';

const COMMIT = '30a4c631a5e4ffc1c1f9dab6a54b6dca495bc676';
const upstream = join(process.env.MM_UPSTREAMS ?? join(import.meta.dirname, '../../../mm-upstreams'), 'excalidraw');
const app = join(import.meta.dirname, '../../examples/excalidraw-markless');
const out = join(app, 'vendor/excalidraw');
// What the port's engine module (lib/site/excalidraw-engine.ts) imports; everything else is reached from these.
const ENTRIES = ['packages/element/src/index.ts', 'packages/excalidraw/appState.ts', 'packages/excalidraw/renderer/staticScene.ts', 'packages/excalidraw/scene/Renderer.ts'];
const FRAMEWORKS = ['react', 'react-dom', 'jotai', 'jotai-scope'];

const git = (...args: string[]) => execFileSync('git', ['-C', upstream, ...args], { maxBuffer: 1 << 28 });
const head = git('rev-parse', 'HEAD').toString().trim();
if (head !== COMMIT) throw new Error(`${upstream} is at ${head}, not ${COMMIT}`);

const esbuild = createRequire(join(upstream, 'package.json'))('esbuild') as { build: (options: object) => Promise<{ metafile: { inputs: Record<string, unknown> } }> };
const built = await esbuild.build({
	absWorkingDir: upstream,
	entryPoints: ENTRIES,
	bundle: true,
	write: false,
	outdir: 'out',
	format: 'esm',
	splitting: true,
	platform: 'browser',
	conditions: ['excalidraw-source'],
	metafile: true,
	logLevel: 'error',
});
const inputs = Object.keys(built.metafile.inputs);
const packageOf = (path: string) => {
	const rest = path.split('node_modules/').pop()!.split('/');
	return rest[0]!.startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]!;
};
const thirdParty = new Set(inputs.filter((p) => p.includes('node_modules/')).map(packageOf));
const files = inputs.filter((p) => !p.includes('node_modules/')).sort();
const framework = [...thirdParty].filter((p) => FRAMEWORKS.includes(p));
if (framework.length || files.some((f) => f.endsWith('.tsx'))) throw new Error(`the engine reaches a framework: ${[...framework, ...files.filter((f) => f.endsWith('.tsx'))].join(', ')}`);

await rm(out, { recursive: true, force: true });
for (const file of files) {
	await mkdir(dirname(join(out, file)), { recursive: true });
	await writeFile(join(out, file), git('show', `${COMMIT}:${file}`));
}
await writeFile(join(out, 'LICENSE'), git('show', `${COMMIT}:LICENSE`));

// Each workspace package the files import by name gets a manifest naming its sources, as the upstream `excalidraw-source` condition does.
const manifest = async (dir: string) => JSON.parse(await readFile(join(upstream, dir, 'package.json'), 'utf8')) as { name: string; exports?: Record<string, Record<string, string> | string>; dependencies?: Record<string, string> };
const workspaces = [...new Set(files.map((f) => f.split('/').slice(0, 2).join('/')))].filter((dir) => dir !== 'packages/excalidraw');
const versions: Record<string, string> = {};
for (const dir of [...workspaces, 'packages/excalidraw']) for (const [name, version] of Object.entries((await manifest(dir)).dependencies ?? {})) if (thirdParty.has(name)) versions[name] = version;
const links: Record<string, string> = {};
for (const dir of workspaces) {
	const { name, exports = {} } = await manifest(dir);
	const own = Object.fromEntries(Object.entries(exports).flatMap(([key, value]) => {
		const source = typeof value === 'string' ? undefined : value['excalidraw-source'];
		return source ? [[key, source.replace(/\.js$/, '.ts')]] : [];
	}));
	await writeFile(join(out, dir, 'package.json'), `${JSON.stringify({ name, private: true, type: 'module', exports: own }, null, '\t')}\n`);
	links[name] = `file:${relative(app, join(out, dir))}`;
}

const pkg = JSON.parse(await readFile(join(app, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
pkg.dependencies = { ...pkg.dependencies, ...links, ...versions };
await writeFile(join(app, 'package.json'), `${JSON.stringify(pkg, null, '\t')}\n`);
await writeFile(join(out, 'SOURCE.json'), `${JSON.stringify({ repository: 'https://github.com/excalidraw/excalidraw', commit: COMMIT, licence: 'MIT', entries: ENTRIES, packages: { ...links, ...versions }, files }, null, '\t')}\n`);
console.log(`copied ${files.length} files of ${COMMIT.slice(0, 8)} into ${relative(process.cwd(), out)}; packages: ${Object.keys({ ...links, ...versions }).join(', ')}`);

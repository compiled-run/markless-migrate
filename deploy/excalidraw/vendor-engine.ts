// Copies Excalidraw's React-free engine (element model, Scene, renderers, app state, eraser) from the pinned commit into the port, unmodified.
// The file list is the module graph esbuild resolves from ENTRIES with the upstream app's own `excalidraw-source` condition;
// the SHIMS modules, the only places that graph meets React or jotai, are replaced by the port's React-free stand-ins.
// The actions it takes are those whose files hold no JSX (their icons, drawn only by React menus, are a stand-in's) and the colour targets the property actions resolve.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { webOnly } from './web-only.ts';

const COMMIT = '30a4c631a5e4ffc1c1f9dab6a54b6dca495bc676';
const upstream = join(process.env.MM_UPSTREAMS ?? join(import.meta.dirname, '../../../mm-upstreams'), 'excalidraw');
const app = join(import.meta.dirname, '../../examples/excalidraw-markless');
const out = join(app, 'vendor/excalidraw');
// What the port's engine module (lib/site/excalidraw-engine.ts) imports; everything else is reached from these. The two excalidraw-app files are the app's storage keys and tab versions.
const ENTRIES = [
	'packages/element/src/index.ts',
	'packages/excalidraw/appState.ts',
	'packages/excalidraw/renderer/staticScene.ts',
	'packages/excalidraw/renderer/interactiveScene.ts',
	'packages/excalidraw/renderer/renderNewElementScene.ts',
	'packages/excalidraw/scene/Renderer.ts',
	'packages/excalidraw/eraser/index.ts',
	'packages/excalidraw/fonts/Excalifont/index.ts',
	'packages/history/src/index.ts',
	'packages/excalidraw/data/restore.ts',
	'packages/excalidraw/viewport.ts',
	'packages/excalidraw/components/App.viewport.ts',
	'packages/excalidraw/components/App.wheel.ts',
	'packages/excalidraw/components/App.arrowText.ts',
	'packages/excalidraw/components/App.wrap.ts',
	'packages/excalidraw/components/App.flowchart.ts',
	'packages/excalidraw/lasso/index.ts',
	'packages/excalidraw/drawShapeTrail.ts',
	'packages/excalidraw/data/index.ts',
	'packages/excalidraw/data/json.ts',
	'packages/excalidraw/data/filesystem.ts',
	'packages/excalidraw/shortcut.ts',
	'excalidraw-app/app_constants.ts',
	'excalidraw-app/data/tabSync.ts',
	'packages/excalidraw/actions/actionToggleGridMode.tsx',
	'packages/excalidraw/actions/actionToggleObjectsSnapMode.tsx',
	'packages/excalidraw/actions/actionToggleArrowBinding.tsx',
	'packages/excalidraw/actions/actionToggleMidpointSnapping.tsx',
	'packages/excalidraw/actions/actionToggleShowHints.tsx',
	'packages/excalidraw/actions/colorTargets.ts',
	'packages/excalidraw/components/App.selection.ts',
	'packages/excalidraw/actions/shortcuts.ts',
	'packages/excalidraw/components/AppStateObserver.ts',
	'packages/excalidraw/components/Minimap/minimap-controller.chunk.ts',
	'packages/excalidraw/components/Minimap/minimap-shared.chunk.ts',
	'packages/excalidraw/components/Minimap/minimap-worker.chunk.ts',
	'packages/excalidraw/components/ColorPicker/colorPickerUtils.ts',
	'packages/excalidraw/fonts/Fonts.ts',
	'packages/excalidraw/components/App.fonts.ts',
	'packages/excalidraw/actions/actionToggleZenMode.tsx',
	'packages/excalidraw/actions/actionToggleViewMode.tsx',
	'packages/excalidraw/actions/actionToggleStats.tsx',
	'packages/excalidraw/actions/actionFlip.ts',
	'packages/excalidraw/actions/actionSelectAll.ts',
	'packages/excalidraw/actions/actionStyles.ts',
	'packages/excalidraw/actions/actionElementLock.ts',
	'packages/excalidraw/actions/actionTextAutoResize.ts',
	'packages/excalidraw/actions/actionToggleWrap.ts',
	'packages/excalidraw/actions/actionBoundText.tsx',
	'packages/excalidraw/actions/actionFrame.ts',
	'packages/excalidraw/deburr.ts',
];
// Upstream module -> its stand-in under the port's vendor-shims/ (same exports, no React or jotai).
const SHIMS: Readonly<Record<string, string>> = {
	'packages/excalidraw/reactUtils.ts': 'reactUtils.ts',
	'packages/excalidraw/editor-jotai.ts': 'editor-jotai.ts',
	'packages/excalidraw/components/icons.tsx': 'icons.ts',
};
const FRAMEWORKS = ['react', 'react-dom', 'jotai', 'jotai-scope'];

// Upstream file -> the transform applied to it as it is copied (recorded in SOURCE.json).
const TRANSFORMS: Readonly<Record<string, { readonly description: string; readonly apply: (source: string, file: string) => string }>> = {
	'packages/excalidraw/subset/woff2/woff2-bindings.ts': { description: 'web-only build: each `if (ENVIRONMENT_IS_NODE)` statement replaced by its else branch (syntax tree)', apply: webOnly },
};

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
	loader: { '.woff2': 'file' },
	// JSX anywhere in the graph imports react/jsx-runtime, which the framework check below then reports.
	jsx: 'automatic',
	plugins: [
		{
			name: 'shims',
			setup(build: { onLoad: (options: { filter: RegExp }, load: (args: { path: string }) => Promise<{ contents: string; loader: string; resolveDir: string } | undefined>) => void }) {
				build.onLoad({ filter: /\.tsx?$/ }, async ({ path }) => {
					const shim = SHIMS[relative(upstream, path)];
					return shim ? { contents: await readFile(join(app, 'vendor-shims', shim), 'utf8'), loader: 'ts', resolveDir: dirname(path) } : undefined;
				});
			},
		},
	],
});
const inputs = Object.keys(built.metafile.inputs);
const packageOf = (path: string) => {
	const rest = path.split('node_modules/').pop()!.split('/');
	return rest[0]!.startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]!;
};
const thirdParty = new Set(inputs.filter((p) => p.includes('node_modules/')).map(packageOf));
const files = inputs.filter((p) => !p.includes('node_modules/')).sort();
const framework = [...thirdParty].filter((p) => FRAMEWORKS.includes(p));
// A .tsx file is taken only as an entry (an action whose file holds no JSX) or replaced by its stand-in.
const components = files.filter((f) => f.endsWith('.tsx') && !ENTRIES.includes(f) && !SHIMS[f]);
if (framework.length || components.length) throw new Error(`the engine reaches a framework: ${[...framework, ...components].join(', ')}`);

await rm(out, { recursive: true, force: true });
const untransformed = Object.keys(TRANSFORMS).filter((file) => !files.includes(file));
if (untransformed.length) throw new Error(`the engine no longer reaches ${untransformed.join(', ')}; its transform has nothing to apply to`);
for (const file of files) {
	await mkdir(dirname(join(out, file)), { recursive: true });
	const transform = TRANSFORMS[file];
	await writeFile(join(out, file), SHIMS[file] ? await readFile(join(app, 'vendor-shims', SHIMS[file])) : transform ? transform.apply(git('show', `${COMMIT}:${file}`).toString(), file) : git('show', `${COMMIT}:${file}`));
}
await writeFile(join(out, 'LICENSE'), git('show', `${COMMIT}:LICENSE`));

// Each workspace package the files import by name gets a manifest naming its sources, as the upstream `excalidraw-source` condition does.
const manifest = async (dir: string) => JSON.parse(await readFile(join(upstream, dir, 'package.json'), 'utf8')) as { name: string; exports?: Record<string, Record<string, string> | string>; dependencies?: Record<string, string> };
const workspaces = [...new Set(files.map((f) => f.split('/').slice(0, 2).join('/')))].filter((dir) => dir.startsWith('packages/') && dir !== 'packages/excalidraw');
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
await writeFile(join(out, 'SOURCE.json'), `${JSON.stringify({ repository: 'https://github.com/excalidraw/excalidraw', commit: COMMIT, licence: 'MIT', entries: ENTRIES, replaced: SHIMS, transformed: Object.fromEntries(Object.entries(TRANSFORMS).map(([file, { description }]) => [file, description])), packages: { ...links, ...versions }, files }, null, '\t')}\n`);
console.log(`copied ${files.length} files of ${COMMIT.slice(0, 8)} into ${relative(process.cwd(), out)}; packages: ${Object.keys({ ...links, ...versions }).join(', ')}`);

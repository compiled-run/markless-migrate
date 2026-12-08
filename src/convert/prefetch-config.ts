// The one place the port's prefetch decision becomes Markless router options. convert reads nothing installed for it: it
// writes the setting into vite.config.ts and copies prefetch-options.ts beside it, which reads the app's router when the
// config loads (after the install, in every path: the pipeline's build, `dev`, a local build).
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PrefetchSetting } from '../prefetch/decide.ts';

/** The module convert copies into the app; vite.config.ts imports `routerPrefetch` from it. */
export const PREFETCH_MODULE = 'migrate-prefetch.ts';

/** The `router(...)` argument and the lines vite.config.ts needs for it; nothing for no setting (the router's defaults). */
export function prefetchConfig(setting: PrefetchSetting | undefined): { readonly imports: string; readonly args: string } {
	if (!setting) return { imports: '', args: '' };
	const own = { intent: setting.intent, viewport: setting.viewport, idle: setting.idle, concurrency: setting.concurrency };
	return {
		imports: `import * as routerModule from '@markless/router/vite';\nimport { routerPrefetch } from './${PREFETCH_MODULE}';\n`,
		args: `routerPrefetch(${JSON.stringify(own)}, routerModule)`,
	};
}

/** Writes the module beside vite.config.ts when there is a setting, and removes one an earlier convert left when there is none. */
export async function writePrefetchModule(app: string, setting: PrefetchSetting | undefined): Promise<void> {
	const file = join(app, PREFETCH_MODULE);
	if (!setting) return rm(file, { force: true });
	await writeFile(file, await readFile(new URL('./prefetch-options.ts', import.meta.url), 'utf8'));
}

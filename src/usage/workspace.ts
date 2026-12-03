import { realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { catalogEntry } from '../library/catalog.ts';
import { scanLibraries } from '../library/inventory.ts';
import { installedPackage } from '../library/package.ts';
import type { LibrariesFile, LibraryUsage } from '../library/types.ts';

/**
 * The libraries the app's workspace packages import (a monorepo's editor package that renders Radix menus), read from each
 * package's own source as plan reads the app's: a package counts when the app imports it and it resolves to a folder outside
 * node_modules, and so on through the packages it imports. A library the catalog knows (cmdk developed in its own repository)
 * is that library, not the app's code, and is not read. Each site is named from the app's source folder and rendered on
 * the routes that render what the app imports of that package. A package whose source cannot be read is named in `limits`.
 */
export async function workspaceLibraries(source: string, libraries: LibrariesFile, limits: string[] = []): Promise<LibraryUsage[]> {
	const root = await realpath(source).catch(() => source);
	const out: LibraryUsage[] = [];
	const seen = new Set<string>();
	const queue = libraries.libraries.map((lib) => ({ lib, from: root }));
	while (queue.length) {
		const { lib, from } = queue.shift()!;
		const pkg = await installedPackage(from, lib.name);
		if (!pkg || pkg.dir.split(sep).includes('node_modules') || seen.has(pkg.dir) || `${root}${sep}`.startsWith(`${pkg.dir}${sep}`) || catalogEntry(lib.name)) continue;
		seen.add(pkg.dir);
		const routes = [...new Set(lib.exports.flatMap((e) => e.sites.flatMap((s) => s.routes ?? [])))].sort();
		if (!routes.length) continue;
		const scanned = await scanLibraries(pkg.dir, { routes: [], components: [] }).catch((error: Error) => {
			limits.push(`workspace package ${lib.name} (${relative(root, pkg.dir).split(sep).join('/')}): its source could not be read (${error.message.split('\n')[0]}); what it renders is not counted`);
			return undefined;
		});
		if (!scanned) continue;
		for (const inner of scanned.libraries) {
			const named: LibraryUsage = { ...inner, exports: inner.exports.map((e) => ({ ...e, sites: e.sites.map((s) => ({ ...s, file: relative(root, join(pkg.dir, s.file)).split(sep).join('/'), routes })) })) };
			out.push(named);
			queue.push({ lib: named, from: pkg.dir });
		}
	}
	return out;
}

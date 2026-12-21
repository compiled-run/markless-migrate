import { posix } from 'node:path';
import type { Context } from '../context.ts';
import { isDynamic, joinPath } from '../pattern.ts';
import type { SourceRoute } from '../types.ts';
import { defaultLine, routeModuleKind } from './files.ts';

/** How a folder of route files names its routes: react-router-auto-routes' `paramChar`, `colocationChar` and `ignoredRouteFiles`. */
export interface FolderConventions {
	paramChar: string;
	colocationChar: string;
	/** Globs over paths relative to the routes folder; a match is not a route. */
	ignored: readonly string[];
}

export const FOLDER_DEFAULTS: FolderConventions = { paramChar: '$', colocationChar: '+', ignored: [] };

export interface FolderRoute {
	/** Normalised pattern, mount included; undefined for a pathless route. */
	path: string | undefined;
	/** Relative to the routes folder. */
	file: string;
	index: boolean;
	/** A `_layout` file: the only kind of file other routes nest under. */
	layout: boolean;
	/** The layout files this route renders inside, outermost first. */
	layouts: string[];
}

const EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.md', '.mdx']);
const TRAILING_NAMES = new Set(['index', '_index', 'route', '_route', '_layout']);

interface Piece {
	seg: string;
	raw: string;
}

/** Splits a route id at `/` and `.`, keeping `[escaped]` text, `(optional)` groups and the param character as the generator reads them. */
function pieces(id: string, paramChar: string): Piece[] {
	const out: Piece[] = [];
	let seg = '';
	let raw = '';
	let escaped = false;
	let optional = false;
	const flush = () => {
		if (seg) out.push({ seg, raw });
		seg = '';
		raw = '';
	};
	for (let i = 0; i < id.length; i++) {
		const ch = id[i]!;
		if (escaped) {
			if (ch === ']') escaped = false;
			else seg += ch;
			raw += ch;
			continue;
		}
		if (!optional && (ch === '/' || ch === '.')) {
			flush();
			continue;
		}
		if (ch === '[' || (!optional && ch === '(') || (optional && ch === ')')) {
			if (ch === '[') escaped = true;
			else if (ch === '(') optional = true;
			else {
				optional = false;
				seg += '?';
			}
			raw += ch;
			continue;
		}
		if (!seg && ch === paramChar) {
			const next = id[i + 1];
			seg += next === undefined || next === '/' || next === '.' ? '*' : ':';
			raw += ch;
			continue;
		}
		seg += ch;
		raw += ch;
	}
	flush();
	return out;
}

const isIndex = (id: string) => id.split('/').some((s) => s === 'index' || s === '_index' || s.endsWith('.index') || s.endsWith('._index'));

const normalSegment = (seg: string) => (seg === '*' ? '*splat' : seg.startsWith(':') ? seg : seg.replace(/\?$/, ''));

interface Info extends FolderRoute {
	id: string;
	names: string[];
}

/** The routes react-router-auto-routes builds from the files of one routes folder (paths relative to it), mounted at `mount`. */
export function folderRoutes(files: readonly string[], conventions: FolderConventions = FOLDER_DEFAULTS, mount = '/'): FolderRoute[] {
	const infos: Info[] = [];
	for (const file of files) {
		if (conventions.ignored.some((glob) => posix.matchesGlob(file, glob))) continue;
		if (file.split('/').some((s) => s.startsWith(conventions.colocationChar))) continue;
		const ext = posix.extname(file);
		if (!EXTENSIONS.has(ext) || posix.extname(file.slice(0, -ext.length)) === '.server') continue;
		const id = file.slice(0, -ext.length);
		const index = isIndex(id);
		const ps = pieces(id, conventions.paramChar);
		if (id.includes('/')) while (ps.length && (ps.at(-1)!.raw === 'route' || ps.at(-1)!.raw === '_route')) ps.pop();
		const segs: string[] = [];
		for (const p of index ? ps.slice(0, -1) : ps) {
			if (p.seg.startsWith('_') && p.raw.startsWith('_')) continue;
			segs.push(normalSegment(p.seg.endsWith('_') && p.raw.endsWith('_') ? p.seg.slice(0, -1) : p.seg));
		}
		const names = ps.map((p) => p.raw);
		while (names.length && TRAILING_NAMES.has(names.at(-1)!)) names.pop();
		const base = id.split('/').at(-1)!;
		const path = segs.length || index || mount !== '/' ? joinPath(mount, ...segs) : undefined;
		infos.push({ id, file, index, layout: !index && (base === '_layout' || base.endsWith('._layout')), path, layouts: [], names });
	}
	infos.sort((a, b) => a.names.length - b.names.length || Number(a.index) - Number(b.index) || Number(b.layout) - Number(a.layout) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	const parents = new Map<string, Info>();
	for (const r of infos) {
		const key = r.names.join('/');
		let parent = r.index ? parents.get(key) : undefined;
		for (let n = r.names.length - 1; !parent && n >= 0; n--) parent = parents.get(r.names.slice(0, n).join('/'));
		if (!parent && !r.names.length && !r.index) parent = parents.get('');
		if (parent) r.layouts = [...parent.layouts, parent.file];
		if (r.layout && !parents.has(key)) parents.set(key, r);
	}
	return infos.map(({ path, file, index, layout, layouts }) => ({ path, file, index, layout, layouts }));
}

/** The pages and endpoints of a routes folder read with `folderRoutes`; a layout is listed only when no route beneath it answers at its own path. */
export async function folderSourceRoutes(ctx: Context, dir: string, conventions: FolderConventions, mount = '/'): Promise<SourceRoute[]> {
	const prefix = `${dir}/`;
	const table = folderRoutes(ctx.project.files.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length)), conventions, mount);
	const out: SourceRoute[] = [];
	for (const r of table) {
		if (r.path === undefined || (r.layout && table.some((o) => o.path === r.path && o.layouts.includes(r.file)))) continue;
		const file = prefix + r.file;
		const mod = await ctx.module(file);
		out.push({ path: r.path, file, line: defaultLine(mod), dynamic: isDynamic(r.path), kind: routeModuleKind(mod), ...(r.layouts.length ? { layouts: r.layouts.map((l) => prefix + l) } : {}) });
	}
	return out;
}

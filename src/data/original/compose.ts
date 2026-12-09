// Which production each table of a route is read from, when a recording is several productions: the first production and the
// table productions that later brought a table whose version moved up to date. A route's table is read only at the reader's
// producer version, as a whole group, and beside the very input rows it was produced from (dataset.ts INPUTS): never a row of
// an old version, and never one produced from other rows than those read beside it.
import { groupInputs, GROUPS, SITE_TABLES, TABLES, type Manifest, type RouteEntry, type Table } from './dataset.ts';
import type { ProducerVersions } from './store.ts';

/** A dataset produced before table productions names no RouteEntry: it holds every table it names for each of its routes. */
const legacyEntry = (manifest: Manifest, route: string): RouteEntry | undefined =>
	manifest.routes.includes(route) ? { rows: Object.fromEntries(TABLES.filter((t) => !SITE_TABLES.has(t) && manifest.tables[t]).map((t) => [t, ''])), inputs: {} } : undefined;

export const entryOf = (manifest: Manifest, route: string): RouteEntry | undefined => (manifest.produced ? manifest.produced[route] : legacyEntry(manifest, route));

/** The digest of the route's rows of a table in the i-th dataset, or undefined when it cannot be known from what is at hand. */
export type DigestOf = (dataset: number, table: Table, route: string) => string | undefined;

// The groups in the order their inputs are chosen: the loads before everything read beside them, the routes row last, as it
// names the replays it marked live from.
const ORDER: readonly (readonly Table[])[] = [...GROUPS.filter((g) => !SITE_TABLES.has(g[0]!) && g[0] !== 'routes'), GROUPS.find((g) => g[0] === 'routes')!];

/**
 * For one route, the dataset (an index into `manifests`, first preferred) each held table is read from. A group is held by a
 * dataset that names every table of it for the route at the reader's version, and is read from it only when each of its inputs
 * is read from a dataset whose rows of the input have the digest the group was produced from (its own, or another's). A dataset
 * produced before table productions records no digests: its groups are read beside its own inputs alone, and its journeys only
 * when it holds the layout survey at the reader's version (the owners they were explored under; later productions record those).
 */
export function choose(manifests: readonly Manifest[], route: string, versions: ProducerVersions, digestOf: DigestOf = () => undefined): Map<Table, number> {
	const entries = manifests.map((m) => entryOf(m, route));
	const current = (i: number, t: Table) => manifests[i]!.tables[t]?.producerVersion === versions[t].version && entries[i]!.rows[t] !== undefined;
	const rows = (i: number, t: Table) => (manifests[i]!.produced ? entries[i]!.rows[t] : digestOf(i, t, route));
	const chosen = new Map<Table, number>();
	/** Whether the i-th dataset's group may be read beside the inputs chosen so far; `skip` names inputs not checked. */
	const fits = (i: number, group: readonly Table[], skip: ReadonlySet<Table> = new Set()): boolean => {
		const legacy = !manifests[i]!.produced;
		for (const input of groupInputs(group)) {
			if (skip.has(input)) continue;
			// A production names every input it read (DatasetWriter.finish): one it names none of, it was produced without (a route not observed).
			const named = legacy ? undefined : entries[i]!.inputs[group[0]!]?.[input];
			if (!legacy && named === undefined) continue;
			const from = chosen.get(input);
			if (from === undefined) return false;
			if (legacy) {
				if (from !== i) return false;
				continue;
			}
			// Only rows with the digest the group was produced from, this dataset's own or another's.
			const have = rows(from, input);
			if (have !== undefined && have !== named) return false;
		}
		if (group.includes('journeys') && !manifests[i]!.produced && manifests[i]!.tables.layout_survey?.producerVersion !== versions.layout_survey.version) return false;
		return true;
	};
	const holders = (group: readonly Table[]) => manifests.map((_, i) => i).filter((i) => entries[i] && group.every((t) => current(i, t)));
	for (const group of ORDER) {
		const routes = group[0] === 'routes';
		// The routes row names the replays it marked live from: read with the journeys it was produced beside, or the journeys are not read.
		let at = holders(group).find((i) => fits(i, group, routes && !chosen.has('replays') ? new Set(['replays']) : new Set()));
		if (at === undefined && routes && chosen.has('replays')) {
			at = holders(group).find((i) => fits(i, group, new Set(['replays'])));
			if (at !== undefined) for (const t of GROUPS.find((g) => g.includes('replays'))!) chosen.delete(t);
		}
		if (at !== undefined) for (const t of group) chosen.set(t, at);
	}
	// Nothing of a route is read without its routes row.
	if (!chosen.has('routes')) return new Map();
	return chosen;
}

/** The site-wide tables: each from the first dataset holding it at the reader's version. */
export function chooseSite(manifests: readonly Manifest[], versions: ProducerVersions): Map<Table, number> {
	const out = new Map<Table, number>();
	for (const t of SITE_TABLES) {
		const at = manifests.findIndex((m) => m.tables[t]?.producerVersion === versions[t].version && m.tables[t]!.rows > 0);
		if (at >= 0) out.set(t, at);
	}
	return out;
}

// `check parts`: the old side's control identities, read once from the original's recording (its dataset, or the observations of
// an earlier check of the same frozen original), for `check --recorded-parts` to carry repeated template parts (parts.ts).
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readObservations } from '../data/store.ts';
import { openOriginal, originalJourneys, originalRoute } from '../data/original/read.ts';
import { parseLayoutSurvey, type SurveyRow } from './layout-survey.ts';
import { recordedParts, type Recording } from './parts.ts';
import type { JourneysRow } from './route-judge.ts';

/** Each route's recording in an earlier check's observations: its journeys row, when the route was explored there. */
export async function observedRecordings(dirs: readonly string[]): Promise<Map<string, Recording>> {
	const out = new Map<string, Recording>();
	for (const dir of dirs) {
		const observed = await readObservations(dir);
		for (const [key, rows] of observed.routes) {
			const [kind, role, route] = key.split('\u0000');
			if (kind !== 'page' || role || !route) continue;
			const row = rows.find((r) => r.stage === 'journeys' && !r.error);
			const value = row?.value as JourneysRow | undefined;
			if (value?.explored && value.runs?.length) out.set(route, { explored: value.explored, runs: value.runs });
		}
	}
	return out;
}

export async function partsCommand(args: readonly string[], out: (text: string) => void, fail: (message: string) => never): Promise<number> {
	const { values } = parseArgs({ args: [...args], options: { 'layout-survey': { type: 'string' }, observations: { type: 'string', multiple: true }, original: { type: 'string' }, out: { type: 'string' } } });
	if (!values['layout-survey'] || !values.out || (!values.observations?.length && !values.original)) fail('check parts needs --layout-survey <file>, --out <file> and the recording: --original <dataset> or --observations <dir>...');
	const survey = parseLayoutSurvey(await readFile(resolve(values['layout-survey']!), 'utf8'), values['layout-survey']!);
	const rows: SurveyRow[] = survey.roles.find((r) => r.role === null)?.routes.slice() ?? fail(`${values['layout-survey']}: no anonymous survey`);
	let recording: (route: string) => Recording | undefined;
	if (values.original) {
		const dataset = await openOriginal(resolve(values.original)).catch((error: Error) => fail(`check parts: ${error.message}`));
		recording = (route) => {
			try {
				return originalRoute(dataset, route).live?.journeys ? undefined : originalJourneys(dataset, route);
			} catch {
				return undefined;
			}
		};
	} else {
		const found = await observedRecordings(values.observations!.map((d) => resolve(d))).catch((error: Error) => fail(`check parts: ${error.message}`));
		recording = (route) => found.get(route);
	}
	const parts = recordedParts(rows, recording);
	await writeFile(resolve(values.out!), `${JSON.stringify(parts)}\n`);
	const routes = Object.keys(parts.routes);
	const controls = routes.reduce((n, r) => n + Object.keys(parts.routes[r]!).length, 0);
	const identities = new Set(routes.flatMap((r) => Object.values(parts.routes[r]!)));
	out(`check parts: ${controls} controls on ${routes.length} of ${rows.length} surveyed routes recorded, ${identities.size} distinct; ${values.out}\n`);
	return 0;
}

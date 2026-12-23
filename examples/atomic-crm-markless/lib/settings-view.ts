// What /settings starts from: the stored configuration over the defaults (acrm/root/ConfigurationContext: a field the
// stored row leaves out shows its default), the deals (for the in-use checks) and the tags.
import { COMPANY_SECTORS, CURRENCY, DEAL_CATEGORIES, DEAL_PIPELINE_STATUSES, DEAL_STAGES, NOTE_STATUSES, TASK_TYPES } from './config.ts';
import { getConfiguration, getList, type Row } from './data.ts';
import { DARK_MODE_LOGO, LIGHT_MODE_LOGO } from './logos.ts';
import { tagStyle } from './contacts.ts';
import type { Item } from './settings-form.ts';

export const DEFAULTS = {
	title: 'Atomic CRM',
	lightModeLogo: LIGHT_MODE_LOGO,
	darkModeLogo: DARK_MODE_LOGO,
	currency: CURRENCY,
	companySectors: COMPANY_SECTORS as Item[],
	dealCategories: DEAL_CATEGORIES as Item[],
	taskTypes: TASK_TYPES as Item[],
	dealStages: DEAL_STAGES as Item[],
	dealPipelineStatuses: DEAL_PIPELINE_STATUSES,
	noteStatuses: NOTE_STATUSES as Item[],
};

/** Each deal stage, and whether it counts as pipeline. */
export const pipelineOf = (config: { dealStages: Item[]; dealPipelineStatuses: string[] }) => config.dealStages.map((s) => ({ key: s.value, value: s.value, label: s.label || s.value, on: config.dealPipelineStatuses.includes(s.value) }));

export async function settingsView() {
	const [stored, tags] = await Promise.all([getConfiguration(), getList('tags', { pagination: { page: 1, perPage: 1000 }, sort: { field: 'name', order: 'ASC' } })]);
	const config = { ...DEFAULTS, ...(stored as Row) } as typeof DEFAULTS;
	return {
		config,
		pipeline: pipelineOf(config),
		tags: tags.data.map((t) => ({ id: t.id as number, name: String(t.name), color: String(t.color), style: tagStyle(t.color) })),
	};
}

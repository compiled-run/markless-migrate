// The configuration the app runs with (acrm/root/ConfigurationContext): the stored row (table `configuration`, saved
// on /settings) over the defaults (lib/config.ts), a field the row leaves out showing its default.
import { COMPANY_SECTORS, CURRENCY, DEAL_CATEGORIES, DEAL_PIPELINE_STATUSES, DEAL_STAGES, NOTE_STATUSES, TASK_TYPES, type Labeled, type NoteStatus } from './config.ts';
import { getConfiguration } from './data.ts';
import { DARK_MODE_LOGO, LIGHT_MODE_LOGO } from './logos.ts';

export interface Configuration {
	readonly title: string;
	readonly lightModeLogo: string;
	readonly darkModeLogo: string;
	readonly currency: string;
	readonly companySectors: Labeled[];
	readonly dealCategories: Labeled[];
	readonly taskTypes: Labeled[];
	readonly dealStages: Labeled[];
	readonly dealPipelineStatuses: string[];
	readonly noteStatuses: NoteStatus[];
}

export const DEFAULT_CONFIGURATION: Configuration = {
	title: 'Atomic CRM',
	lightModeLogo: LIGHT_MODE_LOGO,
	darkModeLogo: DARK_MODE_LOGO,
	currency: CURRENCY,
	companySectors: COMPANY_SECTORS,
	dealCategories: DEAL_CATEGORIES,
	taskTypes: TASK_TYPES,
	dealStages: DEAL_STAGES,
	dealPipelineStatuses: DEAL_PIPELINE_STATUSES,
	noteStatuses: NOTE_STATUSES,
};

export async function configuration(): Promise<Configuration> {
	const stored = (await getConfiguration()) as Partial<Configuration>;
	const config = { ...DEFAULT_CONFIGURATION };
	for (const key of Object.keys(config) as (keyof Configuration)[]) if (stored[key] != null) (config as Record<string, unknown>)[key] = stored[key];
	return config;
}

let ahead: Promise<Configuration> | undefined;
/** In the browser, asked for as what needs it may be about to open: a drawer then opens with it. Read afresh each time. */
export function configurationAhead(): void {
	ahead = configuration();
	ahead.catch(() => {});
}
export const configurationSoon = async (): Promise<Configuration> => (await ahead?.catch(() => undefined)) ?? configuration();

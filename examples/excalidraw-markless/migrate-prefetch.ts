// Copied by markless-migrate convert into the app as migrate-prefetch.ts; change the converter, not that file.
// The port's prefetch setting becomes the router's options here, when vite.config.ts loads, from what the installed
// @markless/router says it takes (PREFETCH_TRIGGERS, PREFETCH_NETWORKS). The config only loads once the app's packages
// are installed, so the setting holds whichever Markless is installed, and whether or not it was when convert ran.
// It imports nothing: the app runs it as it is.

/** Which networks a router trigger runs on, as convert decided it from the original. */
export interface PrefetchSetting {
	readonly intent: string;
	readonly viewport: string;
	readonly idle: string;
	readonly concurrency: number;
}

export interface PrefetchOptions {
	/** What `router(...)` gets: `{}` leaves the router's defaults. */
	readonly options: { readonly prefetch?: Readonly<Record<string, string | number>> };
	/** Why the setting is not handed over, or what of it the router does not take. */
	readonly says?: string;
}

const strings = (v: unknown): v is readonly string[] => Array.isArray(v) && v.every((t) => typeof t === 'string');

/** The router's options for `setting`, read against the router module's own lists (`import * as` it). */
export function prefetchOptions(setting: PrefetchSetting, router: object): PrefetchOptions {
	const triggers = (router as Record<string, unknown>).PREFETCH_TRIGGERS;
	const networks = (router as Record<string, unknown>).PREFETCH_NETWORKS;
	if (triggers === undefined) return { options: {}, says: "the app's @markless/router has no prefetch setting (it exports no PREFETCH_TRIGGERS), so its defaults stand: update it to take the setting" };
	if (!strings(triggers) || !strings(networks)) return { options: {}, says: "the app's @markless/router exports PREFETCH_TRIGGERS and PREFETCH_NETWORKS in a shape this file does not read (lists of names), so its defaults stand" };
	const prefetch: Record<string, string | number> = {};
	const missing: string[] = [];
	for (const trigger of ['intent', 'viewport', 'idle'] as const) {
		if (!triggers.includes(trigger)) {
			if (setting[trigger] !== 'none') missing.push(trigger);
			continue;
		}
		if (!networks.includes(setting[trigger])) return { options: {}, says: `the app's router takes ${networks.join(', ')} for ${trigger}, not ${setting[trigger]}, so its defaults stand` };
		prefetch[trigger] = setting[trigger];
	}
	prefetch.concurrency = setting.concurrency;
	return { options: { prefetch }, ...(missing.length ? { says: `the app's router does not take ${missing.join(', ')}: the port is less eager there than the original` } : {}) };
}

/** `prefetchOptions`, saying on the console what of the setting the router does not take. */
export function routerPrefetch(setting: PrefetchSetting, router: object): PrefetchOptions['options'] {
	const { options, says } = prefetchOptions(setting, router);
	if (says) console.warn(`markless-migrate prefetch: ${says}`);
	return options;
}

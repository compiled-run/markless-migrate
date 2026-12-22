import type { Loaded, LoaderData, LoaderName } from '../server/loaders.ts';
import { wasAsked } from './again.ts';
import { searchAnswered } from './searching.ts';
import { showTheme } from './theme.ts';

/** A page's data: read on the server for the first render, fetched from /api/load when it loads again in the browser. */
export async function load<Name extends LoaderName>(
	name: Name,
	url: URL,
	params: Readonly<Record<string, string>> = {},
): Promise<Loaded<LoaderData<Name>>> {
	if (import.meta.env.SSR) {
		const { useRequest } = await import('nitro/context');
		const { runLoader } = await import('../server/loaders.ts');
		return runLoader(name, useRequest(), url.href, { ...params });
	}
	const asked = wasAsked();
	// The page's own address, not the address bar's: a link press writes the next page's there while this one is still shown, and
	// Back does so for as long as the page before takes to come.
	const query = new URLSearchParams({ url: url.pathname + url.search, params: JSON.stringify(params) });
	const response = await fetch(`/api/load/${name}?${query}`);
	if (!response.ok) throw new Error(await response.text());
	const loaded = (await response.json()) as Loaded<LoaderData<Name>>;
	if (asked) searchAnswered();
	if (asked && loaded.redirect) {
		// Signed out in another tab, say: the page stays as it is until the one the server sends to is there.
		const { go } = await import('./progress.ts');
		await go(loaded.redirect);
	} else if (asked) showTheme(loaded.root.requestInfo.userPrefs.theme ?? loaded.root.requestInfo.hints.theme);
	return loaded;
}

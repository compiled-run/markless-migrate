import type { Loaded, LoaderData, LoaderName } from '../server/loaders.ts';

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
	const query = new URLSearchParams({ url: location.pathname + location.search, params: JSON.stringify(params) });
	const response = await fetch(`/api/load/${name}?${query}`);
	if (!response.ok) throw new Error(await response.text());
	return response.json();
}

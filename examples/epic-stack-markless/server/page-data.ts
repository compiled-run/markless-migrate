// A page's data, read on the server for the request being answered (a whole-page load or the page's values request).
import { useRequest } from 'nitro/context';
import { runLoader, type Loaded, type LoaderData, type LoaderName } from './loaders.ts';

export function pageData<Name extends LoaderName>(
	name: Name,
	url: URL,
	params: Readonly<Record<string, string>> = {},
): Promise<Loaded<LoaderData<Name>>> {
	return runLoader(name, useRequest(), url.href, { ...params });
}

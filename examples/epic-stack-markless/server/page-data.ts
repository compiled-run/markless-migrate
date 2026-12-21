// A page's data, read on the server for the request being answered (a whole-page load or the page's values request).
import { useRequest } from 'nitro/context';
import { runLoader, type Loaded, type Loader } from './loaders.ts';

export function pageData<T>(loader: Loader<T>, url: URL, params: Readonly<Record<string, string>> = {}): Promise<Loaded<T>> {
	return runLoader(loader, useRequest(), url.href, { ...params });
}

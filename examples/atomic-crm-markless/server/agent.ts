// What the browser that asks calls itself, for texts that differ by it (lib/search-shortcut.ts). Imported by
// middleware/request.ts, which runs before every page.
import { useRequest } from 'nitro/context';

(globalThis as { __atomicAgent?: () => string }).__atomicAgent = () => {
	try {
		return useRequest().headers.get('user-agent') ?? '';
	} catch {
		return ''; // outside a request
	}
};

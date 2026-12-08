import type { Page } from 'playwright';

type WritesWindow = { __markless_migrate_writes__?: () => number };

export function countWrites(): void {
	const g = globalThis as typeof globalThis & WritesWindow;
	if (g.__markless_migrate_writes__) return;
	let writes = 0;
	const wrap = (proto: object | undefined, names: readonly string[]) => {
		for (const name of names) {
			const own = proto && Object.getOwnPropertyDescriptor(proto, name);
			if (!own || typeof own.value !== 'function') continue;
			const real = own.value as (...args: unknown[]) => unknown;
			Object.defineProperty(proto, name, { ...own, value: { [name](this: unknown, ...args: unknown[]) { writes++; return real.apply(this, args); } }[name] });
		}
	};
	wrap(g.Storage?.prototype, ['setItem', 'removeItem', 'clear']);
	wrap(g.IDBObjectStore?.prototype, ['put', 'add', 'delete', 'clear']);
	wrap(g.IDBCursor?.prototype, ['update', 'delete']);
	const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
	if (cookie?.set) Object.defineProperty(Document.prototype, 'cookie', { ...cookie, set(this: Document, v: string) { writes++; cookie.set!.call(this, v); } });
	Object.defineProperty(g, '__markless_migrate_writes__', { value: () => writes });
}

/** In the page: how many storage and cookie writes it has made so far. */
export const writesInPage = (): number => (globalThis as WritesWindow).__markless_migrate_writes__?.() ?? 0;

export const writesSoFar = (page: Page): Promise<number> => page.evaluate(writesInPage).catch(() => 0);

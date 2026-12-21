import { AsyncLocalStorage } from 'node:async_hooks';
import { appHeaders, defaultEnv, type SideEnv, type StorageState } from '../check/browser.ts';
import { blocker } from '../check/trackers.ts';

/** What every convert capture of the old site runs as: a visitor who allows motion, so what the port is written from is the page as most visitors see it; a reduced-motion capture is a variant recorded beside it, never the port's source. */
export const CAPTURE_MOTION = 'no-preference' as const;

/**
 * Who convert visits the old site as, as `convert --auth`, `--role`, `--header`, `--cookie` and `--user-agent` name it:
 * a signed-in role's cookies and storage, and what lets a request through a bot wall. Plain data, so a recording's key can hold it.
 */
export interface Visitor {
	/** The auth file's role whose session `storageState` is; absent for an anonymous visit with bypass values only. */
	readonly role?: string;
	readonly storageState?: StorageState;
	readonly headers?: Readonly<Record<string, string>>;
	readonly cookies?: readonly { readonly name: string; readonly value: string }[];
	readonly userAgent?: string;
	/** `convert --block`: hosts no capture reaches (a request or a socket to one is stopped and recorded), beside the trackers check blocks. */
	readonly block?: readonly string[];
	/** A hash-routed old app (plan's `source.routing`): each route loads from its shell at `/#<route>`, as check loads it. */
	readonly routing?: 'hash';
}

/** The visitor of the recording running now: convert's `record` sets it around each recorder, so every capture env takes it. */
export const visiting = new AsyncLocalStorage<Visitor>();

function visitorEnv(visitor: Visitor | undefined): Partial<SideEnv> {
	if (!visitor) return {};
	return { ...(visitor.storageState ? { storageState: visitor.storageState } : {}), ...(visitor.headers ? { headers: visitor.headers } : {}), ...(visitor.cookies?.length ? { cookies: visitor.cookies } : {}), ...(visitor.userAgent ? { userAgent: visitor.userAgent } : {}), ...(visitor.block?.length ? { block: blocker({ add: [...visitor.block] }) } : {}), ...(visitor.routing ? { routing: visitor.routing } : {}) };
}

export function captureEnv(origin: string, over: Partial<SideEnv> = {}): SideEnv {
	return defaultEnv(origin, { reducedMotion: CAPTURE_MOTION, ...visitorEnv(visiting.getStore()), ...over });
}

/** The headers a plain request for a page carries as this visitor: its cookies for the old origin, its bypass headers and user agent. */
export function visitorHeaders(origin: string, visitor: Visitor | undefined): Record<string, string> {
	return visitor ? appHeaders(defaultEnv(origin, visitorEnv(visitor))) : {};
}

/**
 * What a page key says of the visitor, so a recording made as one visitor is never read back as another: the role a
 * session is for (not the session, which is new on every sign-in), and the headers, cookies and user agent given.
 * Empty for an anonymous visit, so its keys stay what they were.
 */
export function visitorKey(visitor: Visitor | undefined): string {
	if (!visitor) return '';
	const parts = { ...(visitor.role ? { role: visitor.role } : {}), ...(visitor.headers ? { headers: Object.entries(visitor.headers).sort(([a], [b]) => (a < b ? -1 : 1)) } : {}), ...(visitor.cookies?.length ? { cookies: visitor.cookies.map((c) => [c.name, c.value]) } : {}), ...(visitor.userAgent ? { userAgent: visitor.userAgent } : {}), ...(visitor.block?.length ? { block: [...new Set(visitor.block.map((h) => h.toLowerCase()))].sort() } : {}), ...(visitor.routing ? { routing: visitor.routing } : {}) };
	return Object.keys(parts).length ? JSON.stringify(parts) : '';
}

/** The hosts `convert --block` names for the capture running now (as the visitor `visiting` holds): whether one covers a host. */
export function namedBlocks(): (host: string) => boolean {
	const hosts = (visiting.getStore()?.block ?? []).map((h) => h.toLowerCase());
	return (host) => {
		const h = host.toLowerCase();
		return hosts.some((entry) => h === entry || h.endsWith(`.${entry}`));
	};
}

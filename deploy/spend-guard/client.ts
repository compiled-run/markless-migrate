// The only module that talks to Cloudflare; tests and --fixture hand it a substitute fetch.
export const TOKEN_ENV = 'SPEND_GUARD_API_TOKEN';
export const ACCOUNT_ENV = 'SPEND_GUARD_ACCOUNT_ID';
const API = 'https://api.cloudflare.com/client/v4';

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface Window {
	from: Date;
	to: Date;
}

export interface WorkerUsage {
	script: string;
	requests: number;
	cpuMs: number;
}

export interface DatabaseUsage {
	id: string;
	rowsRead: number;
	rowsWritten: number;
	maxBytes: number;
}

export interface HyperdriveUsage {
	id: string;
	queries: number;
}

export interface Usage {
	workers: WorkerUsage[];
	d1: DatabaseUsage[];
	hyperdrive: HyperdriveUsage[];
}

export interface Names {
	scripts: string[];
	d1: string[];
	hyperdrive: string[];
}

export interface CloudflareClient {
	usage(names: Names, window: Window): Promise<Usage>;
	accountUsageCost(): Promise<{ dollars: number; currency: string }>;
	disableWorkersDev(script: string): Promise<'done' | 'missing'>;
	clearSchedules(script: string): Promise<'done' | 'missing'>;
}

export class CloudflareError extends Error {}

export function credentialsFromEnv(env: NodeJS.ProcessEnv): { token: string; accountId: string } | undefined {
	const token = env[TOKEN_ENV];
	const accountId = env[ACCOUNT_ENV];
	return token && accountId ? { token, accountId } : undefined;
}

const DAY = 86_400_000;
// Each GraphQL node caps the period one query may ask for, so the window is read in slices of at most a week.
export function slices(window: Window): Window[] {
	const out: Window[] = [];
	for (let start = window.from.getTime(); start < window.to.getTime(); start += 7 * DAY) {
		out.push({ from: new Date(start), to: new Date(Math.min(start + 7 * DAY, window.to.getTime())) });
	}
	return out;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export function usageQuery(names: Names, window: Window): string {
	const parts: string[] = [];
	slices(window).forEach((s, i) => {
		const time = `datetime_geq: "${s.from.toISOString()}", datetime_lt: "${s.to.toISOString()}"`;
		const dates = `date_geq: "${day(s.from)}", date_leq: "${day(new Date(s.to.getTime() - 1))}"`;
		if (names.scripts.length) {
			parts.push(`w${i}: workersInvocationsAdaptive(limit: 10000, filter: { scriptName_in: ${JSON.stringify(names.scripts)}, ${time} }) { sum { requests cpuTimeUs } dimensions { scriptName } }`);
		}
		if (names.d1.length) {
			parts.push(`d${i}: d1AnalyticsAdaptiveGroups(limit: 10000, filter: { databaseId_in: ${JSON.stringify(names.d1)}, ${dates} }) { sum { rowsRead rowsWritten } dimensions { databaseId } }`);
			parts.push(`s${i}: d1StorageAdaptiveGroups(limit: 10000, filter: { databaseId_in: ${JSON.stringify(names.d1)}, ${dates} }) { max { databaseSizeBytes } dimensions { databaseId } }`);
		}
		if (names.hyperdrive.length) {
			parts.push(`h${i}: hyperdriveQueriesAdaptiveGroups(limit: 10000, filter: { configId_in: ${JSON.stringify(names.hyperdrive)}, ${time} }) { count dimensions { configId } }`);
		}
	});
	return `query PortSpend($accountTag: string!) { viewer { accounts(filter: { accountTag: $accountTag }) { ${parts.join(' ')} } } }`;
}

type Row = { sum?: Record<string, number>; max?: Record<string, number>; count?: number; dimensions?: Record<string, string> };

export function parseUsage(names: Names, account: Record<string, Row[] | undefined>): Usage {
	const workers = new Map(names.scripts.map((script) => [script, { script, requests: 0, cpuMs: 0 }]));
	const d1 = new Map(names.d1.map((id) => [id, { id, rowsRead: 0, rowsWritten: 0, maxBytes: 0 }]));
	const hyperdrive = new Map(names.hyperdrive.map((id) => [id, { id, queries: 0 }]));
	const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
	for (const [alias, rows] of Object.entries(account)) {
		if (!Array.isArray(rows)) throw new CloudflareError(`GraphQL answer has no rows for ${alias}`);
		for (const row of rows) {
			if (alias.startsWith('w')) {
				const w = workers.get(row.dimensions?.scriptName ?? '');
				if (w) {
					w.requests += num(row.sum?.requests);
					w.cpuMs += num(row.sum?.cpuTimeUs) / 1000;
				}
			} else if (alias.startsWith('d')) {
				const d = d1.get(row.dimensions?.databaseId ?? '');
				if (d) {
					d.rowsRead += num(row.sum?.rowsRead);
					d.rowsWritten += num(row.sum?.rowsWritten);
				}
			} else if (alias.startsWith('s')) {
				const d = d1.get(row.dimensions?.databaseId ?? '');
				if (d) d.maxBytes = Math.max(d.maxBytes, num(row.max?.databaseSizeBytes));
			} else if (alias.startsWith('h')) {
				const h = hyperdrive.get(row.dimensions?.configId ?? '');
				if (h) h.queries += num(row.count);
			}
		}
	}
	return { workers: [...workers.values()], d1: [...d1.values()], hyperdrive: [...hyperdrive.values()] };
}

export function createClient(options: { token: string; accountId: string; fetch: Fetch }): CloudflareClient {
	const { token, accountId } = options;
	const call = async (method: string, path: string, body?: unknown) => {
		let response;
		try {
			response = await options.fetch(`${API}${path}`, {
				method,
				headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
			});
		} catch (error) {
			throw new CloudflareError(`${method} ${path}: ${(error as Error).message}`);
		}
		let json: unknown;
		try {
			json = await response.json();
		} catch {
			json = undefined;
		}
		return { status: response.status, json: json as { success?: boolean; result?: unknown; errors?: unknown; data?: unknown } | undefined };
	};
	const fail = (what: string, status: number, json: unknown): never => {
		throw new CloudflareError(`${what} answered ${status}: ${JSON.stringify((json as { errors?: unknown } | undefined)?.errors ?? json ?? null)}`);
	};
	const scriptAction = async (what: string, method: string, path: string, body: unknown) => {
		const { status, json } = await call(method, path, body);
		if (status === 404) return 'missing' as const;
		if (status >= 300 || json?.success === false) fail(what, status, json);
		return 'done' as const;
	};
	return {
		async usage(names, window) {
			if (!names.scripts.length && !names.d1.length && !names.hyperdrive.length) return { workers: [], d1: [], hyperdrive: [] };
			const { status, json } = await call('POST', '/graphql', { query: usageQuery(names, window), variables: { accountTag: accountId } });
			const errors = (json as { errors?: unknown[] } | undefined)?.errors;
			if (status !== 200 || (Array.isArray(errors) && errors.length)) fail('GraphQL Analytics', status, json);
			const account = (json?.data as { viewer?: { accounts?: Record<string, Row[]>[] } } | undefined)?.viewer?.accounts?.[0];
			if (!account) throw new CloudflareError('GraphQL Analytics returned no account: check the account id and the token');
			return parseUsage(names, account);
		},
		async accountUsageCost() {
			const { status, json } = await call('GET', `/accounts/${accountId}/billable-usage`);
			if (status !== 200 || !Array.isArray(json?.result)) fail('billable usage', status, json);
			let dollars = 0;
			let currency = 'USD';
			for (const record of json!.result as { ContractedCost?: number; BillingCurrency?: string }[]) {
				dollars += typeof record.ContractedCost === 'number' ? record.ContractedCost : 0;
				if (record.BillingCurrency) currency = record.BillingCurrency;
			}
			return { dollars, currency };
		},
		disableWorkersDev(script) {
			return scriptAction(`turning off workers.dev for ${script}`, 'POST', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(script)}/subdomain`, { enabled: false, previews_enabled: false });
		},
		clearSchedules(script) {
			return scriptAction(`clearing cron triggers of ${script}`, 'PUT', `/accounts/${accountId}/workers/scripts/${encodeURIComponent(script)}/schedules`, []);
		},
	};
}

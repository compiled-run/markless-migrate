import type { Usage } from './client.ts';

export interface Prices {
	checked: string;
	workers: { requestsPerMillion: number; cpuMsPerMillion: number };
	d1: { rowsReadPerMillion: number; rowsWrittenPerMillion: number; storagePerGbMonth: number; databasePerMonth: number };
	hyperdrive: { queriesPerMillion: number };
}

export interface Line {
	resource: string;
	usage: string;
	cents: number;
}

export const REFUSE_DEPLOY_CENTS = 2000;
export const TAKE_DOWN_CENTS = 4000;

const GB = 1e9;

// Rounded up to the next cent, with float noise trimmed first so 0.07 * 100 stays 7.
export function centsUp(dollars: number): number {
	return Math.ceil(Number((dollars * 100).toFixed(6)));
}

export function costLines(usage: Usage, prices: Prices): Line[] {
	const lines: Line[] = [];
	for (const w of usage.workers) {
		const dollars = (w.requests / 1e6) * prices.workers.requestsPerMillion + (w.cpuMs / 1e6) * prices.workers.cpuMsPerMillion;
		lines.push({ resource: `Worker ${w.script}`, usage: `${w.requests} requests, ${Math.ceil(w.cpuMs)} CPU ms`, cents: centsUp(dollars) });
	}
	for (const d of usage.d1) {
		const dollars =
			(d.rowsRead / 1e6) * prices.d1.rowsReadPerMillion +
			(d.rowsWritten / 1e6) * prices.d1.rowsWrittenPerMillion +
			(d.maxBytes / GB) * prices.d1.storagePerGbMonth +
			prices.d1.databasePerMonth;
		lines.push({ resource: `D1 ${d.id}`, usage: `${d.rowsRead} rows read, ${d.rowsWritten} rows written, ${d.maxBytes} bytes stored`, cents: centsUp(dollars) });
	}
	for (const h of usage.hyperdrive) {
		lines.push({ resource: `Hyperdrive ${h.id}`, usage: `${h.queries} queries`, cents: centsUp((h.queries / 1e6) * prices.hyperdrive.queriesPerMillion) });
	}
	return lines;
}

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

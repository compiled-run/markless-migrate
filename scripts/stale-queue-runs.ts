// Cancels merge_group runs whose queue branch (gh-readonly-queue/main/...) is gone (docs/ci-process.md, "Runners").
// A merge queue rebuild (an entry ahead ejected, removed or jumped) deletes the old groups' branches and starts new runs,
// but the old runs keep their jobs running or waiting for the org's 60 runners, beside the live groups.
//   sweep [--dry-run]   lists the open merge_group runs, cancels each whose branch is gone, writes what it did to the step summary
import { appendFileSync } from 'node:fs';

/** The run states that still hold, or wait for, a runner. */
export const OPEN = ['requested', 'waiting', 'pending', 'queued', 'in_progress'] as const;

export interface QueueRun {
	readonly id: number;
	readonly name: string;
	readonly event: string;
	readonly status: string;
	readonly branch: string;
}

/** What the repository says of a branch: there, or gone (a 404). Any other answer is an error, never "gone". */
export type BranchState = 'live' | 'gone';

/** The branches to look up: one per open merge_group run's branch, each once. */
export function branchesToCheck(runs: readonly QueueRun[]): string[] {
	return [...new Set(runs.filter(open).map((r) => r.branch))];
}

/** The open merge_group runs whose branch is gone, each once. A branch nobody looked up is never taken for gone. */
export function staleRuns(runs: readonly QueueRun[], branches: ReadonlyMap<string, BranchState>): QueueRun[] {
	const seen = new Set<number>();
	return runs.filter((r) => {
		if (!open(r) || seen.has(r.id)) return false;
		seen.add(r.id);
		return branches.get(r.branch) === 'gone';
	});
}

function open(r: QueueRun): boolean {
	return r.event === 'merge_group' && r.branch !== '' && (OPEN as readonly string[]).includes(r.status);
}

const API = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const REPO = process.env.GITHUB_REPOSITORY ?? '';
async function gh(path: string, init?: RequestInit): Promise<Response> {
	return fetch(`${API}/repos/${REPO}${path}`, { ...init, headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json', ...(init?.headers ?? {}) } });
}
async function json<T>(path: string): Promise<T> {
	const res = await gh(path);
	if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
	return (await res.json()) as T;
}

interface ApiRun { id: number; name: string; event: string; status: string; head_branch: string | null }

async function openRuns(): Promise<QueueRun[]> {
	const out: QueueRun[] = [];
	for (const status of OPEN) {
		for (let page = 1; ; page++) {
			const { workflow_runs } = await json<{ workflow_runs: ApiRun[] }>(`/actions/runs?event=merge_group&status=${status}&per_page=100&page=${page}`);
			out.push(...workflow_runs.map((r) => ({ id: r.id, name: r.name, event: r.event, status: r.status, branch: r.head_branch ?? '' })));
			if (workflow_runs.length < 100) break;
		}
	}
	return out;
}

async function branchState(branch: string): Promise<BranchState> {
	const res = await gh(`/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`);
	if (res.status === 404) return 'gone';
	if (!res.ok) throw new Error(`branch ${branch}: ${res.status} ${await res.text()}`);
	return 'live';
}

async function sweep(dryRun: boolean): Promise<void> {
	// Runs first, branches second: a run listed here had its branch made before it, so a live group's branch is always found.
	const runs = await openRuns();
	const branches = new Map<string, BranchState>();
	for (const b of branchesToCheck(runs)) branches.set(b, await branchState(b));
	const stale = staleRuns(runs, branches);
	const lines = [`${branchesToCheck(runs).length} open merge_group branches, ${stale.length} gone.`];
	for (const r of stale) {
		if (!dryRun) await cancel(r.id);
		lines.push(`${dryRun ? 'would cancel' : 'cancelled'} run ${r.id} (${r.name}, ${r.status}) on ${r.branch}`);
	}
	console.log(lines.join('\n'));
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => `- ${l}\n`).join(''));
}

// A cancel request can leave a run whose jobs never answer it; force-cancel ends those.
async function cancel(id: number): Promise<void> {
	await gh(`/actions/runs/${id}/cancel`, { method: 'POST' });
	await new Promise((r) => setTimeout(r, 5000));
	const { status } = await json<{ status: string }>(`/actions/runs/${id}`);
	if (status !== 'completed') await gh(`/actions/runs/${id}/force-cancel`, { method: 'POST' });
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const [command, flag] = process.argv.slice(2);
	if (command === 'sweep') await sweep(flag === '--dry-run');
	else {
		console.error('usage: stale-queue-runs.ts sweep [--dry-run]');
		process.exit(1);
	}
}

// A repeated template part (a copy menu, install tabs, a code block's Copy) is explored once: one route owns each control that
// several routes show the same, the others carry its rows. Two routes show the same control only when facts that exist say so:
//
// - Old side: the original is frozen and recorded once. The control's markup print (from the layout survey) and the recorded
//   rows of every journey through it are equal, row for row. A route with no recording shares nothing.
// - New side: convert's parts manifest says which component module renders the element and with what input (its props and slot
//   content), the Markless build's closures give that module's code and what the page delegates its events to, and the
//   element's markup print and computed style at load, read on both routes, are equal.
//
// Every route still runs its per-route checks on every control; only the journeys through a carried control, and the probes,
// control parity uses and taps that follow from them, are left to its owner. A seeded sample of carried controls is explored in
// full anyway, and the run fails, naming the control, when its rows differ from the carried ones.
import { createHash } from 'node:crypto';
import type { Browser, Locator, Page } from 'playwright';
import type { SideEnv } from './browser.ts';
import type { ElementCoverage, Exploration, Journey, Run as Runs, Step, StepResult, Target } from './journeys.ts';
import type { SurveyRow } from './layout-survey.ts';
import type { Closures } from './ship-key.ts';
import type { Viewport } from './types.ts';

/** With MARKLESS_MIGRATE_PARTS_LOG set, why each control was or was not carried, on stderr: every rule here leans to checking per route, so a missing share is otherwise silent. */
export const partsLog = (line: string) => void (process.env.MARKLESS_MIGRATE_PARTS_LOG && process.stderr.write(`parts: ${line}\n`));

const sha = (text: string) => createHash('sha256').update(text).digest('base64url');

/** A control to read on a page: the signature its route's journeys give it and how they find it again. */
export interface PartTarget {
	readonly signature: string;
	readonly locate: (page: Page) => Locator;
}

/** `page|<role>|<name>|<nth>`, the signature of a control of the page's own content shown at load, as a target. A name may hold the separator; a role and a number never do. */
export function pageTarget(signature: string): Target | undefined {
	if (!signature.startsWith('page|') || signature.includes(' > ')) return undefined;
	const rest = signature.slice(5);
	const role = rest.slice(0, rest.indexOf('|'));
	const last = rest.lastIndexOf('|');
	const nth = Number(rest.slice(last + 1));
	if (!role || last <= role.length || !Number.isInteger(nth)) return undefined;
	return { role, name: rest.slice(role.length + 1, last), nth };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Reading a control on a page

const MARK = '__markless_migrate_parts__';
// How long finding a control again may take: a busy machine's slow read must not leave a control unread, and so unshared, by chance.
const LOCATE_TIMEOUT = 6_000;

/** One control as read on a page at load: its markup print, its computed style, and (on a Markless page) its element path from the page's first node. */
export interface ControlReading {
	readonly print: string;
	readonly style: string;
	readonly path: readonly number[] | null;
}

// Runs in the page. The print is the control's subtree as tags, attributes and text, with every id a reference points at
// numbered by first use (a library derives ids per page; only how they point at each other counts), and the elements outside
// it that label or describe it. The path counts element children from the nodes between Markless's page markers.
function readMarked(markName: string): ControlReading[] {
	const marked = ((globalThis as unknown as Record<string, Element[] | undefined>)[markName] ?? []) as Element[];
	const REFS = new Set(['id', 'for', 'aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage', 'headers', 'list', 'form']);
	const collapse = (text: string) => {
		let out = '';
		let space = false;
		for (const ch of text) {
			const blank = ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f';
			if (blank) space = out.length > 0;
			else {
				if (space) out += ' ';
				space = false;
				out += ch;
			}
		}
		return out;
	};
	const print = (el: Element) => {
		const numbered = new Map<string, string>();
		const ref = (value: string) =>
			value
				.split(' ')
				.filter(Boolean)
				.map((id) => numbered.get(id) ?? (numbered.set(id, `#${numbered.size}`), numbered.get(id)!))
				.join(' ');
		const parts: string[] = [];
		const walk = (node: Node) => {
			if (node.nodeType === 3) {
				const text = collapse(node.textContent ?? '');
				if (text) parts.push(text);
				return;
			}
			if (node.nodeType !== 1) return;
			const e = node as Element;
			const attrs = [...e.attributes]
				.filter((a) => !a.name.startsWith('data-markless-migrate'))
				.map((a) => `${a.name}="${REFS.has(a.name) ? ref(a.value) : a.value}"`)
				.sort();
			parts.push(`<${e.localName}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`);
			for (const child of e.childNodes) walk(child);
			parts.push(`</${e.localName}>`);
		};
		walk(el);
		for (const name of ['aria-labelledby', 'aria-describedby']) {
			for (const id of (el.getAttribute(name) ?? '').split(' ').filter(Boolean)) {
				const target = document.getElementById(id);
				if (target && !target.contains(el) && !el.contains(target)) {
					parts.push(`${name}:`);
					walk(target);
				}
			}
		}
		for (const label of 'labels' in el ? [...((el as HTMLInputElement).labels ?? [])] : []) {
			if (!label.contains(el)) {
				parts.push('label:');
				walk(label);
			}
		}
		return parts.join('');
	};
	const style = (el: Element) => {
		const s = getComputedStyle(el);
		const out: string[] = [];
		for (let i = 0; i < s.length; i++) out.push(`${s[i]}:${s.getPropertyValue(s[i]!)}`);
		// Sorted: a page lists custom properties in the order its stylesheets declare them, so the same values on two pages can come in another order.
		return out.sort().join(';');
	};
	// The nodes Markless renders a page into lie between its page-start and page-end comments.
	let start: Node | null = null;
	const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		if ((n as Comment).data === 'markless:page-start') {
			start = n;
			break;
		}
	}
	const tops: Element[] = [];
	for (let n = start?.nextSibling ?? null; n; n = n.nextSibling) {
		if (n.nodeType === 8 && (n as Comment).data === 'markless:page-end') break;
		if (n.nodeType === 1) tops.push(n as Element);
	}
	const path = (el: Element): number[] | null => {
		const out: number[] = [];
		for (let at: Element | null = el; at; at = at.parentElement) {
			const top = tops.indexOf(at);
			if (top >= 0) return [top, ...out.reverse()];
			const parent: Element | null = at.parentElement;
			if (!parent) return null;
			out.push([...parent.children].indexOf(at));
		}
		return null;
	};
	return marked.map((el) => ({ print: print(el), style: style(el), path: start ? path(el) : null }));
}

/** Each target found on the page, read at load, by signature; a target not found again is left out. */
export async function readControls(page: Page, targets: readonly PartTarget[]): Promise<Map<string, ControlReading>> {
	const out = new Map<string, ControlReading>();
	if (!targets.length) return out;
	await page.evaluate((name) => void ((globalThis as unknown as Record<string, unknown>)[name] = []), MARK);
	const located: PartTarget[] = [];
	for (const t of targets) {
		const found = t.locate(page);
		if (!(await found.count().catch(() => 0))) continue;
		const ok = await found.evaluate((el, name) => void ((globalThis as unknown as Record<string, Element[]>)[name]!.push(el)), MARK, { timeout: LOCATE_TIMEOUT }).then(
			() => true,
			() => false,
		);
		if (ok) located.push(t);
		else partsLog(`${t.signature}: not found again on the page`);
	}
	const read = await page.evaluate(readMarked, MARK);
	located.forEach((t, k) => out.set(t.signature, read[k]!));
	return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The old side: a control's markup print and its recorded rows

/** A step with its target written relative to the control it goes through: the control itself, or another by role and name. */
function relativeStep(step: Step, self: Target): unknown {
	const rel = (t: Target) => (t.role === self.role && t.name === self.name && t.nth === self.nth && !t.structure ? 'self' : t.structure ? { structure: t.structure } : `${t.role}|${t.name}`);
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(step)) out[key] = value && typeof value === 'object' && 'role' in (value as object) && 'name' in (value as object) ? rel(value as Target) : value;
	if (step.action === 'submit') out.fields = step.fields.map((f) => ({ ...f, target: rel(f.target) }));
	return out;
}

/**
 * What a row says, as two runs of one route are compared: where the page answered on screen (`regions`, `shift`) and how long
 * it took (`answeredMs`, and the spans of what showed in between) vary from run to run and are not part of it; the address
 * the step ended on is written relative to the route, so the same answer on two routes reads the same.
 */
function rowText(route: string, row: StepResult): string {
	return JSON.stringify(row, (key, value) => {
		if (key === 'regions' || key === 'answeredMs' || key === 'shift' || key === 'interimMs' || key === 'spanMs' || key === 'longestGapMs') return undefined;
		if (key === 'url' && typeof value === 'string') return value === route ? '.' : value;
		return value;
	});
}

/** One route's recording, as the original's dataset or an earlier run's observations hold it: its exploration and its old runs. */
export interface Recording {
	readonly explored: Exploration;
	readonly runs: readonly Runs[];
}

/**
 * Each control of the route's own content shown at load, by signature, with the digest of the rows of every journey through
 * it on the recorded run. A control no journey used, one a step reveals, one found by its structure, one that ends the session
 * or deletes, and one in a shared layout (shared another way) have none.
 */
export function recordedRows(route: string, recording: Recording): Map<string, string> {
	const out = new Map<string, string>();
	const { explored, runs } = recording;
	const run = runs[0];
	if (!run || explored.incomplete) return out;
	for (const e of explored.elements) {
		if (e.layout || e.shared || e.destructive) continue;
		const rows = rowsThrough(route, e, explored.journeys, run);
		if (rows) out.set(e.signature, rows);
	}
	return out;
}

/**
 * The digest of the rows of every journey through one control of the page's own content shown at load, on one run: each
 * journey's steps relative to the control, its cycle, and what each of its steps did. Undefined for a control no journey used
 * or whose journeys the run does not hold.
 */
export function rowsThrough(route: string, e: Pick<ElementCoverage, 'signature' | 'journeys'>, journeys: readonly Journey[], run: Runs): string | undefined {
	const self = pageTarget(e.signature);
	if (!self || !e.journeys?.length) return undefined;
	const index = new Map(journeys.map((j, i) => [j.name, i] as const));
	const at = e.journeys.map((name) => index.get(name));
	if (at.some((i) => i === undefined || !run[i])) return undefined;
	const rows = at.map((i) => {
		const j = journeys[i!]!;
		return JSON.stringify({ steps: j.steps.map((s) => relativeStep(s, self)), cycle: j.cycle ?? null, start: j.start ?? null, pattern: j.pattern ?? null, rows: run[i!]!.map((r) => rowText(route, r)) });
	});
	return sha(rows.join('\n'));
}

/** A recorded control's old-side identity: its markup print and the rows of every journey through it. */
export const oldIdentity = (print: string, rows: string) => sha(`${print}\n${rows}`);

/** The old-side identities of a site's controls, from the survey's prints and each route's recorded rows: route → signature → identity. */
export interface RecordedParts {
	readonly version: 1;
	readonly routes: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export const RECORDED_PARTS_VERSION = 1;

/** The identities of each surveyed route's controls that its recording holds rows for. A route with no recording has none. */
export function recordedParts(survey: readonly SurveyRow[], recording: (route: string) => Recording | undefined): RecordedParts {
	const routes: Record<string, Record<string, string>> = {};
	for (const row of survey) {
		const rec = recording(row.route);
		if (!rec || !row.prints?.length) continue;
		const rows = recordedRows(row.route, rec);
		const mine: Record<string, string> = {};
		for (const [signature, print] of row.prints) {
			const r = rows.get(signature);
			if (r) mine[signature] = oldIdentity(print, r);
		}
		if (Object.keys(mine).length) routes[row.route] = mine;
	}
	return { version: RECORDED_PARTS_VERSION, routes };
}

export function parseRecordedParts(text: string, file: string): RecordedParts {
	const parsed = JSON.parse(text) as Partial<RecordedParts>;
	if (parsed.version !== RECORDED_PARTS_VERSION || !parsed.routes || typeof parsed.routes !== 'object') throw new Error(`${file}: not a recorded parts file of version ${RECORDED_PARTS_VERSION}`);
	return parsed as RecordedParts;
}

/** Who explores each old identity: the first route, in the site's order, whose recording shows it, with its signature there. */
export function partOwners(order: readonly string[], parts: RecordedParts): Map<string, { readonly route: string; readonly signature: string }> {
	const owners = new Map<string, { route: string; signature: string }>();
	for (const route of order) for (const [signature, identity] of Object.entries(parts.routes[route] ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) if (!owners.has(identity)) owners.set(identity, { route, signature });
	return owners;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The new side: convert's parts manifest, the build's closures, and the control as read at load

/** One component instance a page renders, as convert's parts manifest records it (src/convert/parts-manifest.ts). */
export interface PartInstance {
	/** The component's module, relative to the app. */
	readonly component: string;
	/** What the instance renders from: its props and slot content as their values, ids derived per page numbered by first use. */
	readonly input: string;
	/** Its root element's path from the page's first node, counting element children. */
	readonly path: readonly number[];
	readonly tag: string;
}

export interface PartsManifest {
	readonly version: 1;
	/** Each page module's routes are keyed by the module, relative to the app. */
	readonly pages: Readonly<Record<string, readonly PartInstance[]>>;
}

export const PARTS_MANIFEST_VERSION = 1;

/** Where convert writes the manifest, in the app's .migrate folder: the build's output carries it beside .migrate/caching.json. */
export const PARTS_MANIFEST_FILE = 'parts.json';

export function parsePartsManifest(text: string, file: string): PartsManifest {
	const parsed = JSON.parse(text) as Partial<PartsManifest>;
	if (parsed.version !== PARTS_MANIFEST_VERSION || !parsed.pages || typeof parsed.pages !== 'object') throw new Error(`${file}: not a parts manifest of version ${PARTS_MANIFEST_VERSION}`);
	return parsed as PartsManifest;
}

/** A module id of the build's facts as the source file it belongs to: `virtual:markless:<kind>:<file>[:<symbol>]`, or `<file>?<query>`. */
function moduleFile(id: string): string {
	if (id.startsWith('virtual:markless:')) {
		const fields = id.split(':');
		return decodeURIComponent(fields[3] ?? '');
	}
	const q = id.indexOf('?');
	return q < 0 ? id : id.slice(0, q);
}

/** Events through which a journey's step reaches a control's code (a click, a key, typing, a hover, focus). */
const INPUT = new Set(['click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'keypress', 'input', 'change', 'submit', 'focus', 'focusin', 'blur', 'focusout', 'mouseover', 'mouseenter', 'mouseout', 'mouseleave', 'pointerover', 'pointerenter', 'pointerout', 'pointerleave', 'mousemove', 'pointermove', 'touchstart', 'touchend']);

/**
 * The code a component instance runs on a page, from the build's closures: each of the component's own action consumers by its
 * key and closure, and what the page's own input-event consumers hand events to (their closures without the page module's own
 * symbols, which the build hashes with the page's path). Undefined when the page has no bounded closures or a module no hash.
 */
export function partCode(closures: Closures, page: string, component: string): string | undefined {
	const entry = closures.routes.get(page);
	if (!entry || entry.fallback || !entry.actions) return undefined;
	const own: string[] = [];
	const delegated = new Set<string>();
	for (const a of entry.actions) {
		const module = a.key.slice('action:'.length, a.key.indexOf('#'));
		if (module === component) {
			if (!a.hash) return undefined;
			own.push(`${a.key} ${a.hash}`);
		} else if (module === page && INPUT.has(a.event)) {
			for (const [id, hash] of a.modules ?? []) {
				if (moduleFile(id) === page) continue;
				if (!hash) return undefined;
				delegated.add(`${id} ${hash}`);
			}
		}
	}
	return sha(JSON.stringify({ own: own.sort(), delegated: [...delegated].sort() }));
}

/** The instance whose root is the nearest ancestor of (or is) the element at `path`, and the element's path inside it. */
export function instanceOf(instances: readonly PartInstance[], path: readonly number[]): { readonly instance: PartInstance; readonly inside: readonly number[] } | undefined {
	let best: PartInstance | undefined;
	for (const i of instances) if (i.path.length <= path.length && i.path.every((n, k) => path[k] === n) && (!best || i.path.length > best.path.length)) best = i;
	return best ? { instance: best, inside: path.slice(best.path.length) } : undefined;
}

/** The page module a Markless page names (`script[type="@markless/core/route"]`), or undefined. */
async function pageModule(page: Page): Promise<string | undefined> {
	const text = await page.evaluate(() => document.querySelector('script[type="@markless/core/route"]')?.textContent ?? null);
	try {
		return text ? (JSON.parse(text) as { file?: string }).file : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The new side's facts of each control on one page, by signature: the component that renders it (module, code, input) and where
 * it sits inside that component, and its markup print and computed style at load. None for a control no recorded component
 * renders, or on a page the build or the manifest says nothing of.
 */
export async function newPartFacts(page: Page, targets: readonly PartTarget[], manifest: PartsManifest, closures: Closures): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	const file = await pageModule(page);
	const instances = file ? manifest.pages[file] : undefined;
	if (!file || !instances) {
		partsLog(`new: ${file ? `the parts manifest records no instances on ${file}` : 'the page names no Markless route'}`);
		return out;
	}
	const read = await readControls(page, targets);
	const roots = await page.evaluate(
		({ paths }) => {
			let start: Node | null = null;
			const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
			for (let n = walker.nextNode(); n; n = walker.nextNode())
				if ((n as Comment).data === 'markless:page-start') {
					start = n;
					break;
				}
			const tops: Element[] = [];
			for (let n = start?.nextSibling ?? null; n; n = n.nextSibling) {
				if (n.nodeType === 8 && (n as Comment).data === 'markless:page-end') break;
				if (n.nodeType === 1) tops.push(n as Element);
			}
			return paths.map((path) => {
				let at: Element | undefined = tops[path[0]!];
				for (const k of path.slice(1)) at = at?.children[k];
				return at?.localName ?? null;
			});
		},
		{ paths: instances.map((i) => [...i.path]) },
	);
	// An instance whose root is not where the manifest says, as the tag it names, is not trusted: the page was not rendered as recorded.
	const placed = instances.filter((i, k) => roots[k] === i.tag);
	for (const [signature, r] of read) {
		const at = r.path ? instanceOf(placed, r.path) : undefined;
		if (!at) {
			partsLog(`new ${file} ${signature}: no recorded component instance renders it`);
			continue;
		}
		const code = partCode(closures, file, at.instance.component);
		if (!code) {
			partsLog(`new ${file} ${signature}: the build gives no bounded code for ${at.instance.component} there`);
			continue;
		}
		out.set(signature, sha(JSON.stringify({ component: at.instance.component, code, input: at.instance.input, inside: at.inside, print: r.print, style: r.style })));
	}
	return out;
}

/** One page's new-side facts, read once a run however many routes compare with it. */
export type NewFacts = (route: string, targets: readonly PartTarget[]) => Promise<Map<string, string>>;

/** Reads each page's new-side facts once, in a session of its own. */
export function newFactsReader(browser: Browser, env: SideEnv, viewport: Viewport, manifest: PartsManifest, closures: Closures, open: (browser: Browser, env: SideEnv, route: string, viewport: Viewport) => Promise<{ readonly page: Page; close(): Promise<void> }>): NewFacts {
	const read = new Map<string, Promise<Map<string, string>>>();
	return (route, targets) => {
		const key = `${route}\u0000${targets.map((t) => t.signature).join('\u0000')}`;
		const known = read.get(key);
		if (known) return known;
		const reading = (async () => {
			const session = await open(browser, env, route, viewport);
			try {
				return await newPartFacts(session.page, targets, manifest, closures);
			} finally {
				await session.close();
			}
		})().catch((error: Error) => {
			partsLog(`new ${route}: ${error.message.split('\n')[0]}`);
			return new Map<string, string>();
		});
		read.set(key, reading);
		return reading;
	};
}

// ---------------------------------------------------------------------------------------------------------------------------
// Which controls a route carries, and which of those it explores anyway

/** A control of a route that another route explores for it: the owner and the owner's signature for it. */
export interface Carried {
	readonly owner: string;
	readonly as: string;
}

/** The default share of carried controls on routes that do not own them that are explored in full anyway. */
export const DEFAULT_AUDIT_SHARE = 0.05;

/** Whether a carried control is in the run's audit sample: a seeded draw per route and control, so every shard draws the same. */
export function audited(seed: number, route: string, signature: string, share: number): boolean {
	if (share <= 0) return false;
	if (share >= 1) return true;
	const draw = createHash('sha256').update(`${seed}\u0000${route}\u0000${signature}`).digest().readUInt32BE(0) / 2 ** 32;
	return draw < share;
}

/**
 * The controls of `route` another route explores for it: same old identity (the recording's), and the same new-side facts on
 * this route and on the owner. Each comes with whether the audit explores it here anyway.
 */
export async function carriedControls(route: string, parts: RecordedParts, owners: ReadonlyMap<string, { readonly route: string; readonly signature: string }>, newFacts: NewFacts, target: (signature: string) => PartTarget): Promise<Map<string, Carried>> {
	const out = new Map<string, Carried>();
	const mine = parts.routes[route] ?? {};
	const foreign = Object.entries(mine).flatMap(([signature, identity]) => {
		const owner = owners.get(identity);
		return owner && owner.route !== route ? [{ signature, owner }] : [];
	});
	if (!foreign.length) return out;
	const here = await newFacts(route, foreign.map((f) => target(f.signature)));
	const byOwner = new Map<string, { signature: string; as: string }[]>();
	for (const f of foreign) byOwner.set(f.owner.route, [...(byOwner.get(f.owner.route) ?? []), { signature: f.signature, as: f.owner.signature }]);
	for (const [owner, list] of byOwner) {
		const theirs = await newFacts(owner, list.map((l) => target(l.as)));
		for (const { signature, as } of list) {
			const a = here.get(signature);
			const b = theirs.get(as);
			if (a && a === b) out.set(signature, { owner, as });
			else partsLog(`${route} ${signature}: ${!a ? 'no new-side facts here' : !b ? `no new-side facts on ${owner}` : `new-side facts differ from ${owner}'s`}`);
		}
	}
	return out;
}

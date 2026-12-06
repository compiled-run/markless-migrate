// A control of the page's own content is the same work on two routes when, on both sides, its markup, the code that answers it
// and the state it starts from are the same: it is then explored and replayed on one route, and the others carry that result.
// Each side's facts are read from what that side gives to read. The old side: the control's markup, every handler that can
// answer it (framework props and listeners, on it and its ancestors) by its source and what its closures hold, and the props,
// hook state and context of the components above it. The new side: the control's markup, the closures of the route's input-event consumers in the
// Markless build (each module's code hash), and the page's served state. A fact that cannot be read leaves the control to its
// own route: when in doubt, it is not shared.
import type { Browser, CDPSession, Page } from 'playwright';
import type { Closures } from './ship-key.ts';
import type { SideEnv } from './browser.ts';
import type { Viewport } from './types.ts';
import type { SurveyRow } from './layout-survey.ts';
import { createHash } from 'node:crypto';

/** A control to identify, by the signature its route's journeys give it and how they find it again. */
export interface IdentityTarget {
	readonly signature: string;
	readonly locate: (page: Page) => import('playwright').Locator;
}

/** Events through which a journey's step reaches a control's code (a click, a key, typing, a hover, focus). */
export const INPUT_EVENTS = ['click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'keypress', 'input', 'change', 'submit', 'focus', 'focusin', 'blur', 'focusout', 'mouseover', 'mouseenter', 'mouseout', 'mouseleave', 'pointerover', 'pointerenter', 'pointerout', 'pointerleave', 'mousemove', 'pointermove', 'touchstart', 'touchend'] as const;
const INPUT = new Set<string>(INPUT_EVENTS);

const MARK = '__markless_migrate_identity__';

// Runs in the page: each marked control's markup print, its chain of ancestors (as indexes into one list of distinct nodes, the
// window last), the state the components above it hold, and the events each node of the chain answers in its markup.
function pageFacts(markName: string): { prints: string[]; chains: number[][]; nodes: number; state: (string | null)[]; inline: string[][][]; page: string } {
	const marked = ((globalThis as unknown as Record<string, Element[] | undefined>)[markName] ?? []) as Element[];
	const fnv = (text: string) => {
		let h1 = 0x811c9dc5;
		let h2 = 0x01000193;
		let h3 = 0x2545f491;
		let h4 = 0x9e3779b9;
		for (let i = 0; i < text.length; i++) {
			const c = text.charCodeAt(i);
			h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
			h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
			h3 = Math.imul(h3 ^ c, 0x27d4eb2d) >>> 0;
			h4 = Math.imul(h4 ^ c, 0x165667b1) >>> 0;
		}
		return `${text.length}:${h1.toString(16)}${h2.toString(16)}${h3.toString(16)}${h4.toString(16)}`;
	};
	const strip = (html: string) => html.replace(/ data-markless-migrate-[\w-]+(="[^"]*")?/g, '').replace(/\s+/g, ' ');
	const openTag = (e: Element) => `<${e.localName}${[...e.attributes].filter((a) => !a.name.startsWith('data-markless-migrate')).map((a) => ` ${a.name}="${a.value}"`).join('')}>`;
	// The control's markup, the opening tags of the four elements around it, and what labels, names or describes it.
	const print = (el: Element) => {
		const parts = [strip(el.outerHTML)];
		for (let at = el.parentElement, n = 0; at && at !== document.body && n < 4; at = at.parentElement, n++) parts.push(openTag(at));
		for (const id of `${el.getAttribute('aria-labelledby') ?? ''} ${el.getAttribute('aria-controls') ?? ''} ${el.getAttribute('aria-describedby') ?? ''}`.split(/\s+/).filter(Boolean)) {
			const target = document.getElementById(id);
			if (target && !target.contains(el)) parts.push(strip(target.outerHTML));
		}
		const labels = 'labels' in el ? [...((el as HTMLInputElement).labels ?? [])] : [];
		for (const label of labels) if (!label.contains(el)) parts.push(strip(label.outerHTML));
		// Ids a library derives per page are numbered by first use: only how they point at each other counts.
		const numbered = new Map<string, string>();
		return fnv(parts.join('\n').replace(/\b(react-aria|radix-|base-ui-|headlessui-|mm-[0-9a-f]+-|_r_|«|:r)[\w:«»-]*/gi, (id) => numbered.get(id) ?? (numbered.set(id, `#id${numbered.size}`), numbered.get(id)!)));
	};
	const nodes: (Node | Window)[] = [];
	const at = new Map<Node | Window, number>();
	const index = (n: Node | Window) => at.get(n) ?? (at.set(n, nodes.length), nodes.push(n), nodes.length - 1);
	const chains = marked.map((el) => {
		const chain: number[] = [];
		for (let n: Node | null = el; n; n = n.parentNode) chain.push(index(n));
		chain.push(index(window));
		return chain;
	});
	(globalThis as unknown as Record<string, unknown>)[`${markName}nodes`] = nodes;
	// A value as data, at most three levels down: a function by its source, an element by its tag, a React element by its type.
	const seen = new WeakSet<object>();
	const data = (v: unknown, depth: number): unknown => {
		if (typeof v === 'function') return `fn ${fnv(String(v))}`;
		if (v === null || typeof v !== 'object') return typeof v === 'bigint' || typeof v === 'symbol' ? String(v) : v;
		if (v instanceof Node) return `node ${(v as Element).localName ?? v.nodeName}`;
		if (seen.has(v)) return 'cycle';
		seen.add(v);
		if (depth <= 0) return 'deep';
		const record = v as Record<string, unknown>;
		if ('$$typeof' in record) {
			const type = record.type as { name?: string; displayName?: string } | string | undefined;
			return { element: typeof type === 'string' ? type : (type?.displayName ?? type?.name ?? '?'), props: data(record.props, depth - 1) };
		}
		if (Array.isArray(v)) return v.slice(0, 50).map((x) => data(x, depth - 1));
		const out: Record<string, unknown> = {};
		for (const key of Object.keys(record).slice(0, 50)) if (key !== '_owner' && key !== '_store') out[key] = data(record[key], depth - 1);
		return out;
	};
	const reactKey = (el: object, prefix: string) => Object.keys(el).find((k) => k.startsWith(prefix));
	// The state a React control starts from: the props, hook state and context values of the components above it, up to four of them.
	const state = marked.map((el) => {
		const key = reactKey(el, '__reactFiber$');
		if (!key) return null;
		type Fiber = { type?: unknown; memoizedProps?: unknown; memoizedState?: unknown; dependencies?: { firstContext?: unknown } | null; return?: Fiber | null };
		const parts: unknown[] = [];
		let components = 0;
		for (let f = (el as unknown as Record<string, Fiber>)[key] as Fiber | null | undefined; f && components < 4; f = f.return) {
			if (typeof f.type === 'string' || f.type == null) continue;
			components++;
			const hooks: unknown[] = [];
			for (let h = f.memoizedState as { memoizedState?: unknown; next?: unknown } | null | undefined, n = 0; h && typeof h === 'object' && n < 30; h = h.next as typeof h, n++) hooks.push(data('memoizedState' in h ? h.memoizedState : h, 2));
			const contexts: unknown[] = [];
			for (let c = f.dependencies?.firstContext as { memoizedValue?: unknown; next?: unknown } | null | undefined, n = 0; c && typeof c === 'object' && n < 20; c = c.next as typeof c, n++) contexts.push(data(c.memoizedValue, 2));
			parts.push({ type: typeof f.type === 'function' ? `fn ${fnv(String(f.type))}` : data(f.type, 1), props: data(f.memoizedProps, 3), hooks, contexts });
		}
		return fnv(JSON.stringify(parts));
	});
	// The events each node of a chain answers by a handler written in its markup (an on* attribute): such a handler keeps no state
	// of its own, but it may read anything on the page, so the page's whole markup is the state it starts from.
	const inline = chains.map((chain) => chain.map((i) => (nodes[i] instanceof Element ? [...(nodes[i] as Element).attributes].filter((a) => a.name.startsWith('on')).map((a) => a.name.slice(2)) : [])));
	return { prints: marked.map(print), chains, nodes: nodes.length, state, inline, page: fnv(strip(document.body?.outerHTML ?? '')) };
}

// How long finding a control again may take: a busy machine's slow read must not leave a control unidentified, and so unshared, by chance.
const LOCATE_TIMEOUT = 6_000;

/** With MARKLESS_MIGRATE_IDENTITY_LOG set, why each control was or was not found the same, on stderr: every decision here leans to checking per route, so a missing share is otherwise silent. */
export const identityLog = (line: string) => void (process.env.MARKLESS_MIGRATE_IDENTITY_LOG && process.stderr.write(`identity: ${line}\n`));

/** Marks each target found on the page, in order, for pageFacts to read; the targets found. */
async function mark(page: Page, targets: readonly IdentityTarget[]): Promise<IdentityTarget[]> {
	const located: IdentityTarget[] = [];
	await page.evaluate((name) => void ((globalThis as unknown as Record<string, unknown>)[name] = []), MARK);
	for (const t of targets) {
		const found = t.locate(page);
		if (!(await found.count().catch(() => 0))) continue;
		const ok = await found.evaluate((el, name) => void ((globalThis as unknown as Record<string, Element[]>)[name]!.push(el)), MARK, { timeout: LOCATE_TIMEOUT }).then(
			() => true,
			() => false,
		);
		if (ok) located.push(t);
		else identityLog(`${t.signature}: not found again on the page`);
	}
	return located;
}

const sha = (text: string) => createHash('sha256').update(text).digest('base64url');

type Remote = { readonly type: string; readonly subtype?: string; readonly value?: unknown; readonly unserializableValue?: string; readonly description?: string; readonly objectId?: string };

// How much of a handler's closure is read before it counts as unreadable: a closure past these is not shared.
const CLOSURE_READS = 3000;
const CLOSURE_DEPTH = 12;
const CLOSURE_KEYS = 200;

/**
 * What a handler starts from, as data: its source and the variables its closures hold (V8's [[Scopes]]), each value read down to
 * primitives, a function by its source and its own closures, a DOM node by its description. A module namespace's exports are
 * read by name and source, not followed. Undefined when the closure is larger than check reads: it is then not shared.
 */
async function closureOf(cdp: CDPSession, fn: Remote, reads: { left: number }): Promise<string | undefined> {
	// Each object and function read is numbered on first sight (a WeakMap in the page, which leaves the object as it is), so a
	// closure that holds itself, or two that hold the same value, is read once and pointed at after.
	const seen = new Map<number, number>();
	const identity = async (objectId: string) => {
		const id = await cdp.send('Runtime.callFunctionOn', { objectId, functionDeclaration: 'function () { const g = globalThis; const ids = (g.__markless_migrate_identity_ids__ ??= new WeakMap()); if (!ids.has(this)) ids.set(this, (g.__markless_migrate_identity_next__ = (g.__markless_migrate_identity_next__ ?? 0) + 1)); return ids.get(this); }', returnByValue: true });
		return id.result.value as number;
	};
	const value = async (v: Remote | undefined, depth: number): Promise<unknown> => {
		if (!v) return 'none';
		if (v.type !== 'object' && v.type !== 'function') return v.type === 'string' ? `s ${sha(String(v.value))}` : `${v.type} ${v.unserializableValue ?? JSON.stringify(v.value)}`;
		if (v.subtype === 'null') return null;
		if (v.subtype === 'node') return `node ${v.description}`;
		if (depth > CLOSURE_DEPTH || !v.objectId || (reads.left -= 2) < 0) throw new Error('closure too large');
		const id = await identity(v.objectId);
		const known = seen.get(id);
		if (known !== undefined) return `ref ${known}`;
		seen.set(id, seen.size);
		if (v.type === 'function') return { fn: sha(v.description ?? ''), scopes: await scopes(v.objectId, depth + 1) };
		const { result, internalProperties } = await cdp.send('Runtime.getProperties', { objectId: v.objectId, ownProperties: true, generatePreview: false });
		// A module namespace (an import) is read by its exports' names and kinds, not followed: the module's code is what both routes load.
		const module = v.description === 'Module';
		if (!module && result.length > CLOSURE_KEYS) throw new Error('closure too large');
		const out: Record<string, unknown> = {};
		for (const p of result) {
			if (p.get || p.set) out[p.name] = `accessor ${sha(p.get?.description ?? '')} ${sha(p.set?.description ?? '')}`;
			else out[p.name] = module ? shallow(p.value as Remote | undefined) : await value(p.value as Remote | undefined, depth + 1);
		}
		for (const p of internalProperties ?? []) if (p.name === '[[PrimitiveValue]]' || p.name === '[[TargetFunction]]' || p.name === '[[BoundArgs]]' || p.name === '[[BoundThis]]') out[p.name] = await value(p.value as Remote | undefined, depth + 1);
		return { [v.subtype ?? v.description ?? 'object']: out };
	};
	const shallow = (v: Remote | undefined): unknown => (!v ? 'none' : v.type === 'function' ? `fn ${sha(v.description ?? '')}` : v.type === 'object' ? `object ${v.subtype ?? v.description}` : v.type === 'string' ? `s ${sha(String(v.value))}` : `${v.type} ${v.unserializableValue ?? JSON.stringify(v.value)}`);
	const scopes = async (objectId: string, depth: number): Promise<unknown> => {
		if (--reads.left < 0) throw new Error('closure too large');
		const { internalProperties } = await cdp.send('Runtime.getProperties', { objectId, ownProperties: false });
		const list = internalProperties?.find((p) => p.name === '[[Scopes]]')?.value?.objectId;
		const bound = internalProperties?.filter((p) => p.name === '[[TargetFunction]]' || p.name === '[[BoundArgs]]' || p.name === '[[BoundThis]]') ?? [];
		const out: unknown[] = [];
		for (const p of bound) out.push({ [p.name]: await value(p.value as Remote | undefined, depth) });
		if (!list) return out;
		const { result } = await cdp.send('Runtime.getProperties', { objectId: list, ownProperties: true });
		for (const scope of result) {
			const kind = scope.value?.description ?? '';
			// The window's own properties are not read (check reads a page's globals nowhere else either); a closure's variables and the page's top-level bindings are.
			if (!scope.value?.objectId || kind.startsWith('Global')) continue;
			if (--reads.left < 0) throw new Error('closure too large');
			const vars = await cdp.send('Runtime.getProperties', { objectId: scope.value.objectId, ownProperties: true });
			// A scope of hundreds of variables is a bundled library's module (React DOM's, whose dispatcher answers every control): read by
			// its variables' names, primitive values and functions' sources. What it dispatches to, the component's props, its handler's
			// closure and the state of the components above it, is read in full.
			const library = vars.result.length > CLOSURE_KEYS;
			const held: Record<string, unknown> = {};
			for (const v of vars.result) held[v.name] = library ? shallow(v.value as Remote | undefined) : await value(v.value as Remote | undefined, depth);
			out.push({ [kind.split(' ')[0]!]: held });
		}
		return out;
	};
	try {
		return sha(JSON.stringify(await value(fn, 0)));
	} catch {
		return undefined;
	}
}

interface NodeHandlers {
	/** Listeners of input events: type, phase, and the handler with its closure (undefined: unreadable). */
	readonly listeners: readonly { readonly type: string; readonly capture: boolean; readonly handler: string | undefined }[];
	/** Framework handler props (React's onClick, Vue's invokers) with their closures (undefined: unreadable). */
	readonly props: readonly { readonly name: string; readonly handler: string | undefined }[];
}

/** Each node's handlers: its input-event listeners and its framework handler props, each read with its closure; undefined when the node cannot be read. */
async function handlersOf(cdp: CDPSession, markName: string, count: number, inline: (node: number, type: string) => boolean, order: readonly number[], read: (node: number, handlers?: NodeHandlers | null) => boolean): Promise<(NodeHandlers | undefined)[]> {
	// The page's own scripts: each has an address (its file's, or the document's for an inline script) and runs in the page's own
	// world. The checker's init scripts and evaluated code have none, and Playwright's run in a world of their own; the listeners
	// they add come and go as the checker works, so they are left out.
	const own = new Set<string>();
	const parsed = (e: { scriptId: string; url: string; executionContextAuxData?: { isDefault?: boolean } }) => void (e.url && e.executionContextAuxData?.isDefault !== false && own.add(e.scriptId));
	cdp.on('Debugger.scriptParsed', parsed);
	await cdp.send('Debugger.enable');
	await cdp.send('Debugger.disable').catch(() => {});
	cdp.off('Debugger.scriptParsed', parsed);
	const list = await cdp.send('Runtime.evaluate', { expression: `globalThis[${JSON.stringify(`${markName}nodes`)}]`, objectGroup: 'mm-identity' });
	const arrayId = list.result.objectId;
	if (!arrayId) return Array.from({ length: count }, () => undefined);
	const { result } = await cdp.send('Runtime.getProperties', { objectId: arrayId, ownProperties: true });
	const ids = new Map(result.filter((p) => /^\d+$/.test(p.name) && p.value?.objectId).map((p) => [Number(p.name), p.value!.objectId!]));
	const out: (NodeHandlers | undefined)[] = new Array(count);
	for (const i of order) {
		if (!read(i)) continue;
		const objectId = ids.get(i);
		const found = objectId ? await cdp.send('DOMDebugger.getEventListeners', { objectId, depth: 0 }).catch(() => undefined) : undefined;
		if (!objectId || !found) {
			out[i] = undefined;
			read(i, null);
			continue;
		}
		const listeners: NodeHandlers['listeners'][number][] = [];
		for (const l of found.listeners.filter((x) => INPUT.has(x.type) && own.has(x.scriptId))) {
			const source = l.handler?.description;
			// A handler written in the markup is in the print, and its scope is the page, read as the page's markup.
			const handler = !source ? undefined : inline(i, l.type) ? `inline ${sha(source)}` : await closureOf(cdp, l.handler as Remote, { left: CLOSURE_READS });
			listeners.push({ type: l.type, capture: l.useCapture, handler });
		}
		const bag = await cdp
			.send('Runtime.callFunctionOn', {
				objectId,
				functionDeclaration: `function () { const out = []; for (const key of Object.keys(this)) { const bag = this[key]; if (key.startsWith('__reactProps$') && bag) for (const name of Object.keys(bag).sort()) if (/^on[A-Z]/.test(name) && typeof bag[name] === 'function') out.push([name, bag[name]]); if (key === '_vei' && bag) for (const name of Object.keys(bag).sort()) out.push(['vue ' + name, bag[name] && bag[name].value]); } return out; }`,
				objectGroup: 'mm-identity',
			})
			.catch(() => undefined);
		const props: NodeHandlers['props'][number][] = [];
		if (bag?.result.objectId) {
			const pairs = await cdp.send('Runtime.getProperties', { objectId: bag.result.objectId, ownProperties: true });
			for (const pair of pairs.result.filter((p) => /^\d+$/.test(p.name) && p.value?.objectId)) {
				const items = await cdp.send('Runtime.getProperties', { objectId: pair.value!.objectId!, ownProperties: true });
				const name = items.result.find((p) => p.name === '0')?.value?.value as string;
				const fn = items.result.find((p) => p.name === '1')?.value as Remote | undefined;
				props.push({ name, handler: fn?.type === 'function' ? await closureOf(cdp, fn, { left: CLOSURE_READS }) : undefined });
			}
		}
		out[i] = { listeners, props };
		read(i, out[i]);
	}
	await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'mm-identity' }).catch(() => {});
	return out;
}

/**
 * The old side's identity of each control the page shows now, by signature: its markup, the handlers that can answer it (on it and
 * its ancestors, listeners and framework props) each with what its closures hold, and the state of the components above it,
 * hashed. A control is left out (no identity) when a handler or its closure cannot be read.
 */
export async function oldIdentities(page: Page, targets: readonly IdentityTarget[]): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	if (!targets.length) return out;
	const located = await mark(page, targets);
	const facts = await page.evaluate(pageFacts, MARK);
	const inlineAt = new Map<number, readonly string[]>();
	facts.chains.forEach((chain, k) => chain.forEach((node, depth) => inlineAt.set(node, facts.inline[k]![depth]!)));
	const cdp = await page.context().newCDPSession(page);
	try {
		// The nodes most controls pass through first (the window, the document, the body): one whose handlers cannot be read leaves every
		// control below it to its own route, and the nodes only those controls pass through are not read.
		const through = new Map<number, number[]>();
		facts.chains.forEach((chain, k) => chain.forEach((node) => through.set(node, [...(through.get(node) ?? []), k])));
		const order = [...through.keys()].sort((a, b) => through.get(b)!.length - through.get(a)!.length || a - b);
		const dead = new Set<number>();
		const unreadable = (h: NodeHandlers | undefined) => !h || h.listeners.some((l) => !l.handler) || h.props.some((p) => !p.handler);
		const handlers = await handlersOf(cdp, MARK, facts.nodes, (node, type) => inlineAt.get(node)?.includes(type) ?? false, order, (node, read) => {
			if (read === undefined) return through.get(node)!.some((k) => !dead.has(k));
			if (read === null || unreadable(read)) for (const k of through.get(node)!) dead.add(k);
			return true;
		});
		located.forEach((t, k) => {
			const chain = facts.chains[k]!;
			const heard = chain.map((i) => handlers[i]);
			if (dead.has(k) || heard.some(unreadable)) {
				identityLog(`old ${t.signature}: a handler on it or above it cannot be read (${chain.map((node, depth) => (heard[depth] === undefined ? `node ${depth} unread` : unreadable(heard[depth]) ? `node ${depth}: ${[...heard[depth]!.listeners.filter((l) => !l.handler).map((l) => l.type), ...heard[depth]!.props.filter((p) => !p.handler).map((p) => p.name)].join(',')}` : '')).filter(Boolean).join('; ')})`);
				return;
			}
			const code = chain.flatMap((_, depth) => [...heard[depth]!.listeners.map((l) => `${depth} ${l.type} ${l.capture ? 'capture' : 'bubble'} ${l.handler}`).sort(), ...heard[depth]!.props.map((p) => `${depth} ${p.name} ${p.handler}`)]);
			const inline = chain.some((_, depth) => heard[depth]!.listeners.some((l) => l.handler!.startsWith('inline ')));
			const state = { components: facts.state[k], ...(inline ? { page: facts.page } : {}) };
			out.set(t.signature, sha(JSON.stringify({ signature: t.signature, print: facts.prints[k], code, state })));
			identityLog(`old ${t.signature}: print ${facts.prints[k]}, code ${sha(JSON.stringify(code)).slice(0, 8)} (${code.length} handlers), state ${sha(JSON.stringify(state)).slice(0, 8)}`);
		});
	} finally {
		await cdp.detach().catch(() => {});
	}
	return out;
}

/** The new side's facts of each control on one route, by signature: its markup, the code its input events can run and the page's state, hashed; none for a control check cannot find or a page that gives no build facts. */
export async function newIdentities(page: Page, targets: readonly IdentityTarget[], closures: Closures | undefined): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	if (!closures || !targets.length) return out;
	const served = await page.evaluate(() => ({
		route: document.querySelector('script[type="@markless/core/route"]')?.textContent ?? null,
		state: document.querySelector('script[type="markless/state"]')?.textContent ?? '',
	}));
	let file: string | undefined;
	try {
		file = served.route ? (JSON.parse(served.route) as { file?: string }).file : undefined;
	} catch {}
	const entry = file ? closures.routes.get(file) : undefined;
	if (!entry || entry.fallback || !entry.actions) {
		identityLog(`new: ${file ? `${file} has no bounded closures in the build's facts` : 'the page names no Markless route'}`);
		return out;
	}
	const actions = entry.actions.filter((a) => INPUT.has(a.event));
	if (actions.some((a) => !a.hash)) return out;
	const code = actions.map((a) => `${a.key} ${a.hash}`).sort();
	const located = await mark(page, targets);
	const facts = await page.evaluate(pageFacts, MARK);
	located.forEach((t, k) => out.set(t.signature, sha(JSON.stringify({ signature: t.signature, print: facts.prints[k], code, state: sha(served.state) }))));
	return out;
}

/** The route that explores each control identity: the first of the survey's routes that shows it. */
export function identityOwners(rows: readonly SurveyRow[]): Map<string, string> {
	const owners = new Map<string, string>();
	for (const row of rows) for (const [, identity] of row.same ?? []) if (!owners.has(identity)) owners.set(identity, row.route);
	return owners;
}

/** One page's new-side facts, read once a run however many routes compare with it. */
export type NewFacts = (route: string, targets: readonly IdentityTarget[]) => Promise<Map<string, string>>;

/** Opens a route on the new side and reads its controls' facts. */
export function newFactsReader(browser: Browser, env: SideEnv, viewport: Viewport, closures: Closures | undefined, open: (browser: Browser, env: SideEnv, route: string, viewport: Viewport) => Promise<{ readonly page: Page; close(): Promise<void> }>): NewFacts {
	const read = new Map<string, Promise<Map<string, string>>>();
	return (route, targets) => {
		const key = `${route}\u0000${targets.map((t) => t.signature).join('\u0000')}`;
		const known = read.get(key);
		if (known) return known;
		const reading = (async () => {
			if (!closures) return new Map<string, string>();
			const session = await open(browser, env, route, viewport);
			try {
				return await newIdentities(session.page, targets, closures);
			} finally {
				await session.close();
			}
		})().catch((error: Error) => {
			identityLog(`new ${route}: ${error.message.split('\n')[0]}`);
			return new Map<string, string>();
		});
		read.set(key, reading);
		return reading;
	};
}

/**
 * Which of a route's controls another route explores: those whose old identity another route owns, where the new side's facts
 * on this route and on that owner are the same.
 */
export async function sharedControls(route: string, row: { readonly same?: readonly (readonly [string, string])[] } | undefined, rowOf: (route: string) => { readonly same?: readonly (readonly [string, string])[] } | undefined, owners: ReadonlyMap<string, string>, newFacts: NewFacts, target: (signature: string) => IdentityTarget): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	const foreign = (row?.same ?? []).filter(([, identity]) => owners.get(identity) !== undefined && owners.get(identity) !== route);
	if (!foreign.length) return out;
	const byOwner = new Map<string, string[]>();
	for (const [signature, identity] of foreign) byOwner.set(owners.get(identity)!, [...(byOwner.get(owners.get(identity)!) ?? []), signature]);
	const mine = await newFacts(route, (row?.same ?? []).map(([signature]) => target(signature)));
	for (const [owner, signatures] of byOwner) {
		const theirs = await newFacts(owner, (rowOf(owner)?.same ?? []).map(([signature]) => target(signature)));
		for (const signature of signatures) {
			const here = mine.get(signature);
			if (here && here === theirs.get(signature)) out.set(signature, owner);
			else identityLog(`${route} ${signature}: ${!here ? 'no new-side facts here' : !theirs.get(signature) ? `no new-side facts on ${owner}` : `new-side facts differ from ${owner}'s`}`);
		}
	}
	return out;
}

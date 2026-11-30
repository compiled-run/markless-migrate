// Every function here runs in the page: each is serialized on its own, so none may reach anything outside its body.

export const MARK = 'data-markless-migrate-record';

export type ControlKind = 'button' | 'grab' | 'range' | 'toggle' | 'text' | 'select' | 'link';

export interface FoundControl {
	readonly id: string;
	readonly kind: ControlKind;
	readonly role: string;
	readonly name: string;
	readonly cursor: string;
	readonly focusable: boolean;
	readonly href?: string;
	readonly samePage?: boolean;
}

export interface Rect {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/** The controls inside the `index`-th match of `scope`, outside every `leave` region, each tagged with MARK for finding again. */
export function findControls({ scope, index, leave, mark, prefix }: { scope: string; index: number; leave: readonly string[]; mark: string; prefix: string }): FoundControl[] {
	const root = document.querySelectorAll(scope)[index];
	if (!root) return [];
	const handlers = (globalThis as { __markless_migrate_handlers__?: WeakSet<Element> }).__markless_migrate_handlers__;
	const semantic = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [contenteditable=""], [contenteditable="true"], [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="slider"], [role="spinbutton"], [role="combobox"], [role="textbox"], [role="searchbox"]';
	const left = (el: Element) => leave.some((l) => el.closest(l));
	const visible = (el: Element) => el.checkVisibility({ visibilityProperty: true, opacityProperty: false }) && el.getClientRects().length > 0;
	const disabled = (el: Element) => (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
	const grabby = (el: Element) => /grab|move|resize/.test(getComputedStyle(el).cursor);
	const picked = new Set<Element>();
	for (const el of root.querySelectorAll(semantic)) if (!left(el) && visible(el) && !disabled(el)) picked.add(el);
	for (const el of root.querySelectorAll('*')) {
		// A wrapper that listens for its controls' events (a keypad's keydown) is not a control of its own.
		if (picked.has(el) || left(el) || !visible(el) || el.closest(semantic) || el.querySelector(semantic)) continue;
		const tabbable = el.hasAttribute('tabindex') && (el as HTMLElement).tabIndex >= 0;
		if (tabbable || handlers?.has(el) || (grabby(el) && !(el.parentElement && grabby(el.parentElement) && el.parentElement !== root))) picked.add(el);
	}
	// A control inside another picked one (an icon with its own handler inside a button) is that control.
	const outer = [...picked].filter((el) => ![...picked].some((o) => o !== el && o.contains(el) && o.matches(semantic)));
	const label = (el: Element): string => {
		const by = el.getAttribute('aria-labelledby');
		const own = el.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '');
		const labels = (el as HTMLInputElement).labels ? [...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent ?? '').join(' ') : '';
		const text = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement ? '' : (el.textContent ?? '');
		const alt = el.querySelector('img[alt]')?.getAttribute('alt') ?? '';
		return (own || labels || text || el.getAttribute('title') || alt || (el as HTMLInputElement).placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 80);
	};
	const roleOf = (el: Element) => {
		const role = el.getAttribute('role');
		if (role) return role;
		if (el instanceof HTMLInputElement) return el.type === 'range' ? 'slider' : el.type === 'checkbox' ? 'checkbox' : el.type === 'radio' ? 'radio' : /^(button|submit|reset)$/.test(el.type) ? 'button' : 'textbox';
		return { button: 'button', a: 'link', select: 'combobox', textarea: 'textbox', summary: 'button' }[el.localName] ?? el.localName;
	};
	return outer.map((el, i) => {
		const id = `${prefix}c${i + 1}`;
		el.setAttribute(mark, id);
		const role = roleOf(el);
		const cursor = getComputedStyle(el).cursor;
		const href = el.getAttribute('href') ?? undefined;
		const kind: ControlKind =
			role === 'slider' || role === 'spinbutton' ? 'range'
			: role === 'checkbox' || role === 'radio' || role === 'switch' || role === 'tab' || role === 'option' || role.startsWith('menuitem') ? 'toggle'
			: role === 'textbox' || role === 'searchbox' || el.hasAttribute('contenteditable') ? 'text'
			: el instanceof HTMLSelectElement || role === 'combobox' ? 'select'
			: role === 'link' ? 'link'
			: /grab|move|resize/.test(cursor) ? 'grab'
			: 'button';
		const samePage = href === undefined ? undefined : href.startsWith('#') || /^javascript:/i.test(href);
		return { id, kind, role, name: label(el), cursor, focusable: (el as HTMLElement).tabIndex >= 0, ...(href !== undefined ? { href, samePage } : {}) };
	});
}

/** Starts watching the scope: which elements had their text change, so a change that is only text is told from one in the picture. */
export function watchScope({ scope, index }: { scope: string; index: number }): void {
	type W = { observer: MutationObserver; texts: Set<Element>; nodes: number };
	const g = globalThis as { __mmRecordWatch?: W };
	g.__mmRecordWatch?.observer.disconnect();
	const root = document.querySelectorAll(scope)[index];
	const w: W = { observer: new MutationObserver((records) => {
		for (const r of records) {
			w.nodes++;
			const text = r.type === 'characterData' || (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every((n) => n.nodeType === Node.TEXT_NODE));
			const el = r.target instanceof Element ? r.target : r.target.parentElement;
			if (text && el) w.texts.add(el);
		}
	}), texts: new Set(), nodes: 0 };
	if (root) w.observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
	g.__mmRecordWatch = w;
}

/** The scope's text, read as lines, and where (relative to the scope) each element whose text changed since watchScope sits. */
export function readScope({ scope, index }: { scope: string; index: number }): { lines: string[]; textBoxes: Rect[]; mutations: number; url: string } {
	const g = globalThis as { __mmRecordWatch?: { observer: MutationObserver; texts: Set<Element>; nodes: number } };
	const root = document.querySelectorAll(scope)[index] as HTMLElement | undefined;
	const at = root?.getBoundingClientRect();
	const w = g.__mmRecordWatch;
	if (w) for (const r of w.observer.takeRecords()) w.nodes++;
	const textBoxes = at ? [...(w?.texts ?? [])].filter((el) => el.isConnected).map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.x - at.x, y: r.y - at.y, width: r.width, height: r.height })) : [];
	const fields = root ? [...root.querySelectorAll('input, select, textarea')].map((el) => `${(el as HTMLInputElement).name || el.getAttribute('aria-label') || el.localName}=${(el as HTMLInputElement).value}`) : [];
	return { lines: [...(root?.innerText ?? '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean), ...fields.map((f) => `[${f}]`)], textBoxes, mutations: w?.nodes ?? 0, url: location.href };
}

/** Installed before the page's own scripts: every sound the page starts, by the file it came from. */
export function hookSounds(): void {
	const g = globalThis as unknown as { __mmRecordSounds?: { at: number; file: string }[] };
	if (g.__mmRecordSounds) return;
	const played: { at: number; file: string }[] = (g.__mmRecordSounds = []);
	const bufferFiles = new WeakMap<object, string>();
	const decoded = new WeakMap<object, string>();
	const shortName = (url: string) => {
		try {
			return new URL(url, location.href).pathname;
		} catch {
			return url;
		}
	};
	const arrayBuffer = Response.prototype.arrayBuffer;
	Response.prototype.arrayBuffer = async function (this: Response) {
		const buffer = await arrayBuffer.call(this);
		if (this.url) bufferFiles.set(buffer, shortName(this.url));
		return buffer;
	};
	const Base = (globalThis as unknown as { BaseAudioContext?: typeof BaseAudioContext }).BaseAudioContext;
	if (Base) {
		const decode = Base.prototype.decodeAudioData;
		Base.prototype.decodeAudioData = function (this: BaseAudioContext, data: ArrayBuffer, ...rest: unknown[]) {
			const file = bufferFiles.get(data);
			const out = (decode as (...a: unknown[]) => Promise<AudioBuffer>).call(this, data, ...rest);
			void out.then((b) => file && decoded.set(b, file)).catch(() => {});
			return out;
		} as typeof decode;
		const start = AudioBufferSourceNode.prototype.start;
		AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: unknown[]) {
			played.push({ at: performance.now(), file: (this.buffer && decoded.get(this.buffer)) || 'a sound with no file' });
			return (start as (...a: unknown[]) => void).apply(this, args);
		} as typeof start;
	}
	const play = HTMLMediaElement.prototype.play;
	HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
		played.push({ at: performance.now(), file: shortName(this.currentSrc || this.src) });
		return play.call(this);
	};
}

export function soundsSoFar(): number {
	return (globalThis as unknown as { __mmRecordSounds?: unknown[] }).__mmRecordSounds?.length ?? 0;
}

export function soundsSince(from: number): string[] {
	return ((globalThis as unknown as { __mmRecordSounds?: { file: string }[] }).__mmRecordSounds ?? []).slice(from).map((s) => s.file);
}

/** Tab order inside the scope, and the controls Tab (or Shift+Tab) cannot move focus off. */
export function focusables({ scope, index }: { scope: string; index: number }): { id: string; name: string }[] {
	const root = document.querySelectorAll(scope)[index];
	if (!root) return [];
	const tabbable = 'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex], [contenteditable=""], [contenteditable="true"]';
	// Tab off the scope lands on these stand-ins, so no control outside it is ever focused.
	for (const where of ['before', 'after'] as const) {
		const edge = document.createElement('span');
		edge.tabIndex = 0;
		edge.setAttribute('data-markless-migrate-record-focus', 'edge');
		edge.setAttribute('data-markless-migrate-record-edge', '');
		root[where](edge);
	}
	let n = 0;
	return [...root.querySelectorAll(tabbable)]
		.filter((el) => (el as HTMLElement).tabIndex >= 0 && el.checkVisibility({ visibilityProperty: true }))
		.map((el) => {
			const id = el.getAttribute('data-markless-migrate-record') ?? `f${++n}`;
			el.setAttribute('data-markless-migrate-record-focus', id);
			return { id, name: ((el.getAttribute('aria-label') ?? (el as HTMLElement).innerText ?? '') || el.localName).replace(/\s+/g, ' ').trim().slice(0, 60) };
		});
}

export function activeFocus(): string | null {
	let el = document.activeElement;
	while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
	if (!el || el === document.body) return null;
	return el.getAttribute('data-markless-migrate-record-focus') ?? el.closest('[data-markless-migrate-record-focus]')?.getAttribute('data-markless-migrate-record-focus') ?? `outside:${el.localName}`;
}

export function removeEdges(): void {
	for (const edge of document.querySelectorAll('[data-markless-migrate-record-edge]')) edge.remove();
}

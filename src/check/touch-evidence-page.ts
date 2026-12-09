// What happened inside the page around one tap, read in the browser: the element under the finger, the events the tap
// dispatched, the page's own listeners that ran, and how many listeners for a tap's events the page had attached on the
// way from that element up to the window when the finger landed. Both functions run in the page and must stay self-contained.

/** What one tap did inside the page, compact enough to keep with every stored tap. */
export interface TapEvidence {
	/**
	 * The tap's times on the real clock, ms since the page's navigation started: when the finger landed, when what the page then
	 * shows was read, and when each of `events` started down from the window. Kept apart from the facts, which are the same on
	 * every run of the same page, while these move with the machine's load.
	 */
	readonly timing: { readonly at: number; readonly read: number; readonly events: readonly number[] };
	/** The page's load state when the finger landed: `loading`, `interactive` or `complete`. */
	readonly ready: string;
	/** The element under the tap point (`button "Month"`, `div.overlay`), and whether it is the tapped control or inside it. */
	readonly hit: string;
	readonly onTarget: boolean;
	/** Listeners for a tap's events attached on the path from that element up to the window when the finger landed (`click 2, pointerdown 1`); empty is none. */
	readonly listening: string;
	/** Each event the tap dispatched, in order, and how it ended (`touchstart`, `click prevented`, `pointerup stopped`); when each started is in `timing`. */
	readonly events: readonly string[];
	/** The page's own listeners that ran for those events, where each was attached, with how many times (`click on div#root x1`). */
	readonly ran: readonly string[];
}

type Log = { ran: Map<string, number>; events: { type: string; ms: number; prevented: boolean; reached: boolean }[] };
type Watch = { registry: WeakMap<EventTarget, Map<string, Set<EventListener>>>; armed?: { t0: number; log: Log } };

/** Runs in every document before the page's own scripts: counts the listeners attached for a tap's events and notes those that run while a tap is watched. */
export function watchTaps(): void {
	const w = window as unknown as { __mmTaps?: Watch };
	if (w.__mmTaps) return;
	const TYPES = new Set(['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']);
	const watch: Watch = { registry: new WeakMap() };
	w.__mmTaps = watch;
	const name = (t: EventTarget | null): string => {
		if (t === window) return 'window';
		if (t === document) return 'document';
		if (!(t instanceof Element)) return String(t?.constructor?.name ?? 'other');
		const cls = typeof t.className === 'string' && t.className.trim() ? `.${t.className.trim().split(' ')[0]}` : '';
		return `${t.localName}${t.id ? `#${t.id}` : cls}`.slice(0, 48);
	};
	// Each target's attached wrappers by type and phase: adding the same listener twice attaches it once, as the DOM does.
	const attached = (target: EventTarget, key: string) => {
		const m = watch.registry.get(target) ?? new Map<string, Set<EventListener>>();
		watch.registry.set(target, m);
		const set = m.get(key) ?? new Set<EventListener>();
		m.set(key, set);
		return set;
	};
	// The wrapper that stands for each listener, so removing it removes what was added: per listener, per type and phase.
	const wrappers = new WeakMap<object, Map<string, EventListener>>();
	const capture = (options: unknown) => (typeof options === 'boolean' ? options : Boolean((options as { capture?: boolean } | undefined)?.capture));
	// A listener is the page's when a script the page loaded (one with an address: http, a data: or blob: document) is on the
	// stack that attaches it. Playwright's own hit-target listeners and the check's init scripts come from scripts without
	// one (`<anonymous>` in Chromium, an empty name or web-inspector:// in WebKit) and are neither counted nor watched.
	const fromPage = () => (new Error().stack ?? '').split('\n').some((frame) => !frame.includes('web-inspector://') && (frame.includes('://') || frame.includes('data:') || frame.includes('blob:')));
	const add = EventTarget.prototype.addEventListener;
	const remove = EventTarget.prototype.removeEventListener;
	EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
		if (!listener || !TYPES.has(type) || !fromPage()) return add.call(this, type, listener, options);
		const key = `${type}|${capture(options)}`;
		const forListener = wrappers.get(listener) ?? new Map<string, EventListener>();
		wrappers.set(listener, forListener);
		let wrapper = forListener.get(key);
		if (!wrapper) {
			const on = name(this);
			wrapper = function (this: unknown, event: Event) {
				const log = watch.armed?.log;
				if (log) log.ran.set(`${event.type} on ${on}`, (log.ran.get(`${event.type} on ${on}`) ?? 0) + 1);
				return typeof listener === 'function' ? listener.call(this, event) : listener.handleEvent(event);
			};
			forListener.set(key, wrapper);
		}
		attached(this, key).add(wrapper);
		return add.call(this, type, wrapper, options);
	};
	EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
		const wrapper = listener && TYPES.has(type) ? wrappers.get(listener)?.get(`${type}|${capture(options)}`) : undefined;
		if (wrapper) attached(this, `${type}|${capture(options)}`).delete(wrapper);
		return remove.call(this, type, wrapper ?? listener, options);
	};
	// Every tap event is seen as it starts down from the window, and again if it comes back up to it.
	for (const type of TYPES) {
		add.call(window, type, () => {
			const armed = watch.armed;
			if (armed && armed.log.events.length < 24) armed.log.events.push({ type, ms: Math.round(performance.now() - armed.t0), prevented: false, reached: false });
		}, true);
		add.call(window, type, (e: Event) => {
			const last = watch.armed?.log.events.findLast((x) => x.type === type && !x.reached);
			if (last) Object.assign(last, { reached: true, prevented: e.defaultPrevented });
		}, false);
	}
}

/** Runs in the page with the tapped control, just before the finger lands at (x, y): what is under the point, and the listeners on its way up. */
export function armTap(control: Element, [x, y]: readonly [number, number]): { at: number; ready: string; hit: string; onTarget: boolean; listening: string } {
	const watch = (window as unknown as { __mmTaps?: Watch }).__mmTaps;
	const hit = document.elementFromPoint(x, y);
	const role = hit?.getAttribute('role') || (hit ? { button: 'button', a: 'link', input: 'textbox', select: 'combobox' }[hit.localName] : undefined);
	const label = hit ? (hit.getAttribute('aria-label') || (hit.textContent ?? '')).replace(/\s+/g, ' ').trim().slice(0, 32) : '';
	const sum = new Map<string, number>();
	const path: EventTarget[] = [];
	for (let n: Node | null = hit; n; n = n.parentNode ?? (n instanceof ShadowRoot ? n.host : null)) path.push(n);
	path.push(window);
	for (const t of path) for (const [key, set] of watch?.registry.get(t) ?? []) if (set.size) sum.set(key.split('|')[0]!, (sum.get(key.split('|')[0]!) ?? 0) + set.size);
	const at = performance.now();
	if (watch) watch.armed = { t0: at, log: { ran: new Map(), events: [] } };
	return {
		at: Math.round(at),
		ready: document.readyState,
		hit: hit ? `${role ? `${role}${label ? ` "${label}"` : ''}` : `${hit.localName}${hit.id ? `#${hit.id}` : ''}`}` : 'nothing',
		onTarget: Boolean(hit && (hit === control || control.contains(hit))),
		listening: [...sum].sort(([a], [b]) => a.localeCompare(b)).map(([type, n]) => `${type} ${n}`).join(', '),
	};
}

/** Runs in the page once the tap's answer has been read: what the tap dispatched and which listeners ran, and the watch is ended. */
export function readTap(): { read: number; events: string[]; eventMs: number[]; ran: string[] } {
	const watch = (window as unknown as { __mmTaps?: Watch }).__mmTaps;
	const log = watch?.armed?.log;
	if (watch) watch.armed = undefined;
	return {
		read: Math.round(performance.now()),
		events: (log?.events ?? []).map((e) => `${e.type}${e.prevented ? ' prevented' : ''}${e.reached ? '' : ' stopped'}`),
		eventMs: (log?.events ?? []).map((e) => e.ms),
		ran: [...(log?.ran ?? [])].slice(0, 16).map(([on, n]) => `${on} x${n}`),
	};
}

export interface FreezeOptions {
	/** The instant the page's clock starts at, in epoch milliseconds. */
	readonly time: number;
	/** Seed for Math.random, crypto.getRandomValues and crypto.randomUUID. */
	readonly seed: number;
	readonly timezone: string;
	readonly locale: string;
	/** `ticking`: the clock starts at `time` and runs in real time, so a debounce reads the gaps a person leaves between keystrokes. */
	readonly clock?: 'still' | 'ticking';
}

export const DEFAULT_FREEZE: FreezeOptions = { time: Date.UTC(2026, 0, 15, 12, 0, 0), seed: 20260115, timezone: 'UTC', locale: 'en-US' };

/** Mixed into the run's seed for the drawn seed: any constant but 0 gives another stream. */
const DRAWN_SEED_MIX = 0x5bd1e995;

/**
 * The seed of the original's second load (and of the port's extra load where the original drew values at random): the run's
 * seed XOR 0x5bd1e995. A value that differs between the original's loads under the two seeds, and not between its loads under
 * the same seed, was drawn at random, and is compared by its shape (noise.ts).
 */
export const drawnSeed = (seed: number) => (seed ^ DRAWN_SEED_MIX) >>> 0;

/** The same freezing with the drawn seed; unfrozen stays unfrozen (every load then draws its own values anyway). */
export const withDrawnSeed = (freeze: FreezeOptions | false): FreezeOptions | false => (freeze ? { ...freeze, seed: drawnSeed(freeze.seed) } : false);

/** Init script, run in every document before its own scripts: must stay self-contained. */
export function freezePage({ time, seed, clock = 'still' }: { time: number; seed: number; clock?: 'still' | 'ticking' }): void {
	// A frame's first about:blank document keeps its window when the frame then loads a page of the same origin (a lazy
	// iframe), and WebKit runs the init scripts again in it: that window is frozen already. Freezing it twice wrapped the
	// clock and timers in themselves, and redefining the read-only globals below threw, which the check read as the page's
	// own console error.
	if ('__markless_migrate_pending_timers__' in globalThis) return;
	const RealDate = Date;
	const realNow = performance.now.bind(performance);
	// The still clock only moves when a timer fires, to the time it was due, so the same program sees the same times.
	let elapsed = 0;
	let reads = 0;
	const now = () => {
		if (clock === 'ticking') return time + realNow();
		// A busy-wait on Date.now would never end on a still clock; after many reads in a row it creeps forward.
		if (++reads > 10_000) elapsed += 1;
		return time + elapsed;
	};
	const advance = (due: number) => {
		if (due > elapsed) elapsed = due;
		reads = 0;
	};
	const FrozenDate = function (this: unknown, ...args: unknown[]) {
		if (!new.target) return new RealDate(now()).toString();
		return Reflect.construct(RealDate, args.length ? args : [now()], new.target);
	} as unknown as DateConstructor;
	Object.defineProperties(FrozenDate, {
		prototype: { value: RealDate.prototype },
		now: { value: now, writable: true, configurable: true },
		parse: { value: RealDate.parse, writable: true, configurable: true },
		UTC: { value: RealDate.UTC, writable: true, configurable: true },
	});
	Object.defineProperty(RealDate.prototype, 'constructor', { value: FrozenDate, writable: true, configurable: true });
	globalThis.Date = FrozenDate;
	Object.defineProperty(performance, 'timeOrigin', { get: () => time, configurable: true });

	const realTimeout = globalThis.setTimeout;
	const realClear = globalThis.clearTimeout;
	const realInterval = globalThis.setInterval;
	// Timeouts of up to a second still to fire (a debounced search, a delayed toast): a journey step waits them out.
	const pending = new Set<unknown>();
	Object.defineProperty(globalThis, '__markless_migrate_pending_timers__', { value: () => pending.size });
	// Timeouts of 1 to 3 s that a recording holds while it films the motion an interaction starts (a "Copied" label's reset):
	// set going once the film ends and waited out, they land after it on both sides, however long either took to get there.
	let set = 0;
	let holding = false;
	// A probe holds longer ones too (a toast's 4 s lifetime), so how long a busy runner takes between its steps is no page time.
	let holdingLong = false;
	let fakeIds = 0;
	const later = (ms: number) => ms >= 1000 && (ms <= 3000 || holdingLong);
	const short = new Map<unknown, { n: number; due: number }>();
	const held = new Map<number, { n: number; start: () => unknown }>();
	const started = new Map<number, unknown>();
	Object.defineProperty(globalThis, '__markless_migrate_timer_mark__', { value: () => set });
	Object.defineProperty(globalThis, '__markless_migrate_hold_timers__', {
		value: (on: boolean, long = false) => {
			holding = on;
			holdingLong = on && long;
			if (on) return;
			for (const [fake, h] of [...held].sort((a, b) => a[1].n - b[1].n)) {
				held.delete(fake);
				started.set(fake, h.start());
			}
		},
	});
	Object.defineProperty(globalThis, '__markless_migrate_timers_after__', {
		value: (mark: number) => {
			let last = 0;
			for (const t of short.values()) if (t.n > mark && t.due > last) last = t.due;
			return last ? Math.max(0, last - realNow()) : 0;
		},
	});
	// The still clock reads the due time of the last timer that ran, so timers must run in the order they fall due on it, not
	// in the order a busy main thread reaches them: a debounce set after a longer timeout, due earlier on the page's clock but
	// later in real time, would otherwise run after it and read its later time. Each timer keeps its real timer; when one fires,
	// every timer waiting then that is due before it on the page's clock is overdue there and runs first, in due order, each in a
	// task of its own. Those set after it fired are left to their own real timers, so a timeout that sets itself again with no
	// delay cannot hold the rest up. On the ticking clock timers run as their real timers fire.
	type Timer = { due: number; order: number; run: () => void; queued: boolean; ticked: boolean; ahead: number; real: unknown; every: number | undefined; short?: boolean };
	const waiting = new Set<Timer>();
	const timers = new Map<unknown, Timer>();
	let queue: Timer[] = [];
	let orders = 0;
	const sooner = (a: Timer, b: Timer) => a.due - b.due || a.order - b.order;
	const drain = () => {
		queue.sort(sooner);
		const next = queue.shift();
		if (queue.length) realTimeout(drain, 0);
		if (!next) return;
		next.queued = false;
		next.run();
	};
	const enqueue = (t: Timer) => {
		t.queued = true;
		queue.push(t);
	};
	// Requests the page started and waits on, as the checker sees them go out and come back (`__markless_migrate_requests__`).
	// A timeout of at most a second that falls due while one is out waits for the answers: on a quiet machine they come back
	// before it, on a busy one after it, and a debounce the answer sets again would otherwise read a later time. Held at most
	// HOLD_MS of real time, so a request that never ends (a long poll) cannot stop the page's timers.
	const HOLD_MS = 3000;
	let out = 0;
	let answering: Timer[] = [];
	let heldSince = 0;
	const release = () => {
		if (!answering.length) return;
		const list = answering;
		answering = [];
		for (const w of list) if (timers.has(w.real)) enqueue(w);
		drain();
	};
	Object.defineProperty(globalThis, '__markless_migrate_requests__', {
		value: (delta: number) => {
			out = Math.max(0, out + delta);
			if (out === 0) realTimeout(() => void (out === 0 && release()), 50);
		},
	});
	const holds = (t: Timer) => clock !== 'ticking' && out > 0 && t.short === true && realNow() - (heldSince || realNow()) < HOLD_MS;
	// An interval's tick that ran ahead of its real one (`ahead`) skips that real tick, so it ticks no more often than it would.
	const fire = (t: Timer) => {
		if (t.every !== undefined && t.ahead > 0) return void t.ahead--;
		if (holds(t)) {
			if (!answering.length) {
				heldSince = realNow();
				realTimeout(() => release(), HOLD_MS);
			}
			answering.push(t);
			return;
		}
		t.ticked = true;
		if (t.queued) return;
		if (clock !== 'ticking') {
			for (const w of waiting) {
				if (w === t || w.queued || sooner(w, t) >= 0) continue;
				if (w.every === undefined) realClear(w.real as Parameters<typeof clearTimeout>[0]);
				enqueue(w);
			}
		}
		enqueue(t);
		drain();
	};
	const forget = (id: unknown) => {
		const t = timers.get(id);
		if (!t) return;
		timers.delete(id);
		waiting.delete(t);
		queue = queue.filter((q) => q !== t);
		answering = answering.filter((h) => h !== t);
	};
	const schedule = (handler: (...a: unknown[]) => unknown, ms: number | undefined, rest: unknown[], n: number): unknown => {
		const wait = Math.max(0, Number(ms) || 0);
		const t: Timer = { due: elapsed + wait, order: ++orders, queued: false, ticked: false, ahead: 0, real: undefined, every: undefined, short: wait > 0 && wait <= 1000, run: () => {
			forget(id);
			pending.delete(id);
			short.delete(id);
			advance(t.due);
			handler.apply(globalThis, rest);
		} };
		const id = realTimeout(() => fire(t), ms);
		t.real = id;
		timers.set(id, t);
		waiting.add(t);
		if (wait > 0 && wait <= 1000) pending.add(id);
		if (wait > 0 && wait <= 3000) short.set(id, { n, due: realNow() + wait });
		return id;
	};
	globalThis.setTimeout = function (handler: TimerHandler, ms?: number, ...rest: unknown[]) {
		if (typeof handler !== 'function') return realTimeout(handler, ms, ...rest);
		const n = ++set;
		const fn = handler as (...a: unknown[]) => unknown;
		if (holding && later(Number(ms) || 0)) {
			const fake = -++fakeIds;
			held.set(fake, { n, start: () => schedule(fn, ms, rest, n) });
			return fake as unknown as ReturnType<typeof setTimeout>;
		}
		return schedule(fn, ms, rest, n) as ReturnType<typeof setTimeout>;
	} as typeof setTimeout;
	globalThis.clearTimeout = function (id?: Parameters<typeof clearTimeout>[0]) {
		if (typeof id === 'number' && id < 0) {
			held.delete(id);
			const real = started.get(id);
			started.delete(id);
			if (real === undefined) return;
			id = real as Parameters<typeof clearTimeout>[0];
		}
		pending.delete(id);
		short.delete(id);
		forget(id);
		return realClear(id);
	} as typeof clearTimeout;
	// A timeout's id and an interval's share one list, so either clear function stops either.
	globalThis.clearInterval = globalThis.clearTimeout as typeof clearInterval;
	globalThis.setInterval = function (handler: TimerHandler, ms?: number, ...rest: unknown[]) {
		if (typeof handler !== 'function') return realInterval(handler, ms, ...rest);
		const step = Math.max(0, Number(ms) || 0);
		const t: Timer = { due: elapsed + step, order: ++orders, queued: false, ticked: false, ahead: 0, real: undefined, every: step, run: () => {
			if (!t.ticked) t.ahead++;
			t.ticked = false;
			const due = t.due;
			t.due += step;
			advance(due);
			(handler as (...a: unknown[]) => unknown).apply(globalThis, rest);
		} };
		const id = realInterval(() => fire(t), ms);
		t.real = id;
		timers.set(id, t);
		waiting.add(t);
		return id;
	} as typeof setInterval;

	// mulberry32: a small seeded generator; each stream starts from its own seed so one does not shift another.
	const stream = (s: number) => {
		let a = s >>> 0;
		return () => {
			a = (a + 0x6d2b79f5) >>> 0;
			let t = a;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	};
	const random = stream(seed);
	const bytes = stream(seed ^ 0x9e3779b9);
	Math.random = random;
	const proto = Object.getPrototypeOf(crypto) as Crypto;
	const native = proto.getRandomValues;
	const fill = <T extends ArrayBufferView | null>(array: T): T => {
		// Playwright's routed WebSocket names each socket from these bytes: seeded, two pages' sockets share a name and their routes cross.
		if (array && /\bgenerateId\b/.test(new Error().stack ?? '')) return native.call(crypto, array as unknown as Uint8Array) as unknown as T;
		if (array) {
			const view = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
			for (let i = 0; i < view.length; i++) view[i] = Math.floor(bytes() * 256);
		}
		return array;
	};
	Object.defineProperty(proto, 'getRandomValues', { value: fill, writable: true, configurable: true });
	// randomUUID exists only in secure contexts; adding it elsewhere would change what the page feature-detects.
	if (typeof proto.randomUUID === 'function') Object.defineProperty(proto, 'randomUUID', {
		value: () => {
			const b = fill(new Uint8Array(16));
			b[6] = (b[6]! & 0x0f) | 0x40;
			b[8] = (b[8]! & 0x3f) | 0x80;
			const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
			return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
		},
		writable: true,
		configurable: true,
	});
}

/** What freezing pins, for the report. */
export function pinnedSummary(freeze: FreezeOptions | false): string[] {
	if (!freeze) return [];
	return [
		`clock: Date and Date.now start at ${new Date(freeze.time).toISOString()} and move only when a timer fires; performance.timeOrigin is the same instant; while responsiveness is timed the clock starts there and runs in real time, so debounces behave as for a person`,
		`randomness: Math.random, crypto.getRandomValues and crypto.randomUUID seeded with ${freeze.seed}; the second old load and old journey run with ${drawnSeed(freeze.seed)}, so a value the old page draws at random is compared by its shape`,
		`timezone ${freeze.timezone} and locale ${freeze.locale}`,
		'CSS animations and transitions finished or cancelled for screenshots (not for the reduced-motion check)',
	];
}

/** Where a nondeterminism source the source scan found is pinned, by its kind and side. */
export function pinnedBy(kind: string, side: string | undefined, freeze: FreezeOptions | false): string {
	const k = kind.toLowerCase();
	if (/analytic|tracker|\bads?\b|advert|tag ?manager|gtag|pixel/.test(k)) return 'blocked: its hosts are on the tracker block list';
	if (side === 'server') return 'not pinned: runs on the server, left to the noise baseline (repeated OLD loads)';
	if (!freeze) return 'not pinned: freezing is off';
	const where = side === 'client' ? 'pinned in the browser' : 'pinned in the browser; on the server left to the noise baseline';
	if (/performance\.now|hrtime|requestanimationframe/.test(k)) return 'not pinned: relative timers run in real time';
	if (/random|uuid|crypto/.test(k)) return `${where} (seeded)`;
	if (/date|time|clock|now/.test(k)) return `${where} (fixed clock)`;
	if (/zone|locale|intl|language/.test(k)) return `${where} (emulated timezone and locale)`;
	return 'not pinned: left to the noise baseline';
}

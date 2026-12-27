// Runs in the page: reads what a person sees once a frame around one press, and keeps it across a page load. Self-contained: each function is sent to the page as source.

/** Where one thing stood from `t` (ms after the press) on: how many of it were shown, the first one's box and how opaque it was. */
export type Stay = readonly [t: number, n: number, x: number, y: number, w: number, h: number, opacity: number];

/** Everything the recorder saw of one press. Times are ms after the press; -1 is before it. */
export interface PageLook {
	/** The press on the clock both a page and the page after it share (ms since 1970). */
	readonly pressedAt: number;
	/** What was shown, by kind and words (`text:Save`, `image:ada.png`, `layer:dialog`, `spinner:...`), and each place it stood. */
	readonly tracks: Readonly<Record<string, readonly Stay[]>>;
	/** First and last change anywhere but on the pressed control, and on it. */
	readonly first?: number;
	readonly last?: number;
	readonly own?: number;
	readonly ownLast?: number;
	/** Landmarks and pictures shown at the press and shown again at the end: the same element, or another one in its place. */
	readonly kept: readonly string[];
	readonly rebuilt: readonly string[];
	/** The window's scroll at the press, the furthest it went and where it ended. */
	readonly scroll: readonly [from: number, furthest: number, to: number];
	/** What holds the keyboard at the end; empty when nothing does. */
	readonly focus: string;
	/** The press loaded another document. */
	readonly reloaded: boolean;
	/** The longest gap between two frames: how evenly the page was drawn while it was read. */
	readonly gap: number;
	readonly frames: number;
	readonly value?: string;
	/** The words, pictures and fields of the whole page, also below the window: the ones there at the press and gone at the end, and a short hash of each one still there. */
	readonly whole: { readonly gone: readonly string[]; readonly kept: string };
	/** Boxes shown and boxes ticked, at the press and at the end. */
	readonly boxes: readonly [shown: number, ticked: number, shownEnd: number, tickedEnd: number];
}

export interface FeelWindow {
	__mmFeel?: { arm(own?: Element | null): void; start(): void; read(): PageLook; state(): { pressed: boolean; since: number; changed: boolean; elapsed: number } };
}

/** Added to every document of the page before its own scripts. */
export function installFeel(): void {
	if (window !== top) return;
	const g = window as unknown as FeelWindow;
	if (g.__mmFeel) return;
	const KEY = '__mmFeel';
	const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [role="status"], [role="alert"], dialog, [data-sonner-toast], [popover]';
	const SPIN = /(^|[\s_-])(spinner|skeleton|animate-spin|animate-pulse|loading|loader)([\s_-]|$)/i;
	type Item = { n: number; x: number; y: number; w: number; h: number; o: number; style: string; own: boolean; spins: boolean };
	let armed = false;
	let pressed = 0;
	let own: Element | null = null;
	let tracks: Record<string, [number, number, number, number, number, number, number][]> = {};
	let seen = new Map<string, string>();
	let noisy = new Set<string>();
	let first: number | undefined;
	let last: number | undefined;
	let ownFirst: number | undefined;
	let ownLast: number | undefined;
	let marks: [string, Element | null][] = [];
	let scroll: [number, number, number] = [0, 0, 0];
	let reloaded = false;
	let boxed: [number, number] = [0, 0];
	let held: string[] = [];
	let gap = 0;
	let frames = 0;
	let before = 0;
	let dirty = true;
	let idle = 0;
	const clock = () => performance.timeOrigin + performance.now();
	const words = (s: string | null | undefined, max = 60) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
	const nameOf = (e: Element) => {
		const by = e.getAttribute('aria-labelledby');
		return words(e.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '') , 40);
	};
	const file = (img: HTMLImageElement) => {
		const src = img.currentSrc || img.src;
		return src.startsWith('data:') ? `data ${src.length}` : words(img.alt, 40) || src.split(/[?#]/)[0]!.split('/').at(-1)!;
	};
	const look = (): Map<string, Item> => {
		const out = new Map<string, Item>();
		const spinning = new Set<Element>();
		for (const a of document.getAnimations()) {
			const t = (a.effect as KeyframeEffect | null)?.target;
			if (t && a.playState === 'running' && a.effect!.getComputedTiming().iterations === Infinity) spinning.add(t);
		}
		const vw = innerWidth;
		const vh = innerHeight;
		const add = (key: string, r: DOMRect, o: number, style: string, mine: boolean, spins: boolean) => {
			if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh || o < 0.02) return;
			const had = out.get(key);
			if (had) {
				had.n++;
				had.style += `;${Math.round(r.x)},${Math.round(r.y)},${o.toFixed(1)},${style}`;
				had.o = Math.max(had.o, o);
				return;
			}
			out.set(key, { n: 1, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), o: Math.round(o * 20) / 20, style, own: mine, spins });
		};
		const walk = (e: Element, opacity: number, mine: boolean, spins: boolean) => {
			const s = getComputedStyle(e);
			if (s.display === 'none') return;
			const o = opacity * Number(s.opacity);
			mine ||= e === own;
			const tag = e.localName;
			const shown = s.visibility === 'visible';
			const className = typeof e.className === 'string' ? e.className : (e.getAttribute('class') ?? '');
			const turns = spinning.has(e) || (SPIN.test(className) && !e.querySelector('input, textarea')) || e.getAttribute('role') === 'progressbar';
			const isLayer = e.matches(LAYER);
			if (shown || isLayer) {
				const r = e.getBoundingClientRect();
				if (turns && !spins && shown) add('spinner:', r, o, '', false, true);
				spins ||= turns;
				if (isLayer) {
					const role = e.getAttribute('role') ?? (tag === 'dialog' ? 'dialog' : e.hasAttribute('data-sonner-toast') ? 'notice' : 'popup');
					// An empty live region is no layer: only one with words is seen.
					if (r.width >= 1 && (role !== 'status' && role !== 'alert' || words(e.textContent))) add(`layer:${role}`, r, o, '', false, spins);
				}
				if (shown && tag === 'img') {
					const img = e as HTMLImageElement;
					add(img.complete && img.naturalWidth > 0 ? `image:${file(img)}` : `blank:${file(img)}`, r, o, '', mine, spins);
				} else if (shown && tag === 'svg') {
					add(`icon:${words(className, 60) || e.childElementCount}`, r, o, s.color, mine, spins);
					return;
				} else if (shown && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
					const f = e as HTMLInputElement;
					add(`field:${nameOf(e) || f.name || f.placeholder || f.type}`, r, o, `${s.backgroundColor}|${s.borderColor}|${f.type === 'password' ? f.value.length : f.value}|${f.checked}|${s.boxShadow === 'none' ? '' : s.boxShadow.length}`, mine, spins);
				} else if (shown) {
					let text = '';
					for (const n of e.childNodes) if (n.nodeType === 3) text += n.nodeValue;
					text = words(text);
					if (text && s.fontSize !== '0px') add(`text:${text}`, r, o, s.color, mine, spins);
					const clear = s.backgroundColor === 'rgba(0, 0, 0, 0)' || s.backgroundColor === 'transparent';
					if (s.position === 'fixed' && r.width >= vw * 0.9 && r.height >= vh * 0.9 && !isLayer && !text && (!clear || s.backdropFilter !== 'none') && e.childElementCount === 0) add('layer:backdrop', r, o, s.backgroundColor, false, spins);
					else if (r.width * r.height >= 64 && e !== document.body && (!clear || s.backgroundImage !== 'none' || s.borderBottomWidth !== '0px')) add(`box:${tag} ${Math.round(r.width / 8)}x${Math.round(r.height / 8)}`, r, o, `${s.backgroundColor}|${s.borderBottomColor}`, mine, spins);
				}
			}
			for (const c of e.children) walk(c, o, mine, spins);
			if (e.shadowRoot) for (const c of e.shadowRoot.children) walk(c, o, mine, spins);
		};
		if (document.body) walk(document.body, 1, false, false);
		return out;
	};
	const landmarks = (): [string, Element][] => {
		const out: [string, Element][] = [];
		const count = new Map<string, number>();
		const put = (label: string, e: Element) => {
			const n = (count.get(label) ?? 0) + 1;
			count.set(label, n);
			out.push([n > 1 ? `${label} (${n})` : label, e]);
		};
		for (const e of document.querySelectorAll('header, nav, aside, main, footer, [role="banner"], [role="navigation"], [role="main"]')) if (e.checkVisibility()) put(e.getAttribute('role') ?? e.localName, e);
		for (const e of document.querySelectorAll('img')) {
			const r = e.getBoundingClientRect();
			if (!e.checkVisibility() || r.width < 8 || r.bottom <= 0 || r.top >= innerHeight || !e.complete || !e.naturalWidth) continue;
			const inside = e.closest('header, nav, aside, footer, [role="banner"], [role="navigation"]');
			put(`image "${file(e)}"${inside ? ` in the ${inside.getAttribute('role') ?? inside.localName}` : ''}`, e);
		}
		return out;
	};
	const boxes = (): [number, number] => {
		const all = [...document.querySelectorAll('[role="checkbox"], input[type="checkbox"]:not([aria-hidden="true"])')].filter((e) => e.checkVisibility());
		return [all.length, all.filter((e) => (e instanceof HTMLInputElement ? e.checked : e.getAttribute('aria-checked') === 'true')).length];
	};
	// Every one once, however often it is on the page: a list with one row fewer still has its other words.
	const everything = (): string[] => {
		const out = new Set<string>();
		for (const e of document.body?.querySelectorAll('*') ?? []) {
			const tag = e.localName;
			let what = '';
			if (tag === 'script' || tag === 'style' || tag === 'option' || tag === 'title') continue;
			if (tag === 'img') what = (e as HTMLImageElement).naturalWidth > 0 ? `image:${file(e as HTMLImageElement)}` : '';
			else if (tag === 'input' || tag === 'textarea' || tag === 'select') what = nameOf(e) || (e as HTMLInputElement).name ? `field:${nameOf(e) || (e as HTMLInputElement).name}` : '';
			else {
				let text = '';
				for (const n of e.childNodes) if (n.nodeType === 3) text += n.nodeValue;
				what = words(text) ? `text:${words(text)}` : '';
			}
			if (!what || out.has(what) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
			const r = e.getBoundingClientRect();
			if (r.width >= 1 && r.height >= 1) out.add(what);
			if (out.size >= 1_500) break;
		}
		return [...out];
	};
	const hash = (s: string) => {
		let h = 5381;
		for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
		return (h >>> 0).toString(36);
	};
	const round = (n: number) => Math.round(n * 10) / 10;
	const take = () => {
		const at = pressed ? round(clock() - pressed) : -1;
		const now = look();
		const next = new Map<string, string>();
		let changed = false;
		let mine = false;
		for (const [key, i] of now) {
			const sig = `${i.n}|${i.x},${i.y},${i.w},${i.h}|${i.o}|${i.style}`;
			next.set(key, sig);
			const was = seen.get(key);
			if (was === sig) continue;
			const kept = (tracks[key] ??= []);
			const stay: [number, number, number, number, number, number, number] = [at, i.n, i.x, i.y, i.w, i.h, i.o];
			const lastStay = kept.at(-1);
			if (!lastStay || lastStay.slice(1).join() !== stay.slice(1).join()) if (kept.length < 80) kept.push(stay);
			if (!pressed) noisy.add(key);
			else if (!i.spins && !noisy.has(key)) i.own ? (mine = true) : (changed = true);
		}
		for (const key of seen.keys())
			if (!next.has(key)) {
				tracks[key]?.push([at, 0, 0, 0, 0, 0, 0]);
				if (!pressed) noisy.add(key);
				else if (!noisy.has(key) && !key.startsWith('spinner:')) changed = true;
			}
		seen = next;
		if (pressed && changed) {
			first ??= at;
			last = at;
		}
		if (pressed && mine) {
			ownFirst ??= at;
			ownLast = at;
		}
		if (pressed) {
			if (Math.abs(scrollY - scroll[0]) > Math.abs(scroll[1] - scroll[0])) scroll[1] = scrollY;
			scroll[2] = scrollY;
		}
	};
	const touch = () => void (dirty = true);
	const watch = () => {
		new MutationObserver(touch).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
		for (const type of ['load', 'error', 'scroll', 'input', 'focusin', 'focusout', 'pointerover', 'pointerdown', 'pointerup', 'keydown', 'transitionend', 'animationend']) addEventListener(type, touch, true);
	};
	// After the frame is painted: a task posted from the frame's callback runs once it is.
	const painted = new MessageChannel();
	painted.port1.onmessage = () => {
		if (!armed) return;
		const now = performance.now();
		if (pressed && before) gap = Math.max(gap, now - before);
		before = now;
		if (pressed) frames++;
		if (dirty || idle++ > 8 || document.getAnimations().some((a) => a.playState === 'running')) {
			// Styles changed by a pointer over the page settle a frame later: two frames are read after each cause.
			idle = dirty ? 7 : 0;
			dirty = false;
			take();
		}
	};
	const frame = () => {
		if (!armed) return;
		painted.port2.postMessage(0);
		requestAnimationFrame(frame);
	};
	const press = (event: Event) => {
		if (armed && !pressed && event.isTrusted) pressed = performance.timeOrigin + event.timeStamp;
	};
	addEventListener('pointerdown', press, true);
	addEventListener('keydown', press, true);
	addEventListener('pagehide', () => {
		if (!armed || !pressed) return;
		try {
			sessionStorage.setItem(KEY, JSON.stringify({ pressed, tracks, seen: [...seen], noisy: [...noisy], first, last, ownFirst, ownLast, marks: marks.map(([l]) => l), held, boxed, scroll, gap, frames }));
		} catch {}
	});
	g.__mmFeel = {
		arm(control) {
			armed = true;
			pressed = 0;
			own = control ?? null;
			tracks = {};
			seen = new Map();
			noisy = new Set();
			first = last = ownFirst = ownLast = undefined;
			gap = frames = before = 0;
			reloaded = false;
			dirty = true;
			marks = landmarks();
			boxed = boxes();
			held = everything();
			scroll = [scrollY, scrollY, scrollY];
			take();
			noisy = new Set();
			requestAnimationFrame(frame);
		},
		start() {
			pressed = clock();
		},
		state: () => ({ pressed: pressed > 0, changed: first !== undefined || ownFirst !== undefined, since: pressed ? clock() - pressed - Math.max(last ?? 0, ownLast ?? 0) : 0, elapsed: pressed ? clock() - pressed : 0 }),
		read() {
			armed = false;
			const now = new Map(landmarks());
			const kept: string[] = [];
			const rebuilt: string[] = [];
			for (const [label, e] of marks) if (now.has(label)) (now.get(label) === e ? kept : rebuilt).push(label);
			const a = document.activeElement;
			const focus = !a || a === document.body || a === document.documentElement ? '' : `${a.getAttribute('role') ?? a.localName}${nameOf(a) || words(a.textContent, 40) ? ` "${nameOf(a) || words(a.textContent, 40)}"` : ''}`;
			const value = a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement ? a.value : undefined;
			const there = new Set(everything());
			// A text whose number alone is another now has changed, not gone: "1 task" is "0 tasks".
			const shape = (x: string) => x.replace(/\d+ (\p{L}+?)s?(?!\p{L})/gu, '# $1').replace(/\d+/g, '#');
			const was = new Set(held);
			const changed = new Set([...there].filter((x) => !was.has(x)).map(shape));
			const whole = { gone: held.filter((x) => !there.has(x) && !(/\d/.test(x) && changed.has(shape(x)))), kept: held.filter((x) => there.has(x)).map(hash).join(' ') };
			const opt = (k: string, v: number | undefined) => (v === undefined ? {} : { [k]: v });
			return { pressedAt: pressed, tracks, ...opt('first', first), ...opt('last', last), ...opt('own', ownFirst), ...opt('ownLast', ownLast), kept, rebuilt, scroll: [scroll[0], scroll[1], scrollY], focus, reloaded, gap: Math.round(gap), frames, whole, boxes: [...boxed, ...boxes()], ...(value === undefined ? {} : { value }) };
		},
	};
	try {
		const stored = sessionStorage.getItem(KEY);
		if (stored) {
			sessionStorage.removeItem(KEY);
			const h = JSON.parse(stored);
			({ pressed, tracks, first, last, ownFirst, ownLast, held, boxed, scroll, gap, frames } = h);
			seen = new Map(h.seen);
			noisy = new Set(h.noisy);
			marks = h.marks.map((l: string) => [l, null]);
			reloaded = true;
			armed = true;
			requestAnimationFrame(frame);
		}
	} catch {}
	document.documentElement ? watch() : addEventListener('DOMContentLoaded', watch);
}

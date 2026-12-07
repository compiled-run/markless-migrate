import type { Box } from './types.ts';

export interface Flashed {
	readonly what: string;
	readonly box: Box;
}

export interface Jumped {
	readonly what: string;
	readonly from: Box;
	readonly to: Box;
}

export interface Flashes {
	readonly flashed: readonly Flashed[];
	readonly jumped: readonly Jumped[];
	readonly glimpses?: readonly { readonly at: Box; readonly to?: Box }[];
}

export const PAINTED = 'painted on the way';

export const paintedOf = (r: Readonly<Record<string, string | readonly string[]>> | undefined): Flashes | undefined => (typeof r?.[PAINTED] === 'string' ? (JSON.parse(r[PAINTED]) as Flashes) : undefined);

type FlashWindow = { __markless_migrate_flashes__?: { read(): Flashes; stop(): void } };

// In the page before a step: each element the step shows is read once a frame after paint; readFlashes gives what went or sat elsewhere.
export function armFlashes(): void {
	const g = globalThis as FlashWindow;
	g.__markless_migrate_flashes__?.stop();
	const SHOWN = { opacityProperty: true, visibilityProperty: true };
	const min = innerWidth * innerHeight * 0.005;
	const before = new WeakSet<Element>();
	let counted = 0;
	for (const el of document.querySelectorAll('body *')) {
		if (++counted > 20_000) break;
		if (el.checkVisibility(SHOWN)) before.add(el);
	}
	const whole = counted <= 20_000;
	const roots = new Set<Element>();
	const glimpsed = new Map<Element, Box[]>();
	const take = (records: MutationRecord[]) => {
		const fresh = new Set<Element>();
		for (const r of records) {
			if (roots.size >= 200) break;
			if (r.type === 'childList') for (const n of r.addedNodes) n instanceof Element && fresh.add(n);
			else if (whole && r.target instanceof Element && !r.attributeName?.startsWith('data-markless-migrate')) fresh.add(r.target);
		}
		for (const el of fresh) roots.add(el);
		if (fresh.size) readMoving();
		for (const [el, box] of shownParts(fresh)) if (glimpsed.size < 400) (glimpsed.get(el) ?? glimpsed.set(el, []).get(el)!).push(box);
	};
	const observer = new MutationObserver((records) => take(records));
	observer.observe(document, { subtree: true, childList: true, attributes: true });
	// An element its own animation is moving (a menu sliding and zooming in) is read where it is laid out, without that transform: how it moves is the motion check's, where it is placed is this one's.
	const MOVES = new Set(['transform', 'translate', 'scale', 'rotate', 'all']);
	const moves = new WeakMap<Animation, boolean>();
	let moving = new Set<Element>();
	const readMoving = () => {
		moving = new Set();
		for (const a of document.getAnimations()) {
			const effect = a.effect as KeyframeEffect | null;
			if (!effect?.target || (a.playState !== 'running' && !a.pending)) continue;
			if (!moves.has(a)) moves.set(a, typeof CSSTransition !== 'undefined' && a instanceof CSSTransition ? MOVES.has(a.transitionProperty) : effect.getKeyframes().some((k) => Object.keys(k).some((p) => MOVES.has(p))));
			if (moves.get(a)) moving.add(effect.target);
		}
	};
	const laidOut = (el: Element): DOMRect | undefined => {
		if (!(el instanceof HTMLElement)) return undefined;
		const parent = el.offsetParent;
		const at = parent ? parent.getBoundingClientRect() : { left: 0, top: 0 };
		const [x, y] = parent ? [at.left + parent.clientLeft, at.top + parent.clientTop] : [0, 0];
		return new DOMRect(x + el.offsetLeft, y + el.offsetTop, el.offsetWidth, el.offsetHeight);
	};
	const placed = (el: Element): DOMRect | undefined => {
		if (moving.size === 0) return el.getBoundingClientRect();
		if (moving.has(el)) return laidOut(el);
		for (let at = el.parentElement, depth = 0; at && depth < 30; at = at.parentElement, depth++) if (moving.has(at)) return undefined;
		return el.getBoundingClientRect();
	};
	const shownBox = (el: Element): Box | undefined => {
		if (!el.isConnected || !el.checkVisibility(SHOWN)) return undefined;
		const r = placed(el);
		if (!r) return undefined;
		let [left, top, right, bottom] = [Math.max(r.left, 0), Math.max(r.top, 0), Math.min(r.right, innerWidth), Math.min(r.bottom, innerHeight)];
		for (let at = el.parentElement, depth = 0; at && at !== document.body && depth < 30 && right > left && bottom > top; at = at.parentElement, depth++) {
			const s = getComputedStyle(at);
			if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
			const c = at.getBoundingClientRect();
			[left, top, right, bottom] = [Math.max(left, c.left), Math.max(top, c.top), Math.min(right, c.right), Math.min(bottom, c.bottom)];
		}
		if (right <= left || bottom <= top || (right - left) * (bottom - top) < min) return undefined;
		return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
	};
	const shownParts = (from: Iterable<Element> = roots) => {
		const out = new Map<Element, Box>();
		let visited = 0;
		for (const root of from) {
			const queue = [root];
			for (let at = 0; at < queue.length && visited < 600; at++) {
				const el = queue[at]!;
				visited++;
				const box = before.has(el) ? undefined : shownBox(el);
				if (box) out.set(el, box);
				else if (queue.length < 60) queue.push(...[...el.children].slice(0, 60 - queue.length));
			}
		}
		return out;
	};
	const text = (el: Element) => ((el instanceof HTMLElement ? el.innerText : el.textContent) ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
	const seen = new Map<Element, { boxes: Box[]; text: string }>();
	const scrolled = { at: `${scrollX},${scrollY}`, moved: false };
	const sample = () => {
		take(observer.takeRecords());
		readMoving();
		if (`${scrollX},${scrollY}` !== scrolled.at) scrolled.moved = true;
		for (const [el, box] of shownParts()) {
			const s = seen.get(el) ?? seen.set(el, { boxes: [], text: text(el) }).get(el)!;
			const last = s.boxes.at(-1);
			if (s.boxes.length < 8 && (!last || last.x !== box.x || last.y !== box.y || last.width !== box.width || last.height !== box.height)) s.boxes.push(box);
		}
	};
	const painted = new MessageChannel();
	painted.port1.onmessage = sample;
	let frame = 0;
	const tick = () => {
		painted.port2.postMessage(0);
		frame = requestAnimationFrame(tick);
	};
	frame = requestAnimationFrame(tick);
	const stop = () => {
		cancelAnimationFrame(frame);
		painted.port1.close();
		observer.disconnect();
		delete g.__markless_migrate_flashes__;
	};
	const read = (): Flashes => {
		take(observer.takeRecords());
		stop();
		const IMPLICIT: Record<string, string> = { dialog: 'dialog', nav: 'navigation', main: 'main', header: 'banner', footer: 'contentinfo', aside: 'complementary', form: 'form', section: 'region', ul: 'list', ol: 'list', button: 'button', a: 'link', img: 'img' };
		const what = (el: Element, words: string) => {
			const name = el.getAttribute('aria-label') ?? words;
			return `${el.getAttribute('role') ?? IMPLICIT[el.localName] ?? el.localName}${name ? ` "${name.length > 40 ? `${name.slice(0, 40)}…` : name}"` : ''}`;
		};
		readMoving();
		const now = shownParts();
		const near = (a: Box, b: Box) => Math.abs(a.x - b.x) <= 8 && Math.abs(a.y - b.y) <= 8 && Math.abs(a.width - b.width) <= 8 && Math.abs(a.height - b.height) <= 8;
		const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
		const elsewhere = (a: Box, b: Box) => {
			const [p, q] = [centre(a), centre(b)];
			return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) > 8 && Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) > 8;
		};
		const flashed = new Map<Element, Flashed>();
		const jumped = new Map<Element, Jumped>();
		for (const [el, s] of seen) {
			const to = now.get(el);
			if (!to && ![...now].some(([other, box]) => other !== el && s.boxes.some((b) => near(box, b)) && text(other) === s.text)) flashed.set(el, { what: what(el, s.text), box: s.boxes[0]! });
			const from = to && !scrolled.moved ? s.boxes.find((b) => elsewhere(b, to)) : undefined;
			if (to && from) jumped.set(el, { what: what(el, s.text), from, to });
		}
		const glimpses: { at: Box; to?: Box }[] = [];
		for (const el of new Set([...seen.keys(), ...glimpsed.keys()])) {
			const to = now.get(el);
			for (const at of [...(seen.get(el)?.boxes ?? []), ...(glimpsed.get(el) ?? [])]) if (glimpses.length < 40 && (!to || elsewhere(at, to))) glimpses.push(to ? { at, to } : { at });
		}
		const outermost = <T>(found: Map<Element, T>) => [...found].filter(([el]) => ![...found.keys()].some((other) => other !== el && other.contains(el))).map(([, v]) => v);
		const size = (b: Box) => b.width * b.height;
		return { glimpses, flashed: outermost(flashed).sort((a, b) => size(b.box) - size(a.box)).slice(0, 6), jumped: outermost(jumped).sort((a, b) => size(b.to) - size(a.to)).slice(0, 6) };
	};
	g.__markless_migrate_flashes__ = { read, stop };
}

export function readFlashes(): Flashes | undefined {
	return (globalThis as FlashWindow).__markless_migrate_flashes__?.read();
}

const covered = (a: Box, b: Box) => {
	const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
	const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
	return w > 0 && h > 0 ? (w * h) / Math.max(1, a.width * a.height) : 0;
};

const boxAt = (b: Box) => `(${b.x}, ${b.y}) ${b.width}x${b.height}`;

export function newInBetween(olds: readonly (Flashes | undefined)[], next: Flashes | undefined): string[] {
	if (!next || !olds.length || olds.some((o) => !o)) return [];
	const old = olds as readonly Flashes[];
	const flashed = next.flashed.filter((f) => !old.some((o) => o.flashed.some((x) => covered(f.box, x.box) >= 0.5) || o.glimpses?.some((x) => covered(f.box, x.at) >= 0.5)));
	const jumped = next.jumped.filter((j) => !old.some((o) => o.jumped.some((x) => covered(j.to, x.to) >= 0.5) || o.glimpses?.some((x) => x.to && covered(j.to, x.to) >= 0.5)));
	return [...flashed.map((f) => `${f.what} shown at ${boxAt(f.box)} and gone at the result`), ...jumped.map((j) => `${j.what} painted at ${boxAt(j.from)} before it settles at ${boxAt(j.to)}`)];
}

export function inBetweenLine(f: Flashes | undefined): string {
	if (!f) return 'not recorded';
	const lines = [...f.flashed.map((x) => `${x.what} shown at ${boxAt(x.box)} and gone at the result`), ...f.jumped.map((j) => `${j.what} painted at ${boxAt(j.from)} before it settles at ${boxAt(j.to)}`)];
	return lines.length ? lines.join(' | ') : 'paints nothing on the way that the result does not show where it shows it';
}

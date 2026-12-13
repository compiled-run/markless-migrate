// The drawing journey: a page whose first screen is mostly a canvas the visitor draws on is dragged across, the same drag on
// both sides, and the canvases' pixels are read once they hold still. What qualifies a page, and which of its tools draws, is
// read from the old page alone: a large canvas the pointer reaches whose pixels change after the drag.
import type { Browser, Page } from 'playwright';
import type { SideEnv } from './browser.ts';
import { describeTarget } from './journeys-compare.ts';
import { openSession, perform, quiet, snapshotName, type Target } from './journeys.ts';
import { changedPixels, followUpGestures, MIN_CANVAS_SHARE, type DrawingJourney, type DrawingRow, type DrawingSide, type FollowSide, type FollowUp, type Point } from './drawing-compare.ts';
import type { Box, Viewport } from './types.ts';
import { compareScreenshots } from './visual.ts';
import { writesSoFar } from './writes.ts';

// The drag with no tool, then the tools of the chosen one's group: at most this many tries on the old page.
const MAX_TRIES = 6;
const DRAG_STEPS = 12;
// The canvases hold still when this many frames in a row read the same pixels; one that never does within the time is unsettled.
const STILL_FRAMES = 3;
const SETTLE_MS = 3_000;

/** The visible part of the largest canvas, when it covers `share` of the viewport. */
function mainCanvas(share: number): Box | null {
	let best: Box | null = null;
	for (const c of document.querySelectorAll('canvas')) {
		if (!c.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
		const r = c.getBoundingClientRect();
		const x = Math.max(0, Math.ceil(r.left));
		const y = Math.max(0, Math.ceil(r.top));
		const width = Math.min(innerWidth, Math.floor(r.right)) - x;
		const height = Math.min(innerHeight, Math.floor(r.bottom)) - y;
		if (width > 0 && height > 0 && (!best || width * height > best.width * best.height)) best = { x, y, width, height };
	}
	return best && best.width * best.height >= share * innerWidth * innerHeight ? best : null;
}

/** What the pointer reaches at a point: `canvas` when it is a canvas over at least half of the box, else the element's tag and class. */
function pointerAt({ box, point }: { box: Box; point: Point }): string {
	const el = document.elementFromPoint(point.x, point.y);
	if (!el) return 'nothing';
	if (el instanceof HTMLCanvasElement) {
		const r = el.getBoundingClientRect();
		const w = Math.min(r.right, box.x + box.width) - Math.max(r.left, box.x);
		const h = Math.min(r.bottom, box.y + box.height) - Math.max(r.top, box.y);
		if (w > 0 && h > 0 && w * h >= (box.width * box.height) / 2) return 'canvas';
	}
	const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
	return `<${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}>`;
}

/** A drag inside the box whose start, middle and end the pointer reaches on the canvas, first from the upper left third. */
function dragPoints({ box, share }: { box: Box; share: number }): { from: Point; to: Point } | null {
	const dx = Math.round(Math.min(240, box.width * share));
	const dy = Math.round(Math.min(160, box.height * share));
	const reaches = (x: number, y: number) => {
		const el = document.elementFromPoint(x, y);
		if (!(el instanceof HTMLCanvasElement)) return false;
		const r = el.getBoundingClientRect();
		const w = Math.min(r.right, box.x + box.width) - Math.max(r.left, box.x);
		const h = Math.min(r.bottom, box.y + box.height) - Math.max(r.top, box.y);
		return w > 0 && h > 0 && w * h >= (box.width * box.height) / 2;
	};
	for (const fy of [0.3, 0.45, 0.2, 0.55, 0.1, 0.65]) {
		for (const fx of [0.3, 0.45, 0.2, 0.55, 0.1, 0.65]) {
			const from = { x: Math.round(box.x + box.width * fx), y: Math.round(box.y + box.height * fy) };
			const to = { x: from.x + dx, y: from.y + dy };
			if (to.x >= box.x + box.width || to.y >= box.y + box.height) continue;
			if (reaches(from.x, from.y) && reaches(to.x, to.y) && reaches(Math.round((from.x + to.x) / 2), Math.round((from.y + to.y) / 2))) return { from, to };
		}
	}
	return null;
}

/** Every canvas over the box drawn into one picture, lowest z-index first, read each frame until `frames` frames in a row are the same. */
async function stillCanvases({ box, frames, ms }: { box: Box; frames: number; ms: number }): Promise<{ png: string; settled: boolean } | { failed: string }> {
	const scratch = document.createElement('canvas');
	scratch.width = box.width;
	scratch.height = box.height;
	const ctx = scratch.getContext('2d', { willReadFrequently: true });
	if (!ctx) return { failed: 'no 2d context to read the canvases with' };
	const read = (): number => {
		ctx.clearRect(0, 0, box.width, box.height);
		// Stacking is read from each canvas's own z-index and document order, not from its stacking context.
		const layers = [...document.querySelectorAll('canvas')].map((c, i) => ({ c, i, z: Number.parseInt(getComputedStyle(c).zIndex, 10) || 0 })).sort((a, b) => a.z - b.z || a.i - b.i);
		for (const { c } of layers) {
			if (c.width < 1 || c.height < 1 || !c.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
			const r = c.getBoundingClientRect();
			if (r.right <= box.x || r.bottom <= box.y || r.left >= box.x + box.width || r.top >= box.y + box.height) continue;
			ctx.drawImage(c, r.left - box.x, r.top - box.y, r.width, r.height);
		}
		const words = new Uint32Array(ctx.getImageData(0, 0, box.width, box.height).data.buffer);
		let hash = 2166136261;
		for (let i = 0; i < words.length; i++) hash = Math.imul(hash ^ words[i]!, 16777619);
		return hash >>> 0;
	};
	const start = performance.now();
	let last = -1;
	let same = 0;
	try {
		while (same < frames && performance.now() - start < ms) {
			await new Promise((done) => requestAnimationFrame(done));
			const hash = read();
			same = hash === last ? same + 1 : 0;
			last = hash;
		}
	} catch (error) {
		return { failed: `the canvases cannot be read back (${(error as Error).name}): one drew another origin's image` };
	}
	return { png: scratch.toDataURL('image/png').slice('data:image/png;base64,'.length), settled: same >= frames };
}

async function readCanvases(page: Page, box: Box): Promise<{ png: Buffer; settled: boolean } | { failed: string }> {
	const read = await page.evaluate(stillCanvases, { box, frames: STILL_FRAMES, ms: SETTLE_MS });
	return 'failed' in read ? read : { png: Buffer.from(read.png, 'base64'), settled: read.settled };
}

/** The writes the page has made so far, once the timers of up to a second it has pending (a debounced save) have run. */
async function settledWrites(page: Page): Promise<number> {
	await quiet(page, () => 0);
	return writesSoFar(page);
}

async function drag(page: Page, journey: Pick<DrawingJourney, 'from' | 'to' | 'steps'>): Promise<void> {
	await page.mouse.move(journey.from.x, journey.from.y);
	await page.mouse.down();
	await page.mouse.move(journey.to.x, journey.to.y, { steps: journey.steps });
	await page.mouse.up();
}

const changed = (before: Buffer, after: Buffer) => compareScreenshots(before, after, { width: 0, height: 0, mask: new Uint8Array(0) }).differing > 0;

/** The controls that choose a tool: the group (pressed buttons or radios under one holder) of the one the page shows as chosen, from the one after it on and round, as check finds controls again (role, name, nth). */
async function toolChoices(page: Page): Promise<Target[]> {
	const found: { target: Target; chosen: boolean; group: number; order: number }[] = [];
	for (const role of ['button', 'radio'] as const) {
		const seen = new Map<string, number>();
		for (const locator of await page.getByRole(role).all()) {
			const name = snapshotName((await locator.ariaSnapshot({ timeout: 3_000 }).catch(() => '')).split('\n')[0] ?? '');
			const key = name.replace(/\s+/g, '');
			const nth = seen.get(key) ?? 0;
			seen.set(key, nth + 1);
			const state = await locator
				.evaluate((el) => {
					const radio = el instanceof HTMLInputElement && el.type === 'radio';
					const pressed = el.getAttribute('aria-pressed');
					const checked = el.getAttribute('role') === 'radio' ? el.getAttribute('aria-checked') : null;
					if (pressed === null && checked === null && !radio) return null;
					const choice = '[aria-pressed], [role="radio"], input[type="radio"]';
					let holder = el.parentElement;
					while (holder && holder.querySelectorAll(choice).length < 2) holder = holder.parentElement;
					const scope = window as unknown as { __mmToolGroups?: Map<Element, number> };
					const groups = (scope.__mmToolGroups ??= new Map());
					if (holder && !groups.has(holder)) groups.set(holder, groups.size);
					const order = [...document.querySelectorAll(choice)].indexOf(el);
					return { chosen: pressed === 'true' || checked === 'true' || (radio && el.checked), group: holder ? groups.get(holder)! : -1, order };
				}, undefined, { timeout: 3_000 })
				.catch(() => null);
			if (state && state.group >= 0) found.push({ target: { role, name, nth }, ...state });
		}
	}
	const chosen = found.find((f) => f.chosen);
	if (!chosen) return [];
	const group = found.filter((f) => f.group === chosen.group && !f.chosen).sort((a, b) => a.order - b.order);
	return [...group.filter((f) => f.order > chosen.order), ...group.filter((f) => f.order < chosen.order)].map((f) => f.target);
}

/** On one fresh old page: the drag alone, then each tool of the chosen one's group before the same kind of drag, until the canvas changes. */
async function exploreDrawing(browser: Browser, env: SideEnv, route: string, viewport: Viewport): Promise<{ journey?: DrawingJourney; tried: string[] }> {
	const session = await openSession(browser, env, route, viewport);
	const tried: string[] = [];
	try {
		const page = session.page;
		const box = await page.evaluate(mainCanvas, MIN_CANVAS_SHARE);
		if (!box) return { tried: [`no canvas covers ${MIN_CANVAS_SHARE * 100}% of the first screen`] };
		const tools: (Target | undefined)[] = [undefined, ...(await toolChoices(page))].slice(0, MAX_TRIES);
		for (const tool of tools) {
			const what = tool ? `${describeTarget(tool)}, then a drag` : 'a drag with the tool the page starts with';
			if (tool) {
				const used = await perform(page, { action: 'click', target: tool }).then(() => undefined, (error: Error) => error.message.split('\n')[0]!);
				if (used) {
					tried.push(`${what}: the tool could not be used: ${used}`);
					continue;
				}
			}
			const points = await page.evaluate(dragPoints, { box, share: MIN_CANVAS_SHARE });
			if (!points) {
				tried.push(`${what}: the pointer reaches the canvas nowhere a drag fits`);
				continue;
			}
			const before = await readCanvases(page, box);
			if ('failed' in before) return { tried: [...tried, `${what}: ${before.failed}`] };
			const writes = await settledWrites(page);
			await drag(page, { ...points, steps: DRAG_STEPS });
			const after = await readCanvases(page, box);
			if ('failed' in after) return { tried: [...tried, `${what}: ${after.failed}`] };
			if (changed(before.png, after.png)) {
				const stored = (await settledWrites(page)) > writes;
				tried.push(`${what}: the canvas changed${stored ? ', and the page stored it' : ''}`);
				const drawn: DrawingJourney = { box, ...(tool ? { tool } : {}), ...points, steps: DRAG_STEPS, ...(stored ? { reload: true as const } : {}) };
				const selection = await selectionOf(page, drawn, before.png, after.png);
				if ('failed' in selection) return { journey: { ...drawn, selectionRead: selection.failed }, tried };
				const around = { ...selection.around!, x: box.x + selection.around!.x, y: box.y + selection.around!.y };
				return { journey: { ...drawn, selection: around, selectionRead: `the page painted a selection at (${around.x}, ${around.y}) ${around.width}x${around.height}, ${selection.how}`, followUps: followUpGestures(drawn, selection) }, tried };
			}
			tried.push(`${what}: the canvas did not change`);
		}
		return { tried };
	} finally {
		await session.close();
	}
}

async function selectionOf(page: Page, journey: DrawingJourney, before: Buffer, after: Buffer): Promise<ReturnType<typeof changedPixels> & { how: string } | { failed: string }> {
	await page.keyboard.press('Escape');
	const escaped = await readCanvases(page, journey.box);
	if ('failed' in escaped) return escaped;
	const gone = changedPixels(after, escaped.png);
	if (gone.around) return { ...gone, how: 'which Escape took away' };
	const drawn = changedPixels(before, after).around!;
	const { box } = journey;
	const spots = [
		{ x: box.x + 8, y: box.y + box.height - 9 },
		{ x: box.x + box.width - 9, y: box.y + box.height - 9 },
		{ x: box.x + box.width - 9, y: box.y + 8 },
		{ x: box.x + 8, y: box.y + 8 },
	].filter((p) => p.x < box.x + drawn.x - 16 || p.x > box.x + drawn.x + drawn.width + 16 || p.y < box.y + drawn.y - 16 || p.y > box.y + drawn.y + drawn.height + 16);
	for (const spot of spots) {
		if ((await page.evaluate(pointerAt, { box, point: spot })) !== 'canvas') continue;
		await page.mouse.click(spot.x, spot.y);
		const pressed = await readCanvases(page, box);
		if ('failed' in pressed) return pressed;
		const away = changedPixels(escaped.png, pressed.png);
		const a = away.around;
		if (!a) continue;
		if (a.x < drawn.x || a.y < drawn.y || a.x + a.width > drawn.x + drawn.width || a.y + a.height > drawn.y + drawn.height) return { failed: 'a press on an empty spot drew there, and Escape changed nothing: no selection is painted' };
		return { ...away, how: `which a press at (${spot.x}, ${spot.y}) took away` };
	}
	return { failed: 'neither Escape nor a press on an empty spot changed the canvas: no selection is painted' };
}

const FOLLOW_STEPS = 8;
const FOLLOW_AT_ONCE = 3;

async function followOnce(browser: Browser, env: SideEnv, route: string, viewport: Viewport, journey: DrawingJourney, gesture: FollowUp): Promise<FollowSide> {
	const session = await openSession(browser, env, route, viewport);
	try {
		const page = session.page;
		if (journey.tool) {
			const used = await perform(page, { action: 'click', target: journey.tool }).then(() => undefined, (error: Error) => error.message.split('\n')[0]!);
			if (used) return { failed: `${describeTarget(journey.tool)} could not be used: ${used}` };
		}
		if ((await page.evaluate(pointerAt, { box: journey.box, point: journey.from })) !== 'canvas') return { failed: 'no canvas where the drawing starts' };
		await drag(page, journey);
		const drawn = await readCanvases(page, journey.box);
		if ('failed' in drawn) return { failed: drawn.failed };
		const at = await page.evaluate(pointerAt, { box: journey.box, point: gesture.from });
		if (at !== 'canvas') return { failed: `the pointer reaches ${at} where the gesture starts, not the canvas` };
		// The drawing's own save lands before the count the gesture's is told by, and the gesture's before it is read.
		const writes = await settledWrites(page);
		if (gesture.kind === 'double-click') await page.mouse.dblclick(gesture.from.x, gesture.from.y);
		else await drag(page, { from: gesture.from, to: gesture.to!, steps: FOLLOW_STEPS });
		const after = await readCanvases(page, journey.box);
		if ('failed' in after) return { failed: after.failed };
		const stored = (await settledWrites(page)) > writes;
		return { drawn: drawn.png, after: after.png, ...(stored ? { stored: true as const } : {}), ...(drawn.settled && after.settled ? {} : { unsettled: true as const }) };
	} finally {
		await session.close();
	}
}

async function followAll(browser: Browser, envs: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewport: Viewport, journey: DrawingJourney): Promise<NonNullable<DrawingRow['followed']>> {
	const gestures = journey.followUps ?? [];
	const out: { olds: FollowSide[]; next: FollowSide }[] = [];
	const failed = (error: Error): FollowSide => ({ failed: error.message.split('\n')[0]! });
	for (let i = 0; i < gestures.length; i += FOLLOW_AT_ONCE) {
		const batch = gestures.slice(i, i + FOLLOW_AT_ONCE);
		out.push(
			...(await Promise.all(
				batch.map(async (g) => {
					const [a, b, next] = await Promise.all([envs.old, envs.old, envs.new].map((env) => followOnce(browser, env, route, viewport, journey, g).catch(failed)));
					return { olds: [a!, b!], next: next! };
				}),
			)),
		);
	}
	return out;
}

/** The journey on a fresh page of one side. */
export async function drawOnce(browser: Browser, env: SideEnv, route: string, viewport: Viewport, journey: DrawingJourney): Promise<DrawingSide> {
	const session = await openSession(browser, env, route, viewport);
	try {
		const page = session.page;
		if (journey.tool) {
			const used = await perform(page, { action: 'click', target: journey.tool }).then(() => undefined, (error: Error) => error.message.split('\n')[0]!);
			if (used) return { failed: `${describeTarget(journey.tool)} could not be used: ${used}` };
		}
		const at = await page.evaluate(pointerAt, { box: journey.box, point: journey.from });
		if (at !== 'canvas') return { failed: `no canvas where the drag starts, at (${journey.from.x}, ${journey.from.y}): the pointer reaches ${at}` };
		const before = await readCanvases(page, journey.box);
		if ('failed' in before) return { failed: before.failed };
		await drag(page, journey);
		const after = await readCanvases(page, journey.box);
		if ('failed' in after) return { failed: after.failed };
		const drawn = { before: before.png, after: after.png, ...(before.settled && after.settled ? {} : { unsettled: true as const }) };
		if (!journey.reload) return drawn;
		const reloaded = await session.cycle([], 'reload').catch((error: Error) => error);
		if (reloaded instanceof Error || reloaded.failed) return { ...drawn, reloaded: { failed: `the reload failed: ${reloaded instanceof Error ? reloaded.message.split('\n')[0] : reloaded.failed}` } };
		return { ...drawn, reloaded: { added: reloaded.added, removed: reloaded.removed } };
	} finally {
		await session.close();
	}
}

/** Chooses the drawing journey on the old page, then runs it on two fresh old pages and a new one at once. */
export async function observeDrawing(browser: Browser, envs: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewport: Viewport): Promise<DrawingRow> {
	const { journey, tried } = await exploreDrawing(browser, envs.old, route, viewport);
	if (!journey) return { tried, olds: [] };
	const [a, b, next] = await Promise.all([drawOnce(browser, envs.old, route, viewport, journey), drawOnce(browser, envs.old, route, viewport, journey), drawOnce(browser, envs.new, route, viewport, journey)]);
	const drewAlike = a.after && next.after && !changed(a.after, next.after);
	const followed = journey.followUps?.length && drewAlike ? await followAll(browser, envs, route, viewport, journey) : undefined;
	return { journey, tried, olds: [a, b], next, ...(followed ? { followed } : {}) };
}

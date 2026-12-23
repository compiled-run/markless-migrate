// rrweb's player in an element of the page. Sizes are the original's (ReplayPlayer.tsx): as wide as there is room for,
// a recording made on a phone no higher than the window. The player has no way to be resized, so a new size makes a new one.
import { getReplayPlayerEvents, getReplayViewport } from '@/lib/replay';

const FLAT = 9 / 16;

function sizeOf(events: any[], room: number) {
	const viewport = getReplayViewport(events);
	const ratio = viewport ? viewport.height / viewport.width : FLAT;
	const portrait = !!viewport && ratio > 1;
	const phone = matchMedia('(max-width: 767px)').matches;
	const mobile = matchMedia('(max-width: 1023px)').matches;
	const fitted = Math.min(Math.max(ratio, FLAT), portrait ? 2.25 : 1.5);
	const most = Math.max(240, Math.round(innerHeight * (phone ? 0.55 : mobile ? 0.6 : 0.88)));
	const wide = phone ? 360 : mobile ? 640 : 1024;
	const width = Math.min(wide, room || wide);
	const height = Math.round(width * fitted);
	return portrait && height > most
		? { width: Math.max(1, Math.round(most / fitted)), height: most }
		: { width, height };
}

const timeOf = (events: readonly any[]) => events[0]?.timestamp;

// A behaviour in a part that arrives late is started twice, and the first is never told to go (LOG 59)
const running = new WeakMap<HTMLElement, () => void>();

/** Plays what was recorded; says `broken` when nothing can be played. */
export const replayPlayer = (recorded: readonly unknown[]) => (room: HTMLElement) => {
	running.get(room)?.();
	const frame = room.firstElementChild as HTMLElement;
	const box = frame.firstElementChild as HTMLElement;
	let events = getReplayPlayerEvents(recorded as any[]);
	let player: { $destroy?: () => void } | null = null;
	let shown = '';
	const clear = () => {
		try {
			player?.$destroy?.();
		} catch {
			// The player may trip over itself while it is taken down; it is gone all the same
		}
		player = null;
		box.replaceChildren();
	};
	const show = async (again = false) => {
		const { width, height } = sizeOf(events, room.clientWidth);
		const wanted = `${width}x${height}`;
		if (!again && wanted === shown) return;
		shown = wanted;
		clear();
		const broken = events.length < 2;
		frame.toggleAttribute('data-broken', broken);
		frame.style.width = `${width}px`;
		frame.style.height = `${broken ? height : height + 80}px`;
		if (broken) return;
		const mine = events;
		try {
			const [{ default: Player }] = await Promise.all([
				import('rrweb-player'),
				import('rrweb-player/dist/style.css'),
			]);
			if (mine !== events || wanted !== shown || !room.isConnected) return;
			player = new Player({
				target: box,
				props: {
					events: events as any,
					width,
					height,
					autoPlay: false,
					showController: true,
					speedOption: [1, 2, 4, 8],
					useVirtualDom: false,
					showWarning: false,
				},
			}) as { $destroy?: () => void };
		} catch {
			clear();
			frame.toggleAttribute('data-broken', true);
		}
	};
	const observer = new ResizeObserver(() => void show());
	observer.observe(room);
	const destroy = () => {
		observer.disconnect();
		shown = '';
		clear();
	};
	running.set(room, destroy);
	return {
		update(next: readonly unknown[]) {
			// The same recording asked for again goes on playing
			if (next.length === recorded.length && timeOf(next) === timeOf(recorded)) return;
			recorded = next;
			events = getReplayPlayerEvents(next as any[]);
			void show(true);
		},
		destroy,
	};
};

/** Tells an element (`stepped`: -1 or 1) that an arrow key asks for the recording before or after this one. */
export const onArrows = (element: HTMLElement): (() => void) => {
	const tell = (event: KeyboardEvent) => {
		const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (!step || event.defaultPrevented || event.isComposing) return;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !element.isConnected) return;
		const field =
			'input, textarea, select, [contenteditable="true"], [role="listbox"], [role="menu"], [role="slider"]';
		if ((event.target as HTMLElement).closest?.(field)) return;
		if (!element.dispatchEvent(new CustomEvent('stepped', { detail: step, cancelable: true })))
			event.preventDefault();
	};
	addEventListener('keydown', tell);
	return () => removeEventListener('keydown', tell);
};

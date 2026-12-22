// A deal's dialog is there before it is pressed. The board asks for the dialogs of the cards in view, a few in each request
// (pages/deals/ahead/[ids].tsrx), and for one pointed at or pressed down on at once; each comes whole: details, contacts,
// description, notes, pictures. Opened, the dialog has all of it in its first frame, as drawn by the server; the page of
// its address follows and is put in its place, with the handlers. Until then what is typed, scrolled or pressed in it is
// remembered. Not there yet, the dialog has its final size and what the board knows, and the rest comes in one piece.
import { withoutMarks } from './drawn.ts';

/** A visitor may ask for only so much in a minute (deploy/spend-guard): some 30 cards in view are three requests. */
const AT_ONCE = 12;
const TOGETHER = 3;
/** Asked for again when pointed at. */
const FRESH = 30_000;
/** Asked for again with the next look at the board. What was written here is, at once. */
const OLD = 300_000;
/** What comes late waits this long for its pictures, to come with them. */
const PICTURES = 250;
const CARD = '[data-rfd-draggable-id]';

interface Held {
	readonly content: HTMLElement;
	readonly at: number;
}
const held = new Map<number, Held>();
const onTheWay = new Map<number, Promise<HTMLElement | undefined>>();
/** Asked for by itself, and not there yet. */
const alone = new Set<number>();
let clock = 0;
let allDropped = 0;
const dropped = new Map<number, number>();

/** What the dialog of a deal holds, but for its Close. */
function contentOf(dialog: Element): HTMLElement {
	const content = withoutMarks(dialog);
	content.querySelector(':scope > [data-slot="dialog-close"]')?.remove();
	return content;
}

function ask(ids: readonly number[], priority: RequestPriority): void {
	const began = ++clock;
	const answer = (async () => {
		const response = await fetch(`/_markless/fragment/deals/ahead/${ids.join(',')}`, { credentials: 'same-origin', priority, headers: priority === 'low' ? { purpose: 'prefetch' } : {} });
		if (!response.ok || response.redirected) return;
		const page = new DOMParser().parseFromString(await response.text(), 'text/html');
		for (const one of page.querySelectorAll<HTMLElement>('[data-deal-ahead]')) {
			const id = Number(one.dataset.dealAhead);
			const dialog = one.querySelector('[role="dialog"]');
			// Written to while it was on its way: it may be from before.
			if (dialog && began > Math.max(allDropped, dropped.get(id) ?? 0)) held.set(id, { content: contentOf(dialog), at: Date.now() });
		}
	})().catch(() => {});
	for (const id of ids) {
		if (ids.length === 1) alone.add(id);
		const mine = answer.then(() => {
			if (ids.length === 1) alone.delete(id);
			if (onTheWay.get(id) === mine) onTheWay.delete(id);
			return held.get(id)?.content;
		});
		onTheWay.set(id, mine);
	}
}
const fresh = (id: number, within = FRESH) => Date.now() - (held.get(id)?.at ?? 0) < within;
const want = (id: number) => {
	if (!fresh(id) && !onTheWay.has(id)) ask([id], 'high');
};
/** Pressed: not after the others it was asked for with. */
const wantNow = (id: number) => {
	if (!held.has(id) && !alone.has(id)) ask([id], 'high');
};

/** On the element around the board: asks ahead. */
export function askAhead(): () => void {
	let timer = 0;
	let gone = false;
	/** On the screen or half a screen below it, from the top down, across the columns. */
	const inView = () => [...document.querySelectorAll<HTMLElement>(CARD)]
		.map((card) => ({ card, box: card.getBoundingClientRect() }))
		.filter(({ box }) => box.bottom > 0 && box.top < innerHeight * 1.5)
		.sort((a, b) => a.box.top - b.box.top)
		.map(({ card }) => card);
	const look = async () => {
		const ids = inView().map((card) => Number(card.dataset.rfdDraggableId)).filter((id) => !fresh(id, OLD) && !onTheWay.has(id));
		if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
		for (let i = 0; i < ids.length && !gone; i += AT_ONCE * TOGETHER) {
			const some = ids.slice(i, i + AT_ONCE * TOGETHER).filter((id) => !fresh(id, OLD) && !onTheWay.has(id));
			for (let j = 0; j < some.length; j += AT_ONCE) ask(some.slice(j, j + AT_ONCE), 'low');
			await Promise.all(some.map((id) => onTheWay.get(id)));
		}
	};
	const soon = (ms = 150) => {
		clearTimeout(timer);
		timer = window.setTimeout(() => void look(), ms);
	};
	const cardOf = (event: Event) => Number((event.target as Element).closest?.<HTMLElement>(CARD)?.dataset.rfdDraggableId ?? 0);
	let hover = 0;
	const over = (event: Event) => {
		clearTimeout(hover);
		const id = cardOf(event);
		// Not each card the pointer crosses on its way.
		if (id) hover = window.setTimeout(want, 40, id);
	};
	const down = (event: Event) => {
		const id = cardOf(event);
		if (id) wantNow(id);
	};
	/** Something was written here: a deal's own dialog, or whatever any of them shows. */
	const wrote = (event: Event) => {
		const id = Number(/^\/api\/rest\/deals\?id=eq\.(\d+)$/.exec((event as CustomEvent<string>).detail)?.[1] ?? 0);
		if (id) {
			held.delete(id);
			dropped.set(id, ++clock);
			onTheWay.delete(id);
		} else {
			held.clear();
			allDropped = ++clock;
			onTheWay.clear();
		}
		soon();
	};
	const scrolled = () => soon();
	addEventListener('atomicwrote', wrote);
	addEventListener('scroll', scrolled, { passive: true });
	document.addEventListener('pointerover', over, { passive: true });
	document.addEventListener('pointerdown', down, { passive: true, capture: true });
	document.addEventListener('focusin', over);
	soon(30);
	return () => {
		gone = true;
		clearTimeout(timer);
		clearTimeout(hover);
		removeEventListener('atomicwrote', wrote);
		removeEventListener('scroll', scrolled);
		document.removeEventListener('pointerover', over);
		document.removeEventListener('pointerdown', down, { capture: true });
		document.removeEventListener('focusin', over);
	};
}

/** On the dialogs' element: fills one as it opens, before it is painted (`attach` is not run for what the browser draws). */
export function fillOpened(dialogs: HTMLElement): () => void {
	const filled = new WeakSet<Element>();
	const watch = new MutationObserver(() => {
		const host = dialogs.querySelector<HTMLElement>('[data-deal]');
		if (!host || filled.has(host)) return;
		filled.add(host);
		fill(host);
	});
	watch.observe(dialogs, { childList: true, subtree: true });
	return () => watch.disconnect();
}

async function withPictures(content: HTMLElement | undefined): Promise<HTMLElement | undefined> {
	const there = [...(content?.querySelectorAll('img') ?? [])].filter((picture) => picture.src).map((picture) => picture.decode().catch(() => {}));
	if (there.length) await Promise.race([Promise.all(there), new Promise((done) => setTimeout(done, PICTURES))]);
	return content;
}

/** What an opened dialog holds until its page is there. `data-deal`: which. */
function fill(host: HTMLElement): void {
	const id = Number(host.dataset.deal);
	const dialog = host.closest<HTMLElement>('[role="dialog"]');
	if (!dialog) return;
	const put = (content: HTMLElement) => {
		// Itself, whose pictures are drawn already; a copy is kept for the next time.
		const copy = content.cloneNode(true) as HTMLElement;
		host.replaceChildren(...content.childNodes);
		const kept = held.get(id);
		if (kept?.content === content) held.set(id, { ...kept, content: copy });
		dialog.style.minHeight = '';
	};
	const ready = held.get(id);
	if (ready) put(ready.content);
	else {
		// Nearly every deal's dialog is as high as it may be.
		dialog.style.minHeight = '90%';
		const waiting = [onTheWay.get(id)];
		wantNow(id);
		waiting.push(onTheWay.get(id));
		for (const one of new Set(waiting)) void one?.then(withPictures).then((content) => content && host.isConnected && !dialog.querySelector('#note-text') && put(content));
	}

	// The page's own dialog takes over what was done in this one.
	let top = 0;
	let pressed = -1;
	const scroll = () => (top = dialog.scrollTop);
	const click = (event: Event) => {
		const button = (event.target as Element).closest('button');
		if (!button || !host.contains(button)) return;
		event.preventDefault();
		event.stopPropagation();
		pressed = [...dialog.querySelectorAll('button')].indexOf(button);
	};
	dialog.addEventListener('scroll', scroll, { passive: true });
	host.addEventListener('click', click, true);
	const takeOver = new MutationObserver(() => {
		if (host.isConnected) return;
		takeOver.disconnect();
		const now = document.querySelector<HTMLElement>('#deal-dialogs [role="dialog"]');
		if (!now || !location.pathname.startsWith(`/deals/${id}`)) return;
		if (now.scrollTop !== top) now.scrollTop = top;
		const [was, note] = [host, now].map((el) => el.querySelector<HTMLTextAreaElement>('#note-text'));
		if (was?.value && note && !note.value) {
			note.value = was.value;
			note.focus({ preventScroll: true });
		}
		// Its handlers are there some 15 ms after it.
		if (pressed >= 0) setTimeout(() => now.querySelectorAll('button')[pressed]?.click(), 60);
	});
	takeOver.observe(document.body, { childList: true, subtree: true });
}

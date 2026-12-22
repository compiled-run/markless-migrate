// Dragging a deal card on the board (acrm/deals/DealListContent.tsx over @hello-pangea/dnd 18), with the mouse (after 5 px),
// a finger (held for 120 ms) or the keyboard (space lifts and drops, the arrows move, escape puts it back). The card
// itself follows, the others make room, each column it is over is marked, and every step is said to screen readers in the
// library's words. A drop elsewhere sends `dealmove` {deal, from, to (stages), at (the deal whose place it takes),
// }: the card stands in its new place at once, the board writes it (`saveMove`) and draws itself again. Moves can follow each other as fast
// as a hand makes them: they are written one after another, and the board is drawn again once, when none is left and no
// card is held.
// `updateDealStage` writes the move as the original does: one update a deal whose index shifts, then the moved deal.
import { getList, update } from './data.ts';
import { compactMoney } from './deals.ts';
import { navigate } from '@markless/router';
import { redrawing, refresh } from './refresh.ts';

const OUT_OF_THE_WAY = '0.2s cubic-bezier(0.2, 0, 0, 1)';
const HELP = `
  Press space bar to start a drag.
  When dragging you can use the arrow keys to move the item around and escape to cancel.
  Some screen readers may require you to be in focus mode or to use your pass through key
`;
export const DRAG_HELP_ID = 'rfd-hidden-text-deals';
const SAID_STYLE = 'position: absolute; width: 1px; height: 1px; margin: -1px; border: 0px; padding: 0px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); clip-path: inset(100%);';
// While a card is dragged: no card takes the pointer, nothing is selected.
const DRAGGING_STYLE = `[data-rfd-draggable-id] { pointer-events: none; } body { cursor: grabbing; user-select: none; -webkit-user-select: none; overflow-anchor: none; }`;

/** Places are measured once, as the card is lifted, on the page (not the window). */
interface Box {
	el: HTMLElement;
	top: number;
	bottom: number;
	left: number;
	right: number;
}
interface Column extends Box {
	stage: string;
	/** Without the card that is dragged. */
	cards: Box[];
}
interface Spot {
	column: Column;
	index: number;
}
interface Drag {
	card: HTMLElement;
	deal: string;
	by: 'keyboard' | 'pointer';
	height: number;
	/** The card's place on the page when lifted, and in the window. */
	home: Box;
	client: { top: number; left: number };
	from: Spot;
	at: Spot | null;
	offset: { x: number; y: number };
	columns: Column[];
	placeholders: Map<Column, HTMLElement>;
	style: HTMLElement;
	focused: boolean;
}

const boxOf = (el: HTMLElement): Box => {
	const r = el.getBoundingClientRect();
	return { el, top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left + scrollX, right: r.right + scrollX };
};
const middle = (b: { top: number; bottom: number }) => (b.top + b.bottom) / 2;
const within = (start: number, end: number) => (x: number) => x >= start && x <= end;

const place = (from: Spot, to: Spot) =>
	from.column === to.column
		? `
      You have moved the item from position ${from.index + 1}
      to position ${to.index + 1}
    `
		: `
    You have moved the item from position ${from.index + 1}
    in list ${from.column.stage}
    to list ${to.column.stage}
    in position ${to.index + 1}
  `;
const returned = (from: Spot) => `
  The item has returned to its starting position
  of ${from.index + 1}
`;

/** Moves not written yet, and whether a card is held or pressed: until both are over the board is not drawn again. */
let unsaved = 0;
let holding = false;
/** The board shows something the server has not drawn. */
let owed = false;
let writing: Promise<void> = Promise.resolve();
const redraw = () => {
	if (!owed || unsaved || holding) return;
	owed = false;
	void refresh();
};
const hold = () => {
	holding = true;
	if (!redrawing()) return;
	// A page on its way would be put under the hand: asking for the address shown lets it go. It is owed again.
	owed = true;
	void navigate(location.pathname + location.search, { replace: true, scroll: false });
};
const letGo = () => {
	holding = false;
	redraw();
};
export function saveMove(deal: number, from: string, to: string, at: number | null): void {
	unsaved++;
	owed = true;
	const write = writing.then(() => updateDealStage(deal, from, to, at));
	// One that fails is said (lib/layout-root.ts) and does not hold up the next; the board then shows what is stored.
	writing = write.catch(() => {}).then(() => {
		unsaved--;
		redraw();
	});
	void write;
}

/** How many boards are on the page: one drawn again takes over the texts below from the one before. */
let boards = 0;
const SAID_ID = 'rfd-announcement-deals';
const announcer = () => {
	if (!document.getElementById(SAID_ID)) {
		const help = document.createElement('div');
		help.id = DRAG_HELP_ID;
		help.textContent = HELP;
		help.style.display = 'none';
		const said = document.createElement('div');
		said.id = SAID_ID;
		said.setAttribute('aria-live', 'assertive');
		said.setAttribute('aria-atomic', 'true');
		said.style.cssText = SAID_STYLE;
		document.body.append(help, said);
	}
	return (text: string) => (document.getElementById(SAID_ID)!.textContent = text);
};

/** A column's sum, over its cards as they stand. */
const total = (column: HTMLElement) => {
	const sum = [...column.querySelectorAll<HTMLElement>('[data-amount]')].reduce((all, card) => all + Number(card.dataset.amount), 0);
	const line = column.previousElementSibling?.querySelector('p');
	if (line) line.textContent = compactMoney(sum, column.dataset.currency);
};

export const dragDeals = (board: HTMLElement) => {
	boards++;
	const say = announcer();

	let drag: Drag | null = null;
	let dropping = false;
	/** Ends what listens for the current press or drag. */
	let release = () => {};

	const cardAt = (event: Event) => {
		const card = (event.target as Element | null)?.closest?.<HTMLElement>('[data-rfd-draggable-id]');
		return card && board.contains(card) && !drag && !event.defaultPrevented ? card : null;
	};
	const after = (d: Drag, column: Column, index: number) => column === d.from.column && index >= d.from.index;

	const lift = (card: HTMLElement, by: Drag['by']) => {
		const columns = [...board.querySelectorAll<HTMLElement>('[data-rfd-droppable-id]')].map((el): Column => {
			const box = boxOf(el);
			return { ...box, top: box.top - parseFloat(getComputedStyle(el).marginTop), stage: el.dataset.rfdDroppableId!, cards: [...el.querySelectorAll<HTMLElement>('[data-rfd-draggable-id]')].map(boxOf) };
		});
		const column = columns.find((c) => c.el.contains(card))!;
		const index = column.cards.findIndex((c) => c.el === card);
		const [home] = column.cards.splice(index, 1);
		const r = card.getBoundingClientRect();
		const style = document.createElement('style');
		style.textContent = DRAGGING_STYLE;
		document.head.append(style);
		drag = { card, deal: card.dataset.rfdDraggableId!, by, height: r.height, home: home!, client: { top: r.top, left: r.left }, from: { column, index }, at: { column, index }, offset: { x: 0, y: 0 }, columns, placeholders: new Map(), style, focused: document.activeElement === card };
		Object.assign(card.style, { position: 'fixed', top: `${r.top}px`, left: `${r.left}px`, boxSizing: 'border-box', width: `${r.width}px`, height: `${r.height}px`, zIndex: '5000', transition: by === 'keyboard' ? `transform ${OUT_OF_THE_WAY}, opacity ${OUT_OF_THE_WAY}` : `opacity ${OUT_OF_THE_WAY}` });
		const look = card.querySelector('[data-slot="card"]');
		look?.classList.remove('shadow-sm', 'hover:shadow-md');
		look?.classList.add('opacity-90', 'transform', 'rotate-1', 'shadow-lg');
		keepPlace(drag, column, false);
		makeRoom(drag, false);
		say(`
  You have lifted an item in position ${index + 1}
`);
	};

	/** An empty box at the column's end, as high as the card. */
	const keepPlace = (d: Drag, column: Column, slowly: boolean) => {
		const box = document.createElement('div');
		box.style.cssText = `display: block; box-sizing: border-box; width: ${d.home.right - d.home.left}px; height: ${slowly ? 0 : d.height}px; margin: 0px; flex-shrink: 0; flex-grow: 0; pointer-events: none; transition: ${slowly ? `height ${OUT_OF_THE_WAY}, width ${OUT_OF_THE_WAY}, margin ${OUT_OF_THE_WAY}` : 'none'};`;
		column.el.append(box);
		d.placeholders.set(column, box);
		if (slowly) requestAnimationFrame(() => (box.style.height = `${d.height}px`));
	};
	const makeRoom = (d: Drag, slowly = true) => {
		for (const column of d.columns) {
			const over = d.at?.column === column;
			column.el.classList.toggle('bg-muted', over);
			if (over && !d.placeholders.has(column)) keepPlace(d, column, true);
			if (!over && column !== d.from.column && d.placeholders.has(column)) {
				const box = d.placeholders.get(column)!;
				d.placeholders.delete(column);
				box.style.height = '0px';
				setTimeout(() => box.remove(), 200);
			}
			column.cards.forEach((c, i) => {
				c.el.style.transition = slowly ? `transform ${OUT_OF_THE_WAY}` : 'none';
				const seen = c.top - d.height < scrollY + innerHeight && c.bottom > scrollY;
				c.el.style.transform = over && seen && i >= d.at!.index ? `translate(0px, ${d.height}px)` : '';
			});
		}
	};
	const follow = (d: Drag, x: number, y: number) => {
		d.offset = { x, y };
		d.card.style.transform = x || y ? `translate(${x}px, ${y}px)` : '';
	};
	const goTo = (d: Drag, at: Spot | null) => {
		if (at?.column === d.at?.column && at?.index === d.at?.index) return;
		d.at = at;
		makeRoom(d);
		say(at ? place(d.from, at) : 'You are over an area that cannot be dropped on');
	};
	/** Where on the page the card stands when it is at a place: against the first card that made room, or the last one. */
	const topAt = (d: Drag, { column, index }: Spot): number => {
		const next = column.cards[index];
		if (next) return after(d, column, index) ? next.top - d.height : next.top;
		const last = column.cards.at(-1);
		if (column === d.from.column && d.from.index === column.cards.length) return d.home.top;
		if (!last) return column.el.getBoundingClientRect().top + scrollY;
		return after(d, column, column.cards.length - 1) ? last.bottom - d.height : last.bottom;
	};
	/** A place on the page as an offset of the lifted card, which is fixed in the window. */
	const offsetOf = (d: Drag, at: Spot) => ({ x: at.column.left - scrollX - d.client.left, y: topAt(d, at) - scrollY - d.client.top });

	const end = (reason: 'DROP' | 'CANCEL') => {
		release();
		release = () => {};
		const d = drag;
		if (!d) return letGo();
		if (dropping) return;
		dropping = true;
		const to = reason === 'DROP' ? d.at : null;
		if (!to) {
			d.at = d.from;
			makeRoom(d);
		}
		const same = to?.column === d.from.column && to?.index === d.from.index;
		const target = to && !same ? offsetOf(d, to) : { x: d.home.left - scrollX - d.client.left, y: d.home.top - scrollY - d.client.top };
		const way = Math.hypot(target.x - d.offset.x, target.y - d.offset.y);
		const finish = () => {
			say(reason === 'CANCEL' ? `
      Movement cancelled.
      ${returned(d.from)}
    ` : to ? `
      You have dropped the item.
      ${place(d.from, to)}
    ` : `
    The item has been dropped while not over a drop area.
    ${returned(d.from)}
  `);
			d.style.remove();
			if (!to || same) return void (settle(d), letGo());
			// the deal at that position on the board before the move (the original's `destinationDeal`), if any
			const before = [...to.column.el.querySelectorAll<HTMLElement>('[data-rfd-draggable-id]')][to.index];
			settle(d, to);
			board.dispatchEvent(new CustomEvent('dealmove', { detail: { deal: Number(d.deal), from: d.from.column.stage, to: to.column.stage, at: before ? Number(before.dataset.rfdDraggableId) : null } }));
			letGo();
		};
		if (way < 1) return finish();
		const seconds = (0.33 + 0.22 * Math.min(way / 1500, 1)) * (reason === 'CANCEL' ? 0.6 : 1);
		d.card.style.transition = `transform ${seconds.toFixed(2)}s cubic-bezier(.2,1,.1,1)`;
		d.card.style.zIndex = '4500';
		follow(d, target.x, target.y);
		setTimeout(finish, seconds * 1000);
	};
	/** Puts everything down: the card where it was, or in its new place, before the server's page says the same. */
	const settle = (d: Drag, to?: Spot) => {
		for (const box of d.placeholders.values()) box.remove();
		for (const column of d.columns) {
			column.el.classList.remove('bg-muted');
			for (const { el } of column.cards) el.style.transition = el.style.transform = '';
		}
		for (const name of ['position', 'top', 'left', 'box-sizing', 'width', 'height', 'z-index', 'transition', 'transform']) d.card.style.removeProperty(name);
		const look = d.card.querySelector('[data-slot="card"]');
		look?.classList.remove('opacity-90', 'transform', 'rotate-1', 'shadow-lg');
		look?.classList.add('shadow-sm', 'hover:shadow-md');
		if (to) {
			to.column.el.insertBefore(d.card, to.column.cards[to.index]?.el ?? null);
			for (const { el } of [d.from.column, to.column]) total(el);
		}
		drag = null;
		dropping = false;
		if (d.focused) document.querySelector<HTMLElement>(`[data-rfd-draggable-id="${d.deal}"]`)?.focus({ preventScroll: true });
	};

	// The keyboard.
	/** The column beside, at the nearest of its cards in view; one with cards but none in view is passed by. */
	const beside = (d: Drag, forward: boolean): Spot | null => {
		const here = d.at!.column;
		const span = (c: Column) => within(c.top, c.bottom);
		const column = d.columns
			.filter((c) => c !== here && (forward ? c.right > here.right : c.left < here.left))
			.filter((c) => c.bottom > scrollY && c.top < scrollY + innerHeight && c.right > scrollX && c.left < scrollX + innerWidth)
			.filter((c) => span(here)(c.top) || span(here)(c.bottom) || span(c)(here.top) || span(c)(here.bottom))
			.sort((a, b) => (forward ? a.left - b.left : b.left - a.left))[0];
		if (!column) return null;
		const center = middle(d.home) + (d.client.top + scrollY + d.offset.y - d.home.top);
		const cards = column.cards.map((c, index) => ({ index, center: middle(c), shown: { top: c.top - (after(d, column, index) ? d.height : 0), bottom: c.bottom - (after(d, column, index) ? d.height : 0) }, own: false }));
		if (column === d.from.column) cards.splice(d.from.index, 0, { index: d.from.index, center: middle(d.home), shown: d.home, own: true });
		if (!cards.length) return { column, index: 0 };
		const near = cards.filter((c) => c.shown.top >= scrollY && c.shown.bottom <= scrollY + innerHeight).sort((a, b) => Math.abs(middle(a.shown) - center) - Math.abs(middle(b.shown) - center))[0];
		if (!near) return null;
		// counted as the column stands with the card in it, where it came from it
		const position = near.index + (!near.own && after(d, column, near.index) ? 1 : 0);
		return { column, index: Math.min(near.own || center <= near.center ? position : position + 1, column.cards.length) };
	};
	const step = (key: string) => {
		const d = drag!;
		const { column, index } = d.at!;
		let at: Spot | null;
		if (key === 'ArrowUp' || key === 'ArrowDown') {
			const next = index + (key === 'ArrowDown' ? 1 : -1);
			at = next < 0 || next > column.cards.length ? null : { column, index: next };
		} else at = beside(d, key === 'ArrowRight');
		if (!at) return;
		const y = topAt(d, at) - scrollY;
		// a place out of view: the page moves under the card
		if (y < 0 || y + d.height > innerHeight) scrollBy({ top: y - (d.client.top + d.offset.y), behavior: 'instant' });
		goTo(d, at);
		const { x, y: down } = offsetOf(d, at);
		follow(d, x, down);
	};
	const onKeys = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			end('CANCEL');
		} else if (event.key === ' ') {
			event.preventDefault();
			end('DROP');
		} else if (event.key.startsWith('Arrow')) {
			event.preventDefault();
			step(event.key);
		} else if (['PageUp', 'PageDown', 'Home', 'End', 'Enter', 'Tab'].includes(event.key)) event.preventDefault();
	};
	const listen = (pairs: [string, (event: any) => void][]) => {
		for (const [name, fn] of pairs) addEventListener(name, fn, { capture: true, passive: false });
		return () => {
			for (const [name, fn] of pairs) removeEventListener(name, fn, true);
		};
	};
	const cancel = () => end('CANCEL');
	const keydown = (event: KeyboardEvent) => {
		const card = event.key === ' ' ? cardAt(event) : null;
		if (!card) return;
		event.preventDefault();
		release();
		hold();
		lift(card, 'keyboard');
		// lifted within a quarter of the window's height of its edge, it moves the page by a pixel, and is placed anew
		const d = drag!;
		const center = d.client.top + d.height / 2;
		const before = scrollY;
		if (Math.min(center, innerHeight - center) < innerHeight / 4) scrollBy({ top: center < innerHeight / 2 ? -1 : 1, behavior: 'instant' });
		if (scrollY !== before) follow(d, 0, offsetOf(d, d.from).y);
		release = listen([['keydown', onKeys], ...['mousedown', 'mouseup', 'click', 'touchstart', 'resize', 'wheel', 'visibilitychange'].map((name): [string, () => void] => [name, cancel])]);
	};

	// The mouse and the finger.
	/** The place under the card at this offset: the column it covers most of, before the card whose middle it passed. */
	const under = (d: Drag, x: number, y: number): Spot | null => {
		const box = { top: d.client.top + scrollY + y, bottom: d.client.top + scrollY + y + d.height, left: d.client.left + scrollX + x, right: d.client.left + scrollX + x + d.home.right - d.home.left };
		const center = { x: (box.left + box.right) / 2, y: middle(box) };
		const start = { x: (d.home.left + d.home.right) / 2, y: middle(d.home) };
		const column = d.columns
			.filter((c) => {
				// a column the card was brought to has grown by it
				const bottom = c === d.at?.column && c !== d.from.column ? Math.max(c.bottom, c.top + c.cards.reduce((sum, k) => sum + k.bottom - k.top, d.height)) : c.bottom;
				if (box.left >= c.right || box.right <= c.left || box.top >= bottom || box.bottom <= c.top) return false;
				const inside = within(c.left, c.right);
				if (inside(center.x) && within(c.top, bottom)(center.y)) return true;
				if (!inside(box.left) && !inside(box.right)) return true;
				return inside(box.left) ? box.left < (c.left + c.right) / 2 : box.right > (c.left + c.right) / 2;
			})
			.sort((a, b) => Math.hypot((b.left + b.right) / 2 - start.x, center.y - start.y) - Math.hypot((a.left + a.right) / 2 - start.x, center.y - start.y))[0];
		if (!column) return null;
		const index = column.cards.findIndex((c, i) => {
			const moved = column === d.at?.column && i >= d.at.index;
			const shift = after(d, column, i) ? -d.height : 0;
			return moved ? box.bottom <= middle(c) + shift + d.height : box.top < middle(c) + shift;
		});
		return { column, index: index < 0 ? column.cards.length : index };
	};
	/** Follows a pressed pointer until it is let go. `ready`: whether this much movement lifts the card. */
	const press = (card: HTMLElement, x0: number, y0: number, ready: (dx: number, dy: number) => boolean) => {
		let last = { x: x0, y: y0 };
		let frame = 0;
		let started = 0;
		const draw = () => {
			if (!drag || dropping) return;
			follow(drag, last.x - x0, last.y - y0);
			goTo(drag, under(drag, last.x - x0, last.y - y0));
		};
		// within a quarter of the window's height of its edge the page scrolls, the faster the nearer
		const scroll = () => {
			frame = requestAnimationFrame(scroll);
			const near = Math.min(last.y, innerHeight - last.y) / innerHeight;
			if (near >= 0.25) return void (started = 0);
			started ||= performance.now();
			const ran = performance.now() - started;
			const speed = 28 * Math.min((0.25 - near) / 0.2, 1) ** 2 * (ran < 360 ? 0 : Math.min((ran / 1200) ** 2, 1));
			const before = scrollY;
			scrollBy({ top: (last.y < innerHeight / 2 ? -1 : 1) * Math.max(speed, 1), behavior: 'instant' });
			if (scrollY !== before) draw();
		};
		return {
			move: (x: number, y: number) => {
				last = { x, y };
				if (!drag && ready(x - x0, y - y0)) {
					// it follows from where it was lifted
					[x0, y0] = [x, y];
					lift(card, 'pointer');
					scroll();
				}
				if (drag) draw();
				return Boolean(drag);
			},
			stop: () => cancelAnimationFrame(frame),
		};
	};
	const escape = (event: KeyboardEvent) => {
		if (!drag) return end('CANCEL');
		if (event.key === 'Escape') {
			event.preventDefault();
			end('CANCEL');
		} else if (event.key === 'Enter' || event.key === 'Tab') event.preventDefault();
	};
	const mousedown = (event: MouseEvent) => {
		const card = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey ? cardAt(event) : null;
		if (!card) return;
		event.preventDefault();
		release();
		hold();
		const pressed = press(card, event.clientX, event.clientY, (dx, dy) => Math.abs(dx) >= 5 || Math.abs(dy) >= 5);
		const unlisten = listen([
			['mousemove', (e: MouseEvent) => {
				if (e.button === 0 && pressed.move(e.clientX, e.clientY)) e.preventDefault();
			}],
			['mouseup', (e: MouseEvent) => {
				if (!drag) return end('CANCEL');
				e.preventDefault();
				// the click that ends a drag opens nothing
				const quiet = (click: Event) => (click.preventDefault(), click.stopPropagation());
				addEventListener('click', quiet, { capture: true, once: true });
				setTimeout(() => removeEventListener('click', quiet, true));
				end('DROP');
			}],
			['mousedown', (e: MouseEvent) => {
				if (drag) e.preventDefault();
				end('CANCEL');
			}],
			['keydown', escape],
			['resize', cancel],
			['visibilitychange', cancel],
		]);
		release = () => (unlisten(), pressed.stop());
	};
	const touchstart = (event: TouchEvent) => {
		const card = event.touches.length === 1 ? cardAt(event) : null;
		if (!card) return;
		release();
		hold();
		const { clientX, clientY } = event.touches[0]!;
		let held = false;
		const pressed = press(card, clientX, clientY, () => held);
		const timer = setTimeout(() => {
			held = true;
			pressed.move(clientX, clientY);
		}, 120);
		const unlisten = listen([
			// a finger that moves before the card is lifted scrolls the page
			['touchmove', (e: TouchEvent) => {
				if (!held) return end('CANCEL');
				e.preventDefault();
				pressed.move(e.touches[0]!.clientX, e.touches[0]!.clientY);
			}],
			['touchend', (e: TouchEvent) => {
				if (!drag) return end('CANCEL');
				e.preventDefault();
				end('DROP');
			}],
			['touchcancel', cancel],
			['contextmenu', (e: Event) => e.preventDefault()],
			['keydown', escape],
			['orientationchange', cancel],
			['resize', cancel],
			['visibilitychange', cancel],
		]);
		release = () => (clearTimeout(timer), unlisten(), pressed.stop());
	};
	const unlisten = listen([['keydown', keydown], ['mousedown', mousedown], ['touchstart', touchstart]]);
	return {
		cleanup: () => {
			release();
			unlisten();
			drag?.style.remove();
			holding = false;
			boards--;
			setTimeout(() => {
				if (!boards) for (const id of [DRAG_HELP_ID, SAID_ID]) document.getElementById(id)?.remove();
			});
		},
	};
};

const column = async (stage: string) =>
	(await getList('deals', { sort: { field: 'index', order: 'ASC' }, pagination: { page: 1, perPage: 100 }, filter: { stage } })).data;

/** DealListContent.tsx `updateDealStage`: the board's move as the original writes it. `at` is the deal the moved one
 * takes the place of (none: after the last). */
export async function updateDealStage(dealId: number, fromStage: string, toStage: string, at: number | null): Promise<void> {
	if (fromStage === toStage) {
		const deals = await column(fromStage);
		const source = deals.find((d) => d.id === dealId);
		if (!source) return;
		const destinationIndex = deals.find((d) => d.id === at)?.index ?? deals.length + 1;
		if (source.index > destinationIndex) {
			await Promise.all([
				...deals.filter((d) => d.index >= destinationIndex && d.index < source.index).map((d) => update('deals', d.id, { index: d.index + 1 })),
				update('deals', source.id, { index: destinationIndex }),
			]);
		} else {
			await Promise.all([
				...deals.filter((d) => d.index <= destinationIndex && d.index > source.index).map((d) => update('deals', d.id, { index: d.index - 1 })),
				update('deals', source.id, { index: destinationIndex }),
			]);
		}
		return;
	}
	const [sourceDeals, destinationDeals] = await Promise.all([column(fromStage), column(toStage)]);
	const source = sourceDeals.find((d) => d.id === dealId);
	if (!source) return;
	const destinationIndex = destinationDeals.find((d) => d.id === at)?.index ?? destinationDeals.length + 1;
	await Promise.all([
		...sourceDeals.filter((d) => d.index > source.index).map((d) => update('deals', d.id, { index: d.index - 1 })),
		...destinationDeals.filter((d) => d.index >= destinationIndex).map((d) => update('deals', d.id, { index: d.index + 1 })),
		update('deals', source.id, { index: destinationIndex, stage: toStage }),
	]);
}

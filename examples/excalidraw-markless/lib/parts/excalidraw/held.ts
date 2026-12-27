// What a visitor does on the editor before its engine has arrived (the page paints and takes input from its markup first):
// a press on the canvas with the pointer's moves and release, a tool chosen, a shortcut. Each is kept in order and done once
// the editor has started, so a drawing begun at load is drawn as it was pointed.
import type { Editor } from './state.ts';

interface Press {
	readonly down: PointerEvent;
	readonly after: PointerEvent[];
	click?: MouseEvent;
	ended: boolean;
}

type Step = { readonly press: Press } | { readonly run: (ed: Editor) => void };

const queues = new WeakMap<HTMLElement, Step[]>();
const ready = new WeakSet<HTMLElement>();
let open: Press | undefined;
let tracking = false;

/** Whether the editor in this container has not started yet: what is done to it now is kept for then. */
export const holding = (container: HTMLElement): boolean => !ready.has(container);

const queueOf = (container: HTMLElement): Step[] => {
	let queue = queues.get(container);
	if (!queue) queues.set(container, (queue = []));
	return queue;
};

/** The pointer's moves and its release after a kept press: the release ends it. */
function track(event: PointerEvent): void {
	if (!open || open.ended || event.pointerId !== open.down.pointerId) return;
	open.after.push(event);
	if (event.type !== 'pointermove') open.ended = true;
}

/** A press on the canvas, and from now on the pointer's moves and release. */
export function holdPress(container: HTMLElement, down: PointerEvent): void {
	if (!tracking) {
		tracking = true;
		for (const type of ['pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, track as EventListener, true);
	}
	open = { down, after: [], ended: false };
	queueOf(container).push({ press: open });
}

/**
 * The click a kept press ends with, wherever in the editor it lands (the welcome screen is still over the canvas). A press made
 * before the part's code ran is handed over by Markless with its click but not its moves: the release is where the click is, as
 * the pointer moved there. False when no press is waiting for its click.
 */
export function holdPressClick(click: MouseEvent): boolean {
	if (!open || open.click) return false;
	open.click = click;
	if (open.ended) return true;
	const { clientX, clientY } = click;
	const last = open.after.at(-1);
	if (!last || last.clientX !== clientX || last.clientY !== clientY) open.after.push(pointerAt(open.down, 'pointermove', clientX, clientY));
	open.after.push(pointerAt(open.down, 'pointerup', clientX, clientY));
	open.ended = true;
	return true;
}

/**
 * A touch or pen press ends with the pointer leaving the canvas, right after its release (it has no hover). A press made before
 * the part's code ran is handed over by Markless with that pointerout but not its moves or release: the release is there.
 */
export function holdPressOut(out: PointerEvent): boolean {
	if (!open || open.ended || out.pointerType === 'mouse' || out.pointerId !== open.down.pointerId) return false;
	const last = open.after.at(-1);
	if (!last || last.clientX !== out.clientX || last.clientY !== out.clientY) open.after.push(pointerAt(open.down, 'pointermove', out.clientX, out.clientY));
	open.after.push(pointerAt(open.down, 'pointerup', out.clientX, out.clientY));
	open.ended = true;
	return true;
}

/** Something the editor does with the event once it has started (a tool chosen, a shortcut). */
export function hold(container: HTMLElement, run: (ed: Editor) => void): void {
	queueOf(container).push({ run });
}

const pointerAt = (down: PointerEvent, type: string, clientX: number, clientY: number): PointerEvent =>
	new PointerEvent(type, { ...init(down), clientX, clientY, buttons: type === 'pointerup' ? 0 : down.buttons, button: type === 'pointerup' ? down.button : -1 });

function init(event: PointerEvent): PointerEventInit {
	const { pointerId, pointerType, isPrimary, clientX, clientY, screenX, screenY, button, buttons, pressure, width, height, tiltX, tiltY, altKey, ctrlKey, metaKey, shiftKey } = event;
	return { bubbles: true, cancelable: true, composed: true, pointerId, pointerType, isPrimary, clientX, clientY, screenX, screenY, button, buttons, pressure, width, height, tiltX, tiltY, altKey, ctrlKey, metaKey, shiftKey };
}

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Done in order once the editor has started: a press as the canvas's pointerdown, its moves one frame apart as the pointer
 * reported them, its release, and its click. What is done from here on reaches the editor directly.
 */
export async function replay(ed: Editor, press: (ed: Editor, down: PointerEvent) => void, click: (ed: Editor, event: MouseEvent) => void): Promise<void> {
	const queue = queueOf(ed.container);
	queues.delete(ed.container);
	ready.add(ed.container);
	for (const step of queue) {
		if ('run' in step) {
			step.run(ed);
			continue;
		}
		// The press starts the editor's own pointer session: a pointer still down from here on reaches it directly.
		press(ed, step.press.down);
		if (open === step.press) open = undefined;
		for (const event of step.press.after.splice(0)) {
			await frame();
			document.dispatchEvent(new PointerEvent(event.type, init(event)));
		}
		if (step.press.click) click(ed, step.press.click);
	}
}

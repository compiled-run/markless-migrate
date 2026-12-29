// The focus over a page drawn again: the element that had it is another one then.

/** The words beside a switch or a circle belong to a field that is not seen (`for`), as in the original: pressed, they change it, and it hands
 * the focus on to the control before it. Given so it shows no ring until a key is pressed; given by a script, it would. */
export const toControl = (event: FocusEvent): void => ((event.currentTarget as Element).previousElementSibling as HTMLElement).focus();

const tasksOpened = new Set<unknown>();
/** Whether a task's dialog gives the focus to its first field, and not to itself: the original's comes empty until it has read the task, which it
 * has where it lists a contact's, and once it was open before. */
export function firstField(task: unknown, ofContact: boolean): boolean {
	const read = ofContact || tasksOpened.has(task);
	tasksOpened.add(task);
	return read;
}

/** The same control in a page drawn again: by its id, or its place among those that say the same. */
export function controlOf(had: HTMLElement): () => HTMLElement | undefined {
	const { id } = had;
	const same = () => [...document.querySelectorAll<HTMLElement>(had.tagName)].filter((el) => el.getClientRects().length && el.getAttribute('aria-label') === had.getAttribute('aria-label') && (el.matches('input, textarea') ? el.getAttribute('name') === had.getAttribute('name') : el.textContent === had.textContent));
	const were = id ? [] : same();
	const at = were.indexOf(had);
	return () => {
		if (id) return document.getElementById(id) ?? undefined;
		const now = same();
		// Another number of them: it may have gone with its row.
		return now.length === were.length ? now[at] : undefined;
	};
}

/** Remembers what has the focus; the function given back puts it on the same control of the page as it is now. */
export function holdFocus(): () => void {
	const had = document.activeElement;
	if (!(had instanceof HTMLElement) || had === document.body) return () => {};
	const same = controlOf(had);
	return () => {
		let tries = 15;
		// What the browser draws itself comes a little later.
		const look = () => {
			if (document.activeElement !== document.body) return;
			const el = same();
			if (el) el.focus({ preventScroll: true });
			else if (tries--) requestAnimationFrame(look);
		};
		look();
	};
}

type Field = HTMLInputElement | HTMLTextAreaElement;
const isText = (el: unknown): el is Field => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(?:text|search|email|url|tel|number|password)$/.test(el.type));

/** How long a page put in place may still write its own text into its fields, as it wakes. */
const WAKING = 1000;

/**
 * What is typed while a page is on its way, or was typed and not saved, is not in the page the server sends, which is put over it:
 * the function given back puts it back, called once that page is in place. A field the server itself changed keeps the new text,
 * unless something was typed into it in the meantime. A letter typed in the moment between finds the text and the caret as they
 * were left, too.
 */
export function holdTyped(): () => void {
	const path = location.pathname;
	const typed = new Set<Field>();
	/** The field being written in and where its caret is: a field put in its place, or given its text again, has it elsewhere. */
	let writing: { field: Field; start: number | null; end: number | null } | undefined;
	const held = new Map<Field, { value: string; was: string }>();
	const now = (was: Field) => (was.isConnected ? was : was.id ? document.getElementById(was.id) : null);
	const caret = () => {
		const el = document.activeElement;
		// An e-mail or number field has none that can be read.
		if (isText(el)) writing = { field: el, start: el.selectionStart, end: el.selectionEnd };
	};
	/** Being moved by the visitor, not by the page that comes: until the caret is said to have moved, a pointer's until it is let go. */
	let byHand: 'key' | 'pointer' | undefined;
	const moved = () => {
		if (byHand) caret();
		if (byHand === 'key') byHand = undefined;
	};
	const hand = (event: Event) => {
		// Said a little after it has moved, which may be after the next key.
		if (byHand === 'key') moved();
		const { key, ctrlKey, metaKey } = event as KeyboardEvent;
		byHand = event.type === 'pointerdown' ? 'pointer' : key.length > 1 || ctrlKey || metaKey ? 'key' : undefined;
	};
	const letGo = () => setTimeout(() => byHand === 'pointer' && (byHand = undefined), 50);
	const same = (was: Field, el: unknown) => was === el || now(was) === el;
	const entry = (el: Field) => [...held.keys()].find((was) => same(was, el));
	const input = ({ target }: Event) => {
		if (!isText(target)) return;
		const was = entry(target);
		const before = was ? held.get(was)!.was : target.defaultValue;
		if (was) held.delete(was);
		typed.add(target);
		held.set(target, { value: target.value, was: before });
		caret();
	};
	const fix = () => {
		if (location.pathname !== path) return;
		const at = document.activeElement;
		if (byHand && isText(at) && (held.get(entry(at)!)?.value ?? at.value) === at.value) moved();
		for (const [was, { value, was: before }] of held) {
			const el = now(was);
			if (!isText(el) || el.value === value || (!typed.has(was) && el.value !== before)) continue;
			el.value = value;
		}
		const el = writing && now(writing.field);
		if (isText(el) && el === document.activeElement && writing!.start !== null && writing!.end! <= el.value.length && (el.selectionStart !== writing!.start || el.selectionEnd !== writing!.end)) el.setSelectionRange(writing!.start, writing!.end);
	};
	const before = ({ target }: Event) => {
		if (writing && same(writing.field, target)) fix();
	};
	// A form emptied by its own code is empty.
	const reset = ({ target }: Event) => {
		for (const el of [...held.keys()]) if (el.form === target || (now(el) as Field | null)?.form === target) held.delete(el);
	};
	const heard: [string, (event: Event) => void][] = [['input', input], ['beforeinput', before], ['keydown', hand], ['pointerdown', hand], ['pointerup', letGo], ['selectionchange', moved], ['reset', reset]];
	caret();
	for (const el of document.querySelectorAll('input, textarea')) if (isText(el) && el.value !== el.defaultValue) held.set(el, { value: el.value, was: el.defaultValue });
	for (const [type, listen] of heard) document.addEventListener(type, listen, true);
	return () => {
		fix();
		let until = performance.now() + WAKING;
		// A press may be on what empties a field.
		document.addEventListener('pointerdown', () => (until = 0), { capture: true, once: true });
		const look = () => {
			if (performance.now() < until && location.pathname === path) {
				fix();
				return void requestAnimationFrame(look);
			}
			for (const [type, listen] of heard) document.removeEventListener(type, listen, true);
		};
		requestAnimationFrame(look);
	};
}

// The focus over a page drawn again: the element that had it is another one then.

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

/**
 * What is typed while a page is on its way, or was typed and not saved, is not in the page the server sends, which is put over it:
 * the function given back puts it back, called once that page is in place. A field the server itself changed keeps the new text,
 * unless something was typed into it in the meantime.
 */
export function holdTyped(): () => void {
	const typed = new Set<Field>();
	/** The field being written in and where its caret is: a field put in its place, or given its text again, has it elsewhere. */
	let writing: { field: Field; start: number | null; end: number | null } | undefined;
	const caret = () => {
		const el = document.activeElement;
		// An e-mail or number field has none that can be read.
		if (isText(el)) writing = { field: el, start: el.selectionStart, end: el.selectionEnd };
	};
	caret();
	const held = new Map<Field, { value: string; was: string }>();
	for (const el of document.querySelectorAll('input, textarea')) if (isText(el) && el.value !== el.defaultValue) held.set(el, { value: el.value, was: el.defaultValue });
	const input = ({ target }: Event) => {
		if (!isText(target)) return;
		typed.add(target);
		held.set(target, { value: target.value, was: held.get(target)?.was ?? target.defaultValue });
		caret();
	};
	// A form emptied by its own code is empty.
	const reset = ({ target }: Event) => {
		for (const el of held.keys()) if (el.form === target) held.delete(el);
	};
	addEventListener('input', input, true);
	document.addEventListener('selectionchange', caret);
	addEventListener('reset', reset, true);
	return () => {
		removeEventListener('input', input, true);
		document.removeEventListener('selectionchange', caret);
		const now = (was: Field) => (was.isConnected ? was : was.id ? document.getElementById(was.id) : null);
		removeEventListener('reset', reset, true);
		for (const [was, { value, was: before }] of held) {
			const el = now(was);
			if (!isText(el) || el.value === value || (!typed.has(was) && el.value !== before)) continue;
			el.value = value;
		}
		const el = writing && now(writing.field);
		if (isText(el) && writing!.start !== null && (el.selectionStart !== writing!.start || el.selectionEnd !== writing!.end)) el.setSelectionRange(writing!.start, writing!.end);
	};
}

/** Gives the focus an element with this id loses, as another takes its place, to that one. */
export function passFocus(id: string): void {
	const had = document.getElementById(id);
	if (!had || document.activeElement !== had) return;
	let frames = 30;
	const look = () => {
		if (had.isConnected) return void (frames-- && requestAnimationFrame(look));
		if (document.activeElement === document.body) document.getElementById(id)?.focus({ preventScroll: true });
	};
	requestAnimationFrame(look);
}

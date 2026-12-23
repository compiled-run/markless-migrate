/** A part of a page drawn by the server, taken into this one to be looked at until its page is there: without Markless' marks,
 * which belong to the page it came in. Its pictures load from now on. */
export function withoutMarks(part: Element): HTMLElement {
	const copy = document.importNode(part, true) as HTMLElement;
	const walker = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
	const comments: Comment[] = [];
	while (walker.nextNode()) comments.push(walker.currentNode as Comment);
	for (const comment of comments) comment.remove();
	for (const el of [copy, ...copy.querySelectorAll('*')]) for (const { name } of [...el.attributes]) if (name.startsWith('data-markless')) el.removeAttribute(name);
	return copy;
}

/** A page says that it has woken (lib/layout-root.ts), some 15 ms after it is there; if it does not, it is taken to be by then. */
const WAKES = 400;
const FIELDS = 'input, textarea';
const PRESSED = 'button, [role="tab"], [role="checkbox"], [data-rfd-draggable-id]';
/** Which of the controls it is, by what it says: a page that wakes adds controls of its own among them. */
interface Named {
	readonly says: string;
	readonly nth: number;
}
const says = (el: Element) => `${el.tagName} ${el.getAttribute('role') ?? ''} ${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-rfd-draggable-id') ?? ''} ${(el.textContent ?? '').replace(/\s+/g, ' ').trim()}`;
const alike = (within: Element, what: string) => [...within.querySelectorAll<HTMLElement>(PRESSED)].filter((el) => says(el) === what);
const name = (within: Element, el: Element): Named => ({ says: says(el), nth: alike(within, says(el)).indexOf(el as HTMLElement) });
const find = (within: Element, { says, nth }: Named) => alike(within, says)[nth];

/** `host` (in `scroller`, or itself) is looked at until the page is there and `leaving` is gone: what is scrolled, typed and pressed in it goes over to
 * what `next` then finds in its place. */
export function handOver(host: HTMLElement, scroller: HTMLElement, leaving: HTMLElement, next: () => HTMLElement | null): () => void {
	let top = 0;
	let pressed: Named | undefined;
	let focused = -1;
	const scroll = () => (top = scroller.scrollTop);
	const focus = (event: Event) => (focused = [...host.querySelectorAll(FIELDS)].indexOf(event.target as Element));
	const blur = () => {
		if (leaving.isConnected) focused = -1;
	};
	const click = (event: Event) => {
		const el = (event.target as Element).closest(PRESSED);
		if (!el || !host.contains(el)) return;
		event.preventDefault();
		event.stopPropagation();
		pressed = name(scroller, el);
	};
	scroller.addEventListener('scroll', scroll, { passive: true });
	host.addEventListener('click', click, true);
	host.addEventListener('focusin', focus);
	host.addEventListener('focusout', blur);
	const watch = new MutationObserver(() => {
		if (leaving.isConnected) return;
		watch.disconnect();
		const now = next();
		if (!now) return;
		if (top && now.scrollTop !== top) now.scrollTop = top;
		// The field one is in, also with nothing typed yet.
		if (focused >= 0) now.querySelectorAll<HTMLElement>(FIELDS)[focused]?.focus({ preventScroll: true });
		const [was, note] = [host, now].map((el) => el.querySelector<HTMLTextAreaElement>('#note-text'));
		const typed = Boolean(was?.value && note && !note.value);
		if (was && note && typed) {
			note.value = was.value;
			note.focus({ preventScroll: true });
		}
		// Until it has woken nothing in it answers: what is pressed meanwhile waits, too. Then the form is told of the text, and pressed.
		const hold = (event: Event) => {
			const el = (event.target as Element).closest(PRESSED);
			if (!el) return;
			event.preventDefault();
			event.stopPropagation();
			pressed = name(now, el);
		};
		now.addEventListener('click', hold, true);
		const wake = () => {
			clearTimeout(late);
			removeEventListener('atomicawake', soon);
			now.removeEventListener('click', hold, true);
			if (typed) note!.dispatchEvent(new Event('input', { bubbles: true }));
			if (pressed) find(now, pressed)?.click();
		};
		const soon = () => setTimeout(wake);
		const late = setTimeout(wake, WAKES);
		addEventListener('atomicawake', soon, { once: true });
	});
	watch.observe(document.body, { childList: true, subtree: true });
	return () => watch.disconnect();
}

// Written into the document's head as text (document.tsui), so it must not use anything outside itself: it is there before
// the first picture, and stays while pages are swapped. An avatar holds its picture, hidden, and its initials; whichever
// applies is shown. A picture seen before is there with its element, in the same frame; none is shown before it is complete.
export function avatars(): void {
	const IMAGE = '[data-slot="avatar-image"]';
	// Held, so that the browser has them ready: the same address is then complete in a new element at once.
	const held = new Map<string, HTMLImageElement>();
	// Only where it differs: writing `hidden` again is a change to the observer below.
	const hide = (el: HTMLElement | null | undefined, hidden: boolean) => {
		if (el && el.hidden !== hidden) el.hidden = hidden;
	};
	const show = (image: HTMLImageElement, picture: boolean) => {
		hide(image, !picture);
		const initials = image.parentElement?.querySelector<HTMLElement>('[data-slot="avatar-fallback"]');
		// A picker's options are drawn anew each time: nothing puts another picture there.
		if (picture && image.closest('[cmdk-item]')) initials?.remove();
		else hide(initials, picture);
	};
	const look = (image: HTMLImageElement) => {
		const ready = image.src !== '' && image.complete && image.naturalWidth > 0;
		// Drawn with the frame it comes in, not a frame after.
		if (ready) image.decoding = 'sync';
		show(image, ready);
	};
	document.addEventListener(
		'load',
		(event) => {
			const image = event.target;
			if (!(image instanceof HTMLImageElement) || !image.matches(IMAGE)) return;
			if (!held.has(image.src)) {
				const copy = new Image();
				copy.src = image.src;
				held.set(image.src, copy);
				if (held.size > 400) held.delete(held.keys().next().value!);
			}
			show(image, true);
		},
		true,
	);
	new MutationObserver((changes) => {
		for (const { type, target, addedNodes } of changes) {
			if (type === 'attributes') {
				// Another picture, or the server's page put over this one, which has every picture hidden.
				const image = (target as Element).closest('[data-slot="avatar"]')?.querySelector<HTMLImageElement>(IMAGE);
				if (image) look(image);
				continue;
			}
			for (const node of addedNodes)
				if (node instanceof HTMLElement) {
					if (node.matches(IMAGE)) look(node as HTMLImageElement);
					else for (const image of node.querySelectorAll<HTMLImageElement>(IMAGE)) look(image);
				}
		}
	}).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'hidden'] });
}

const TABBABLE =
	'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), [tabindex="0"]';

/**
 * What a Radix popover does for the original's sign-in panel: under its button and centred on it, inside the window; the first
 * field takes focus; Tab goes round inside; Escape, a press or focus outside close it.
 */
export function openPanel(
	wrapper: HTMLElement,
	trigger: HTMLElement | undefined,
	close: () => void,
): () => void {
	const place = () => {
		if (!trigger) return;
		const under = trigger.getBoundingClientRect();
		const left = under.left + under.width / 2 - wrapper.offsetWidth / 2;
		const x = Math.max(
			0,
			Math.min(left, document.documentElement.clientWidth - wrapper.offsetWidth),
		);
		wrapper.style.transform = `translate(${Math.round(x)}px, ${Math.round(under.bottom + 4)}px)`;
	};
	place();
	const stops = () => [...wrapper.querySelectorAll<HTMLElement>(TABBABLE)];
	stops()[0]?.focus({ preventScroll: true });
	const done = new AbortController();
	const { signal } = done;
	const outside = (event: Event) => {
		const target = event.target as Node;
		if (!wrapper.contains(target) && !trigger?.contains(target)) close();
	};
	document.addEventListener('pointerdown', outside, { signal });
	document.addEventListener('focusin', outside, { signal });
	document.addEventListener(
		'keydown',
		(event) => {
			if (event.key === 'Escape') {
				close();
				trigger?.focus({ preventScroll: true });
			} else if (event.key === 'Tab' && wrapper.contains(document.activeElement)) {
				const all = stops();
				const [from, to] = event.shiftKey ? [all[0], all.at(-1)] : [all.at(-1), all[0]];
				if (document.activeElement !== from) return;
				event.preventDefault();
				to?.focus({ preventScroll: true });
			}
		},
		{ signal },
	);
	addEventListener('resize', place, { signal });
	return () => done.abort();
}

// The small dark label beside a button, from its `data-hint`: at once under the pointer, or after `data-hint-wait` ms.
type Side = 'top' | 'right' | 'bottom' | 'left';
const GAP = 4;
const EDGE = 5;
const across: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

function place(label: HTMLElement, owner: HTMLElement, wanted: Side): void {
	const at = owner.getBoundingClientRect();
	const { offsetWidth: width, offsetHeight: height } = label;
	const room: Record<Side, boolean> = {
		top: at.top - GAP - height >= EDGE,
		bottom: at.bottom + GAP + height <= innerHeight - EDGE,
		left: at.left - GAP - width >= EDGE,
		right: at.right + GAP + width <= innerWidth - EDGE,
	};
	const side = !room[wanted] && room[across[wanted]] ? across[wanted] : wanted;
	const middle = { x: at.left + (at.width - width) / 2, y: at.top + (at.height - height) / 2 };
	const spots: Record<Side, { x: number; y: number }> = {
		top: { x: middle.x, y: at.top - GAP - height },
		bottom: { x: middle.x, y: at.bottom + GAP },
		left: { x: at.left - GAP - width, y: middle.y },
		right: { x: at.right + GAP, y: middle.y },
	};
	const { x, y } = spots[side];
	label.dataset.side = side;
	label.style.left = `${Math.min(Math.max(x, EDGE), innerWidth - EDGE - width)}px`;
	label.style.top = `${Math.min(Math.max(y, EDGE), innerHeight - EDGE - height)}px`;
}

/** One label for the whole page. It is a popover, so that it stands over an open dialog too. */
export function hints(): () => void {
	const label = document.createElement('div');
	label.setAttribute('role', 'tooltip');
	label.className = 'tip hint';
	label.popover = 'manual';
	document.body.append(label);
	let owner: HTMLElement | null = null;
	let timer = 0;
	const hide = () => {
		clearTimeout(timer);
		owner = null;
		if (label.matches(':popover-open')) label.hidePopover();
	};
	const show = (event: Event) => {
		const next =
			(event.target as Element).closest?.<HTMLElement>(
				'[data-hint], :is([data-folded], [data-share-folded] .share-side) [data-hint-folded]',
			) ?? null;
		if (next === owner) return;
		hide();
		const text = next?.dataset.hint ?? next?.dataset.hintFolded;
		if (!next || !text) return;
		owner = next;
		timer = window.setTimeout(
			() => {
				if (!next.isConnected) return;
				label.textContent = text;
				label.showPopover();
				place(label, next, (next.dataset.hintSide as Side) ?? (next.dataset.hintFolded ? 'right' : 'top'));
			},
			Number(next.dataset.hintWait ?? 0),
		);
	};
	const stop = new AbortController();
	const on = (name: string, run: (event: Event) => void) =>
		document.addEventListener(name, run, { capture: true, signal: stop.signal });
	on('pointerover', (event) => (event as PointerEvent).pointerType !== 'touch' && show(event));
	on('focusin', (event) => (event.target as Element).matches(':focus-visible') && show(event));
	on('focusout', hide);
	on('click', hide);
	on('scroll', hide);
	on('keydown', (event) => (event as KeyboardEvent).key === 'Escape' && hide());
	document.documentElement.addEventListener('pointerleave', hide, { signal: stop.signal });
	return () => {
		stop.abort();
		hide();
		label.remove();
	};
}

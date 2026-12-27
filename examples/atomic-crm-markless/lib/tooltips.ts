// ui/tooltip.tsx over Base UI's Tooltip, for every [data-slot="tooltip-trigger"] of the page (behaviour on the layouts'
// root): what a control does, in words, over it while a mouse is on it or the keyboard has brought the focus. The words
// are the control's `data-tip`, or its own name.
const TRIGGER = '[data-slot="tooltip-trigger"]';
const POPUP =
	'z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95';
const ARROW = 'z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground data-[side=bottom]:top-1 data-[side=top]:-bottom-2.5';
const GAP = 4;
const EDGE = 5;

/** For code that moves things under the pointer or the focus: shows a control's words, or moves the focus without any. */
export const tips = { show: (_trigger: HTMLElement) => {}, quietly: (move: () => void) => move() };

export const tooltips = (_el: HTMLElement) => {
	/** `byKey`: brought by the focus, not by the pointer, which then has no say in it. */
	let shown: { trigger: HTMLElement; portal: HTMLElement; words: MutationObserver; byKey?: boolean } | undefined;
	const wordsOf = (trigger: HTMLElement) => trigger.dataset.tip ?? trigger.getAttribute('aria-label') ?? '';

	const place = (trigger: HTMLElement, portal: HTMLElement) => {
		const el = portal.firstElementChild as HTMLElement;
		const popup = el.firstElementChild as HTMLElement;
		const arrow = popup.lastElementChild as HTMLElement;
		const a = trigger.getBoundingClientRect();
		const [w, h] = [popup.offsetWidth, popup.offsetHeight];
		const vw = document.documentElement.clientWidth;
		const side = a.top - GAP - h < EDGE ? 'bottom' : 'top';
		const x = Math.max(EDGE, Math.min(a.left + a.width / 2 - w / 2, vw - EDGE - w));
		const y = side === 'top' ? a.top - GAP - h : a.bottom + GAP;
		const center = a.left + a.width / 2 - x;
		el.style.setProperty('--transform-origin', `${center}px ${side === 'top' ? `calc(100% + ${GAP}px)` : `-${GAP}px`}`);
		el.style.transform = `translate(${Math.round(x + scrollX)}px, ${Math.round(y + scrollY)}px)`;
		arrow.style.left = `${center - 5}px`;
		for (const part of [el, popup, arrow]) part.dataset.side = side;
	};
	/** Fading, each with its trigger: gone with it at once, as the original's, where the trigger goes meanwhile (a row's "Remove"). */
	const fading = new Map<HTMLElement, () => void>();
	const hide = () => {
		if (!shown) return;
		const { trigger, portal, words } = shown;
		shown = undefined;
		trigger.removeAttribute('data-popup-open');
		const popup = portal.querySelector<HTMLElement>('[data-slot="tooltip-content"]')!;
		popup.removeAttribute('data-open');
		popup.setAttribute('data-closed', '');
		const running = popup.getAnimations();
		// "Copy" still becomes "Copied!" as it goes.
		const gone = () => {
			words.disconnect();
			portal.remove();
			if (fading.get(trigger) === gone) fading.delete(trigger);
		};
		fading.set(trigger, gone);
		if (running.length) void Promise.allSettled(running.map((animation) => animation.finished)).then(gone);
		else gone();
	};
	const show = (trigger: HTMLElement) => {
		if (shown?.trigger === trigger) return;
		hide();
		const text = wordsOf(trigger);
		if (!text) return;
		const portal = document.createElement('div');
		portal.dataset.tooltip = '';
		portal.innerHTML = `<div data-open="" data-align="center" role="presentation" class="isolate z-50" style="position: absolute; top: 0px; left: 0px;"><div data-open="" data-align="center" tabindex="-1" data-slot="tooltip-content" class="${POPUP}">${trigger.hasAttribute('data-tip-plain') ? '' : '<p></p>'}<div data-open="" data-align="center" aria-hidden="true" class="${ARROW}" style="position: absolute;"></div></div></div>`;
		const popup = portal.querySelector('[data-slot="tooltip-content"]')!;
		const p = popup.querySelector('p') ?? popup.insertBefore(document.createTextNode(''), popup.firstChild);
		p.textContent = text;
		document.body.append(portal);
		place(trigger, portal);
		trigger.setAttribute('data-popup-open', '');
		// "Copy" becomes "Copied!" under the pointer.
		const words = new MutationObserver(() => {
			p.textContent = wordsOf(trigger);
			place(trigger, portal);
		});
		words.observe(trigger, { attributes: true, attributeFilter: ['data-tip'] });
		shown = { trigger, portal, words };
	};

	let quiet = false;
	tips.show = show;
	tips.quietly = (move) => {
		quiet = true;
		move();
		quiet = false;
		hide();
	};
	const triggerOf = (event: Event) => (event.target as Element | null)?.closest?.<HTMLElement>(TRIGGER) ?? undefined;
	/** Pressed, and the pointer still on it: it says nothing more until the pointer has left, though its icon changes under it. */
	let pressed: HTMLElement | undefined;
	const over = (event: PointerEvent) => {
		if (event.pointerType !== 'mouse') return;
		const trigger = triggerOf(event);
		if (pressed?.isConnected && trigger === pressed) return;
		pressed = undefined;
		if (trigger) {
			show(trigger);
			if (shown) shown.byKey = false;
			// Also said of a pointer that rests, as the page scrolls under it to what has the focus.
		} else if (!shown?.byKey && !(event.target as Element).closest?.('[data-tooltip]')) hide();
	};
	const left = () => {
		pressed = undefined;
		if (!shown?.byKey) hide();
	};
	const focus = (event: FocusEvent) => {
		const trigger = triggerOf(event);
		if (quiet || shown?.trigger === trigger || !trigger?.matches(':focus-visible')) return;
		show(trigger);
		if (shown) shown.byKey = true;
	};
	const blur = (event: FocusEvent) => {
		if (triggerOf(event) === shown?.trigger) hide();
	};
	// Pressing the control says it was understood.
	const press = (event: Event) => {
		if (event.type === 'pointerdown' && (event as PointerEvent).pointerType === 'mouse') pressed = triggerOf(event);
		if (shown && shown.trigger === triggerOf(event)) hide();
	};
	const key = (event: KeyboardEvent) => {
		if (event.key === 'Escape') hide();
	};
	const gone = new MutationObserver(() => {
		if (shown && !shown.trigger.isConnected) hide();
		for (const [trigger, end] of fading) if (!trigger.isConnected) end();
	});
	gone.observe(document.body, { subtree: true, childList: true });
	document.addEventListener('pointerover', over);
	document.documentElement.addEventListener('pointerleave', left);
	document.addEventListener('focusin', focus);
	document.addEventListener('focusout', blur);
	document.addEventListener('pointerdown', press);
	// Enter and Space press it too.
	document.addEventListener('click', press, true);
	document.addEventListener('keydown', key, true);
	return () => {
		gone.disconnect();
		hide();
		document.removeEventListener('pointerover', over);
		document.documentElement.removeEventListener('pointerleave', left);
		document.removeEventListener('focusin', focus);
		document.removeEventListener('focusout', blur);
		document.removeEventListener('pointerdown', press);
		document.removeEventListener('click', press, true);
		document.removeEventListener('keydown', key, true);
	};
};

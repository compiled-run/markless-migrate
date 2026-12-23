// A text field with a list of known values under it (components/combo.tsrx): the list's place, and the keys that walk it.

/** `attach={showList(open)}` on the list: shown over everything, also over a dialog. */
export const showList = (first: boolean) => (list: HTMLElement) => {
	const update = (open: boolean) => {
		if (open === list.matches(':popover-open')) return;
		if (open) list.showPopover();
		else list.hidePopover();
	};
	update(first);
	return { update };
};

/** The cursor stays in the field while the arrow keys walk the list. Gives the value Enter takes. */
export function walkList(event: KeyboardEvent): string | undefined {
	const field = event.currentTarget as HTMLInputElement;
	const options = [...(field.closest('.combo')?.querySelectorAll<HTMLElement>('[role=option]') ?? [])];
	const at = options.findIndex((one) => one.hasAttribute('data-at'));
	if (event.key === 'Enter') return options[at]?.dataset.value;
	const next = options[event.key === 'ArrowDown' ? Math.min(at + 1, options.length - 1) : Math.max(at - 1, 0)];
	if (!next) return undefined;
	options[at]?.removeAttribute('data-at');
	next.setAttribute('data-at', '');
	next.id ||= `option-${Math.random().toString(36).slice(2)}`;
	field.setAttribute('aria-activedescendant', next.id);
	next.scrollIntoView({ block: 'nearest' });
	return undefined;
}

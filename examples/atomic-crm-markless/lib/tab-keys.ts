// Base UI's keyboard for tabs, for every tab list on the page (behaviour on the layouts' root): the arrows go round the
// tabs, Home and End to the first and last, and only the one with the focus is a stop of Tab. Enter and the space bar
// choose it, as they press any button.
export const tabKeys = (_el: HTMLElement) => {
	const key = (event: KeyboardEvent) => {
		const tab = (event.target as Element).closest?.<HTMLElement>('[role="tab"]');
		const list = tab?.closest('[role="tablist"]');
		if (!tab || !list || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
		const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
		const at = tabs.indexOf(tab);
		const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
		if (to === undefined) return;
		event.preventDefault();
		const next = tabs[(to + tabs.length) % tabs.length]!;
		for (const one of tabs) one.setAttribute('tabindex', one === next ? '0' : '-1');
		next.focus();
	};
	document.addEventListener('keydown', key);
	return () => document.removeEventListener('keydown', key);
};

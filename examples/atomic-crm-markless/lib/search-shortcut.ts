// The search button's shortcut (search/GlobalSearchButton.tsx): Ctrl+K or Cmd+K outside a field opens the
// dialog, and the button names the key this device uses.
/** Asks the dialog (components/global-search.tsrx) to open. */
export const openSearch = () => document.getElementById('search-dialog')?.dispatchEvent(new CustomEvent('opensearch'));

export const searchShortcut = (el: HTMLElement) => {
	const kbd = el.querySelector('kbd');
	if (kbd) kbd.textContent = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';
	const key = (event: KeyboardEvent) => {
		if (event.key !== 'k' || !(event.metaKey || event.ctrlKey)) return;
		const target = event.target;
		if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
		event.preventDefault();
		openSearch();
	};
	document.addEventListener('keydown', key);
	return () => document.removeEventListener('keydown', key);
};

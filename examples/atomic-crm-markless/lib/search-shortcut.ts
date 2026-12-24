// The search button's shortcut (search/GlobalSearchButton.tsx): Ctrl+K or Cmd+K outside a field opens the
// dialog, and the button names the key this device uses.
/** The key's name, by the browser that asks: on the server the one of the request being answered (server/agent.ts). */
export const shortcutLabel = () => (/Mac|iPhone|iPad/.test((import.meta.env.SSR ? (globalThis as { __atomicAgent?: () => string }).__atomicAgent?.() : navigator.userAgent) ?? '') ? '⌘K' : 'Ctrl K');

/** Asks the dialog (components/global-search.tsrx) to open. */
export const openSearch = () => document.getElementById('search-dialog')?.dispatchEvent(new CustomEvent('opensearch'));

export const searchShortcut = (_el: HTMLElement) => {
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

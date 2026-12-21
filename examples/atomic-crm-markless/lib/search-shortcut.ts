// The search button's shortcut (search/GlobalSearchButton.tsx): Ctrl+K or Cmd+K outside a field asks its component to
// open (`opensearch`), and the button names the key this device uses.
export const searchShortcut = (el: HTMLElement) => {
	const kbd = el.querySelector('kbd');
	if (kbd) kbd.textContent = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';
	const key = (event: KeyboardEvent) => {
		if (event.key !== 'k' || !(event.metaKey || event.ctrlKey)) return;
		const target = event.target;
		if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
		event.preventDefault();
		el.dispatchEvent(new CustomEvent('opensearch'));
	};
	document.addEventListener('keydown', key);
	return () => document.removeEventListener('keydown', key);
};

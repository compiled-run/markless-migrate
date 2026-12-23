/** Folds a share page's menu to its icons, and remembers it (the original's share:navCollapsed). */
export function foldShareMenu(): void {
	const folded = document.documentElement.toggleAttribute('data-share-folded');
	localStorage.setItem('share:navCollapsed', String(folded));
}

/** A share can fix the look of its pages. That is not a choice of the visitor's, so it is not remembered. */
export function shareTheme(element: HTMLElement): void {
	const { theme } = element.dataset;
	if (!theme || document.documentElement.dataset.theme === theme) return;
	document.documentElement.dataset.theme = theme;
	document.documentElement.classList.toggle('dark', theme === 'dark');
	document.dispatchEvent(new Event('umami:theme'));
}

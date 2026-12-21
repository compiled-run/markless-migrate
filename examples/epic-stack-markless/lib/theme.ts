// The theme switch's browser half: the page takes the chosen theme at once (the original's optimistic theme), and
// the choice is saved in the en_theme cookie by POST /resources/theme-switch.
export async function switchTheme(mode: 'system' | 'light' | 'dark') {
	const theme = mode === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : mode;
	const root = document.documentElement;
	root.className = `${theme} h-full overflow-x-hidden`;
	const body = new FormData();
	body.set('theme', mode);
	await fetch('/resources/theme-switch', { method: 'POST', body, headers: { accept: 'application/json' } });
}

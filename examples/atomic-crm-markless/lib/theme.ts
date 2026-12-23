// The original's ThemeProvider (admin/theme-provider.tsx) keeps the theme in ra-core's localStorage store under
// `RaStoreCRM.theme` (JSON), and puts `light` or `dark` on <html>; `system` follows prefers-color-scheme.
export type Theme = 'light' | 'dark' | 'system';
const KEY = 'RaStoreCRM.theme';

export function storedTheme(): Theme {
	if (typeof localStorage === 'undefined') return 'system';
	try {
		return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Theme | null) ?? 'system';
	} catch {
		return 'system';
	}
}

export function setTheme(theme: Theme): void {
	localStorage.setItem(KEY, JSON.stringify(theme));
	// With the next frame: the menu it was chosen in has begun to close by then, and changes its colours as it fades.
	requestAnimationFrame(showTheme);
}

/** Puts the stored theme on <html>. */
export function showTheme(): void {
	const theme = storedTheme();
	const root = document.documentElement;
	root.classList.remove('light', 'dark');
	root.classList.add(theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme);
}

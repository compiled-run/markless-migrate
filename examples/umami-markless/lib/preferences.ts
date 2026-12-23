// What a visitor chooses for this browser. localStorage as in the original; the document's first script copies it to
// the cookie the server draws the next page from (lib/boot.ts).
import { setItem } from '@/lib/storage';

function saved(): void {
	dispatchEvent(new Event('umami:prefs'));
}

export function setTheme(theme: string): void {
	localStorage.setItem('theme', theme);
	document.documentElement.setAttribute('data-theme', theme);
	document.documentElement.classList.toggle('dark', theme === 'dark');
	document.dispatchEvent(new Event('umami:theme'));
}

/** The server draws the page in the new language, so the document is asked for again. */
export function setLocale(locale: string): void {
	setItem('umami.locale', locale);
	saved();
	location.reload();
}

export function setPreference(key: string, value: string): void {
	if (value) setItem(key, value);
	else localStorage.removeItem(key);
	saved();
}

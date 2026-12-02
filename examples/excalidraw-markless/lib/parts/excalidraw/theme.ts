// The light and dark theme: actionToggleTheme's perform and key, handed to the app as onThemeChange, and the editor's class for it.
import { setState, type Editor } from './state.ts';
import { storeTheme } from './storage.ts';

/** actionToggleTheme's keyTest. */
export const isThemeKey = (ed: Editor, event: KeyboardEvent): boolean => !event[ed.e.KEYS.CTRL_OR_CMD as 'metaKey' | 'ctrlKey'] && event.altKey && event.shiftKey && event.code === ed.e.CODES.D;

/** actionToggleTheme with excalidraw-app's onThemeChange: the app stores the theme and passes it back as the editor's theme. */
export function toggleTheme(ed: Editor, value?: string): void {
	const { THEME } = ed.e;
	const next = value || (ed.state.theme === THEME.LIGHT ? THEME.DARK : THEME.LIGHT);
	storeTheme(ed, next);
	setState(ed, { theme: next });
	ed.toolChanged();
	ed.repaint();
}

const dark = () => window.matchMedia?.('(prefers-color-scheme: dark)');
const following = new WeakSet<Editor>();
const systemTheme = (ed: Editor) => (dark()?.matches ? ed.e.THEME.DARK : ed.e.THEME.LIGHT);

/** useHandleAppTheme's listener: while the app theme is "system", the editor follows the colour scheme. */
export function followSystem(ed: Editor): void {
	if (following.has(ed)) return;
	following.add(ed);
	dark()?.addEventListener('change', () => {
		if (localStorage.getItem(ed.e.STORAGE_KEYS.LOCAL_STORAGE_THEME) !== 'system') return;
		setState(ed, { theme: systemTheme(ed) });
		ed.toolChanged();
		ed.repaint();
	});
}

/** excalidraw-app's onThemeChange from the main menu's theme choice: the app theme is stored as chosen ("system" included) and the editor follows it. */
export function setAppTheme(ed: Editor, value: string): void {
	storeTheme(ed, value);
	if (value === 'system') followSystem(ed);
	setState(ed, { theme: value === 'system' ? systemTheme(ed) : value });
	ed.toolChanged();
	ed.repaint();
}

/** The editor container's theme class, as App.tsx's render sets it. */
export function showTheme(ed: Editor): void {
	ed.container.classList.toggle('theme--dark', ed.state.theme === ed.e.THEME.DARK);
}

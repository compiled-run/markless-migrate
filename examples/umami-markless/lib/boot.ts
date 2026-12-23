/**
 * Runs before the page is drawn. The theme goes on <html>, as the original's kit does it. What the original keeps in
 * localStorage and the server needs to draw the page (language, time zone, clock, default range, cards or table) goes
 * into one cookie; a page the server drew without knowing it is asked for again before anything shows.
 */
function boot(): void {
	const root = document.documentElement;
	const saved = (key: string) => {
		try {
			return JSON.parse(localStorage.getItem(key) ?? 'null');
		} catch {
			return null;
		}
	};
	const theme =
		localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
	root.setAttribute('data-theme', theme);
	root.classList.toggle('dark', theme === 'dark');
	root.toggleAttribute('data-share-folded', localStorage.getItem('share:navCollapsed') === 'true');
	root.setAttribute('data-palette', localStorage.getItem('zen.palette') || 'neutral');

	const asked = new URLSearchParams(location.search).get('locale');
	if (asked) localStorage.setItem('umami.locale', JSON.stringify(asked));
	const small = matchMedia('(max-width: 768px)');
	const write = () => {
		const prefs = {
			locale: saved('umami.locale') || '',
			timezone: saved('umami.timezone') || Intl.DateTimeFormat().resolvedOptions().timeZone,
			zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			range: saved('umami.date-range') || '',
			clock: saved('umami.timeFormat') || '',
			cards: saved('umami.datagrid.displayMode') === 'cards',
			currency: saved('umami.currency') || '',
			mobile: small.matches,
			events: saved('umami.events.tab') || '',
			sessions: saved('umami.sessions.tab') || '',
			replays: saved('umami.replays.tab') || '',
		};
		const cookie = 'umami.prefs=' + encodeURIComponent(JSON.stringify(prefs));
		const has = () => ('; ' + document.cookie + ';').includes('; ' + cookie + ';');
		if (has()) return false;
		document.cookie = cookie + '; path=/; max-age=31536000; samesite=lax';
		return has();
	};
	if (write()) location.reload();
	small.addEventListener('change', write);
	addEventListener('umami:prefs', write);
}

export const BOOT = `(${boot.toString()})()`;

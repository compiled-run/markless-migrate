// What a visitor chose in the browser and the server needs to draw their page: language, time zone, clock, default range.
// The original keeps these in localStorage; the document's first script copies them into one cookie (document.tsrx).
import { DEFAULT_CURRENCY, DEFAULT_DATE_RANGE_VALUE, DEFAULT_LOCALE, TIMEZONE_LEGACY } from '@/lib/constants';
import { isValidTimezone } from '@/lib/date';
import { getTextDirection, languages, setHour12 } from '@/lib/lang';
import { provideMessages } from '../lib/i18n.ts';
import { readCookie } from './cookies.ts';
import { messageFiles } from './messages.ts';

export type Prefs = {
	readonly locale: string;
	readonly timezone: string;
	/** The browser's own zone: a custom range in an address is written in it. */
	readonly zone: string;
	readonly range: string;
	readonly clock: string;
	readonly cards: boolean;
	readonly mobile: boolean;
	/** The currency the revenue pages count in. */
	readonly currency: string;
	/** The tab last chosen on a page that has tabs. */
	readonly tabs: { readonly events: string; readonly sessions: string; readonly replays: string };
};

export function prefs(): Prefs {
	let saved: Record<string, unknown> = {};
	try {
		saved = JSON.parse(readCookie('umami.prefs') ?? '{}') ?? {};
	} catch {
		// A cookie someone wrote by hand: the defaults hold
	}
	const text = (key: string) => (typeof saved[key] === 'string' ? saved[key] : '');
	const locale = text('locale') in languages ? text('locale') : process.env.DEFAULT_LOCALE || DEFAULT_LOCALE;
	const clock = text('clock');
	// The original's date formats read the clock from a module variable: set before every use, never across an await
	setHour12(clock === '12h' ? true : clock === '24h' ? false : undefined);
	const zone = (key: string, otherwise: string) =>
		text(key) && isValidTimezone(text(key)) ? (TIMEZONE_LEGACY[text(key)] ?? text(key)) : otherwise;
	const timezone = zone('timezone', 'UTC');
	return {
		locale,
		timezone,
		zone: zone('zone', timezone),
		range: text('range') || DEFAULT_DATE_RANGE_VALUE,
		clock,
		cards: saved.cards === true,
		currency: /^[A-Z]{3}$/.test(text('currency'))
			? text('currency')
			: process.env.DEFAULT_CURRENCY || DEFAULT_CURRENCY,
		mobile: saved.mobile === true,
		tabs: { events: text('events'), sessions: text('sessions'), replays: text('replays') },
	};
}

export const direction = (locale: string) => getTextDirection(locale) as 'ltr' | 'rtl';

const loaded = new Map<string, any>();

function messagesFor(locale: string) {
	let messages = loaded.get(locale);
	if (!messages) loaded.set(locale, (messages = JSON.parse(messageFiles[locale] ?? messageFiles['en-US']!)));
	return messages;
}

provideMessages(() => {
	const { locale } = prefs();
	return { locale, messages: messagesFor(locale) };
});

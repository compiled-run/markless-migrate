// What a visitor chose for this browser, for the settings page and a share page's own small dialog.
import { CURRENT_VERSION } from '@/lib/constants';
import { languages } from '@/lib/lang';
import { dateControl, datesOf } from '../dates.ts';
import { prefs } from '../prefs.ts';

export function loadPreferences() {
	const { locale, timezone, range, clock } = prefs();
	return {
		locale,
		language: ((languages as any)[locale]?.label ?? locale) as string,
		timezone,
		clock: clock || 'auto',
		date: { ...dateControl(datesOf({ date: range }), {}, undefined), arrows: false },
		version: CURRENT_VERSION as string,
	};
}
export type PreferencesView = ReturnType<typeof loadPreferences>;

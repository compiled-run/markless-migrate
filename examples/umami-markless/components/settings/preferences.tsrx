import { lucide } from '@markless/ui';
import type { PreferencesView } from '../../server/pages/preferences.ts';
import { t } from '../../lib/i18n.ts';
import { setLocale, setPreference, setTheme } from '../../lib/preferences.ts';
import { button, label } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { DateFilter } from '../date-filter.tsrx';
import { SearchSelect } from '../search-select.tsrx';

const ROW = 'flex flex-row gap-[var(--zen-gap)]';

export function TimezoneSetting({ saved }: { saved: PreferencesView }) @{
	<div class="flex flex-col gap-2">
		<span class={label}>{t('label.timezone')}</span>
		<div class={ROW}>
			<SearchSelect kind="timezone" value={saved.timezone} text={saved.timezone} name={t('label.timezone')} onChange={(next) => setPreference('umami.timezone', next)} />
			<button type="button" class={button()} onClick={() => setPreference('umami.timezone', Intl.DateTimeFormat().resolvedOptions().timeZone)}>{t('label.reset')}</button>
		</div>
	</div>
}

export function ClockSetting({ saved }: { saved: PreferencesView }) @{
	<div class="flex flex-col gap-2">
		<span class={label}>{t('label.time-format')}</span>
		<div class={ROW}>
			<Choose value={saved.clock} name={t('label.time-format')} width="250px" options={[{ value: 'auto', label: t('label.language-default') }, { value: '12h', label: t('label.12-hour') }, { value: '24h', label: t('label.24-hour') }]} onChange={(next: string) => setPreference('umami.timeFormat', next)} />
			<button type="button" class={button()} onClick={() => setPreference('umami.timeFormat', 'auto')}>{t('label.reset')}</button>
		</div>
	</div>
}

export function RangeSetting({ saved }: { saved: PreferencesView }) @{
	<div class="flex flex-col gap-2">
		<span class={label}>{t('label.default-date-range')}</span>
		<div class={`${ROW} wide-choice`}>
			<DateFilter date={saved.date} compare={false} onPick={(next: string) => setPreference('umami.date-range', next)} />
			<button type="button" class={button()} onClick={() => setPreference('umami.date-range', '24hour')}>{t('label.reset')}</button>
		</div>
	</div>
}

/** /settings/preferences: what this browser remembers. */
export function Preferences({ saved }: { saved: PreferencesView }) @{
	<div class="flex flex-col gap-6">
		<RangeSetting saved={saved} />
		<TimezoneSetting saved={saved} />
		<ClockSetting saved={saved} />
		<div class="flex flex-col gap-2">
			<span class={label}>{t('label.language')}</span>
			<div class={ROW}>
				<SearchSelect kind="language" value={saved.locale} text={saved.language} name={t('label.language')} onChange={(next) => setLocale(next)} />
				<button type="button" class={button()} onClick={() => setLocale('en-US')}>{t('label.reset')}</button>
			</div>
		</div>
		<div class="flex flex-col gap-2">
			<span class={label}>{t('label.theme')}</span>
			<div class={ROW}>
				<button type="button" class={button('default', 'md', 'pick-light')} aria-label="Light" onClick={() => setTheme('light')}><lucide.sun class="w-4 h-4" /></button>
				<button type="button" class={button('default', 'md', 'pick-dark')} aria-label="Dark" onClick={() => setTheme('dark')}><lucide.moon class="w-4 h-4" /></button>
			</div>
		</div>
		<div class="flex flex-col gap-2">
			<span class={label}>{t('label.version')}</span>
			<span>{saved.version}</span>
		</div>
	</div>
}

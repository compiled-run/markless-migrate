import { computed, state } from '@markless/core';
import type { DateControl } from '../../server/dates.ts';
import { api, errorText } from '../../lib/api.ts';
import { rangeText } from '../../lib/dates.ts';
import { savedFields } from '../../lib/fields.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { t } from '../../lib/i18n.ts';
import { forgetOffers } from '../../lib/offers.ts';
import { toast } from '../../lib/toasts.ts';
import { button, label } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { DateFilter } from '../date-filter.tsrx';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { FieldFilters } from '../filters/field-filters.tsrx';
import { Combo } from '../combo.tsrx';

/** A cohort: a name for those who saw a page or sent an event within a range, and whom the filters let through. */
export function CohortForm({ date, onClose }: { date: DateControl; onClose: () => void }) @{
	const form = filterForm();
	let failed = state('');
	let busy = state(false);
	const control = computed(() => ({ ...date, arrows: false, selected: form.date, calendar: form.dateText !== '', text: form.dateText || (date.options.find((one) => one.value === form.date)?.label ?? '') }));
	const nameError = computed(() => (form.tried && !form.name.trim() ? t('label.required') : ''));
	const valueError = computed(() => (form.tried && !form.value ? t('label.required') : ''));
	<form class="flex flex-col relative text-sm gap-3" novalidate onSubmit={async (event: SubmitEvent) => {
		event.preventDefault();
		form.tried = true;
		if (!form.name.trim() || !form.value) return;
		busy = true;
		failed = '';
		try {
			await api.post(`/websites/${form.website}/segments${form.id ? `/${form.id}` : ''}`, { type: 'cohort', name: form.name.trim(), parameters: { filters: savedFields(form.rows), dateRange: form.date, action: { type: form.type, value: form.value }, match: form.match === 'all' ? undefined : form.match } });
			forgetOffers();
			toast(t('message.saved'));
			onClose();
		} catch (reason) {
			failed = errorText(reason);
		} finally {
			busy = false;
		}
	}}>
		<FormError text={failed} />
		<div class="flex flex-col gap-4">
			<div onInput={(event: InputEvent) => (form.name = (event.target as HTMLInputElement).value)}><TextField name="name" label={t('label.name')} value={form.name} error={nameError} autofocus={true} /></div>
			<div class="flex flex-col gap-2">
				<span class={label}>{t('label.action')}</span>
				<div class="two-columns grid gap-[var(--zen-gap)]">
					<Choose value={form.type} name={t('label.action')} width="100%" options={[{ value: 'path', label: t('message.viewed-page') }, { value: 'event', label: t('message.triggered-event') }]} onChange={(next: string) => (form.type = next)} />
					<Combo name={t('label.value')} of="field" type={form.type} value={form.value} error={valueError} onChange={(next: string) => (form.value = next)} />
				</div>
			</div>
			<div class="flex flex-col gap-2 wide-choice" style="width:260px">
				<span class={label}>{t('label.date-range')}</span>
				<DateFilter date={control} compare={false} onPick={(next: string) => {
					form.date = next;
					form.dateText = rangeText(next);
				}} />
			</div>
			<div class="flex flex-col gap-2">
				<span class="font-bold">{t('label.filters')}</span>
				<FieldFilters />
			</div>
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} disabled={busy} onClick={() => onClose()}>{t('label.cancel')}</button>
				<SubmitButton text={t('label.save')} busy={busy} />
			</div>
		</div>
	</form>
}

import { state } from '@markless/core';
import { api, errorText } from '../../lib/api.ts';
import { savedFields, savedProperties } from '../../lib/fields.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { check, formValues, required } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { forgetOffers } from '../../lib/offers.ts';
import { toast } from '../../lib/toasts.ts';
import { button } from '../../lib/ui.ts';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { FieldFilters, PropertyFilters } from '../filters/field-filters.tsrx';

/** A segment: a name for the filters the filter form holds. */
export function SegmentForm({ id = '', open, onClose }: { id?: string; open: boolean; onClose: () => void }) @{
	const form = filterForm();
	let error = state('');
	let failed = state('');
	let busy = state(false);
	<form class="flex flex-col relative text-sm gap-3" novalidate onSubmit={async (event: SubmitEvent) => {
		event.preventDefault();
		const values = formValues(event);
		error = check(values, { name: required })?.name ?? '';
		if (error) return;
		busy = true;
		failed = '';
		try {
			await api.post(`/websites/${form.website}/segments${id ? `/${id}` : ''}`, { type: 'segment', name: values.name, parameters: { filters: savedFields(form.rows), sessionPropertyFilters: savedProperties(form.rows), match: form.match === 'all' ? undefined : form.match } });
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
			<div onInput={(event: InputEvent) => (form.name = (event.target as HTMLInputElement).value)}><TextField name="name" label={t('label.name')} value={form.name} error={error} autofocus={!id} /></div>
			<div class="flex flex-col gap-1">
				<span class="font-bold">{t('label.filters')}</span>
				<FieldFilters />
			</div>
			<div class="flex flex-col gap-1">
				<span class="font-bold">{t('label.session-data')}</span>
				<PropertyFilters source="session" shown={open} />
			</div>
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} disabled={busy} onClick={() => onClose()}>{t('label.cancel')}</button>
				<SubmitButton text={t('label.save')} busy={busy} />
			</div>
		</div>
	</form>
}

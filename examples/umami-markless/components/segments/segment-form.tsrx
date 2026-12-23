import { state } from '@markless/core';
import { api, errorText } from '../../lib/api.ts';
import { savedFields, savedProperties, type Row } from '../../lib/fields.ts';
import { check, formValues, required } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { forgetOffers } from '../../lib/offers.ts';
import { toast } from '../../lib/toasts.ts';
import { button } from '../../lib/ui.ts';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { FieldFilters, PropertyFilters } from '../filters/field-filters.tsrx';

/** A segment: a name for a set of filters. */
export function SegmentForm({ websiteId, id = '', name = '', rows, sessionRows, match = 'all', onClose }: { websiteId: string; id?: string; name?: string; rows: readonly Row[]; sessionRows: readonly Row[]; match?: string; onClose: () => void }) @{
	let fields = state<readonly Row[]>(rows);
	let properties = state<readonly Row[]>(sessionRows);
	let matching = state(match);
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
			await api.post(`/websites/${websiteId}/segments${id ? `/${id}` : ''}`, { type: 'segment', name: values.name, parameters: { filters: savedFields(fields), sessionPropertyFilters: savedProperties(properties), match: matching === 'all' ? undefined : matching } });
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
			<TextField name="name" label={t('label.name')} value={name} error={error} autofocus={!id} />
			<div class="flex flex-col gap-1">
				<span class="font-bold">{t('label.filters')}</span>
				<FieldFilters rows={fields} match={matching} without="" websiteId={websiteId} onChange={(next: readonly Row[]) => (fields = next)} onMatch={(next: string) => (matching = next)} />
			</div>
			<div class="flex flex-col gap-1">
				<span class="font-bold">{t('label.session-data')}</span>
				<PropertyFilters rows={properties} source="session" websiteId={websiteId} onChange={(next: readonly Row[]) => (properties = next)} />
			</div>
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} disabled={busy} onClick={() => onClose()}>{t('label.cancel')}</button>
				<SubmitButton text={t('label.save')} busy={busy} />
			</div>
		</div>
	</form>
}

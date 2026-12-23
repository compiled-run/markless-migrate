import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import { api, errorText } from '../../lib/api.ts';
import { definitionForm } from '../../lib/definition-form.tsrx';
import { changeFilter, changeStep, definitionBody, linesOf, MOST_STEPS, newFilter, newStep, type Line } from '../../lib/definitions.ts';
import { operatorText } from '../../lib/fields.ts';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { toast } from '../../lib/toasts.ts';
import { button, label as labelLook } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { FormError, SubmitButton, TextField } from '../fields.tsrx';
import { Combo } from '../combo.tsrx';

const NUMBER = /^[1-9][0-9]*$/;

/** What makes a goal (one step) or a funnel (several, in an order and within a time). */
export function DefinitionForm({ onClose }: { onClose: () => void }) @{
	const form = definitionForm();
	let failed = state('');
	let busy = state(false);
	const isFunnel = computed(() => form.of === 'funnels');
	const lines = computed(() => linesOf(form.steps, form.of === 'funnels'));
	const nameError = computed(() => (form.tried && !form.name ? t('label.required') : ''));
	const windowError = computed(() => (!form.tried || NUMBER.test(form.window) ? '' : t(form.window ? 'message.invalid-value' : 'label.required')));
	const stepsError = computed(() => (form.tried && form.of === 'funnels' && form.steps.length < 2 ? 'At least two steps are required' : ''));
	<form class="flex flex-col relative text-sm gap-3" novalidate onSubmit={async (event: SubmitEvent) => {
		event.preventDefault();
		form.tried = true;
		const missing = form.steps.some((step) => !step.value || (form.of === 'funnels' && step.type === 'event' && step.filters.some((one) => !one.property)));
		if (!form.name || missing || (form.of === 'funnels' && (!NUMBER.test(form.window) || form.steps.length < 2))) return;
		busy = true;
		failed = '';
		try {
			await api.post(`/websites/${form.website}/${form.of}${form.id ? `/${form.id}` : ''}`, definitionBody(form.of, form));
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
			<div hidden={!isFunnel} onInput={(event: InputEvent) => (form.window = (event.target as HTMLInputElement).value)}><TextField name="window" label={t('label.window')} value={form.window} error={windowError} /></div>
			<div class="flex flex-col gap-2" hidden={!isFunnel}>
				<span class={labelLook}>{t('label.order')}</span>
				<label class="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" class="tick" checked={form.strict} onChange={(event: Event) => (form.strict = (event.currentTarget as HTMLInputElement).checked)} />{t('label.strict')}</label>
			</div>
			<div class="flex flex-col gap-2">
				<span class={labelLook}>{isFunnel ? t('label.steps') : t('label.action')}</span>
				<div class="flex flex-col gap-[var(--zen-gap)]">
					@for (const line of lines; key line.key) {
						<StepLine line={line} />
					}
				</div>
				<div class="border-t border-edge my-3" role="separator" hidden={!isFunnel}></div>
				<div class="flex flex-row" hidden={!isFunnel}><button type="button" class={button()} disabled={form.steps.length >= MOST_STEPS} onClick={() => (form.steps = [...form.steps, newStep()])}><lucide.plus class="w-4 h-4" />{t('label.add')}</button></div>
				<span role="alert" class="text-sm text-status-error" hidden={!stepsError}>{stepsError}</span>
			</div>
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} disabled={busy} onClick={() => onClose()}>{t('label.cancel')}</button>
				<SubmitButton text={t('label.save')} busy={busy} />
			</div>
		</div>
	</form>
}

/** A step, a filter on what its event carries, or the button for one more filter. */
function StepLine({ line }: { line: Line }) @{
	const form = definitionForm();
	const isFunnel = computed(() => form.of === 'funnels');
	const missing = computed(() => (form.tried && !line.value ? t('label.required') : ''));
	const missingName = computed(() => (form.tried && !line.property ? t('label.required') : ''));
	// The names an event's data has; only such an event can be filtered
	const names = computed(async ({ signal }) => (line.kind === 'more' && line.event ? await loadOffers({ website: form.website, of: 'event-fields', name: '', event: line.event, find: '', months: '6' }, signal) : []));
	<div>
		<div hidden={line.kind !== 'step'}>
			<div class="border-t border-edge mb-[var(--zen-gap)]" role="separator" hidden={line.first}></div>
			<div class={isFunnel ? 'step-line' : 'step-line step-only'}>
				<Choose value={line.type} name={t('label.type')} width="100%" options={[{ value: 'path', label: t('message.viewed-page') }, { value: 'event', label: t('message.triggered-event') }]} onChange={(type: string) => (form.steps = changeStep(form.steps, line.step, { type }))} />
				<Combo name={t('label.value')} of="field" type={line.type} value={line.value} error={missing} onChange={(value: string) => (form.steps = changeStep(form.steps, line.step, { value }))} />
				<button type="button" class={button()} hidden={!isFunnel} aria-label={t('label.remove')} onClick={() => (form.steps = form.steps.filter((one) => one.key !== line.step))}><lucide.x class="w-3 h-3" /></button>
			</div>
		</div>
		<div hidden={line.kind !== 'filter'}>
			<div class="step-filter">
				<Combo name={t('label.property')} of="event-fields" eventName={line.event} value={line.property} error={missingName} onChange={(property: string) => (form.steps = changeFilter(form.steps, line.step, line.filter, { property }))} />
				<Choose value={line.operator} name={t('label.filter')} width="100%" options={['eq', 'neq', 'c', 'dnc'].map((value) => ({ value, label: operatorText(value) }))} onChange={(operator: string) => (form.steps = changeFilter(form.steps, line.step, line.filter, { operator }))} />
				<Combo name={t('label.value')} of="event" type={line.property} eventName={line.event} value={line.value} onChange={(value: string) => (form.steps = changeFilter(form.steps, line.step, line.filter, { value }))} />
				<button type="button" class={button()} aria-label={t('label.remove')} onClick={() => (form.steps = form.steps.map((step) => (step.key === line.step ? { ...step, filters: step.filters.filter((one) => one.key !== line.filter) } : step)))}><lucide.x class="w-3 h-3" /></button>
			</div>
		</div>
		@try {
			<div class="flex flex-row" hidden={line.kind !== 'more' || names.length === 0}><button type="button" class={button('quiet')} onClick={() => (form.steps = form.steps.map((step) => (step.key === line.step ? { ...step, filters: [...step.filters, newFilter()] } : step)))}><lucide.plus class="w-3 h-3" />{t('label.filter')}</button></div>
		} @catch {
			<p role="alert" class="text-sm" hidden={line.kind !== 'more'}>{t('message.error')}</p>
		}
	</div>
}

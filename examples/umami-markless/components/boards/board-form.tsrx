import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { requiresBoardEntity, setBoardEntity, type BoardType } from '../../src/lib/boards.ts';
import type { BoardForm as Form } from '../../server/pages/boards.ts';
import { api, errorText } from '../../lib/api.ts';
import { cleanWhen, formValues, required } from '../../lib/form.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { button, label } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { EntityField } from '../entity-field.tsrx';
import { FormError, SubmitButton, TextArea, TextField } from '../fields.tsrx';

const WORDS: Readonly<Record<string, string>> = { mixed: 'label.open', website: 'label.website', pixel: 'label.pixel', link: 'label.link' };

/** A board's name, what it says about itself, and what it is about. `mode`: a new one, one that is there, or a copy of it.
 * `id`, `from` and `home` come beside `form`: a handler here finds nothing under `form.from` (LOG 42). */
export function BoardForm({ mode, form, id, from, home, open = false, onClose }: { mode: 'new' | 'edit' | 'clone'; form: Form; id: string; from: string; home: string; open?: boolean; onClose?: () => void }) @{
	let type = state<string>(form.type);
	let entity = state(form.entityId);
	let wrong = state({ name: '', entity: '' });
	let failed = state('');
	let busy = state(false);
	const word = computed(() => t(WORDS[type] ?? 'label.website'));
	const needs = computed(() => requiresBoardEntity(type));
	const name = computed(() => (mode === 'clone' && form.name ? `${form.name} copy` : form.name));
	<form class="flex flex-col relative text-sm gap-3" novalidate attach={cleanWhen(open)} onReset={() => {
		type = form.type;
		entity = form.entityId;
		wrong = { name: '', entity: '' };
		failed = '';
	}} onSubmit={async (event: SubmitEvent) => {
		event.preventDefault();
		const values = formValues(event);
		wrong = { name: required(values.name ?? '') || '', entity: requiresBoardEntity(type) && !entity ? t('label.required') : '' };
		if (wrong.name || wrong.entity) return;
		busy = true;
		failed = '';
		try {
			// The tiles are read when the form is saved: someone may have laid them out since the page opened
			const saved = mode === 'new' ? undefined : (await api.get(`/boards/${id}`)).parameters;
			const teamId = from.startsWith('/teams/') ? from.slice(7) : undefined;
			const body = { name: values.name, description: values.description, parameters: setBoardEntity(saved, type as BoardType, entity || undefined), ...(mode !== 'clone' && { type }), ...(mode === 'new' && { teamId }) };
			const made = await api.post(mode === 'new' ? '/boards' : `/boards/${id}${mode === 'clone' ? '/clone' : ''}`, body);
			toast(t('message.saved'));
			onClose?.();
			if (mode !== 'edit') await navigate(`${home}/${made.id}/design` as never);
		} catch (error) {
			failed = errorText(error);
		} finally {
			busy = false;
		}
	}}>
		<FormError text={failed} />
		<TextField name="name" label={t('label.name')} value={name} placeholder={t('label.untitled')} error={wrong.name} autofocus={mode !== 'edit'} />
		<TextArea name="description" label={t('label.description')} value={form.description} placeholder={t('label.add-description')} />
		<div class="flex flex-col gap-2">
			<span class={label}>{t('label.board-type')}</span>
			<div style="width:100%;max-width:360px">
				<span class="text-sm" hidden={mode === 'new'}>{word}</span>
				<div hidden={mode !== 'new'}><Choose value={type} name={t('label.board-type')} width="100%" options={['mixed', 'website', 'pixel', 'link'].map((value) => ({ value, label: t(WORDS[value]!) }))} onChange={(next: string) => {
					type = next;
					entity = '';
				}} /></div>
			</div>
		</div>
		<div class="flex flex-col gap-2" hidden={!needs}>
			<span class={label}>{word}</span>
			<div style="width:100%;max-width:360px"><EntityField kind={type} value={entity} from={from} onChange={(id: string) => (entity = id)} /></div>
			<span role="alert" class="text-sm text-status-error" hidden={!wrong.entity}>{wrong.entity}</span>
		</div>
		<div class="pt-3 flex flex-row justify-end gap-3">
			<button type="button" class={button()} disabled={busy} hidden={mode === 'edit'} onClick={() => onClose?.()}>{t('label.cancel')}</button>
			<SubmitButton text={mode === 'clone' ? 'Clone' : t('label.save')} busy={busy} />
		</div>
	</form>
}

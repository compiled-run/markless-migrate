import { computed, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import { errorText } from '../../lib/api.ts';
import { isoToday } from '../../lib/calendar.ts';
import { startOfDayIn } from '../../lib/dates.ts';
import { locale, t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { areaBox, button, fieldArea, label } from '../../lib/ui.ts';
import { Calendar } from '../calendar.tsrx';
import { FormError, SubmitButton } from '../fields.tsrx';

const MOST = 500;
const dayText = (day: string) => (day ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`)) : '');

export type Draft = { readonly open: boolean; readonly id: string; readonly text: string; readonly day: string };

export function NoteForm({ draft, onDraft, onSave }: { draft: Draft; onDraft: (draft: Draft) => void; onSave: (note: { date: string; note: string }) => Promise<void> }) @{
	let picking = state(false);
	let error = state('');
	let failed = state('');
	let busy = state(false);
	const count = computed(() => draft.text.length);
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		error = !draft.text.trim() ? t('label.required') : draft.text.length > MOST ? t('message.max-length', { n: String(MOST) }) : '';
		if (error) return;
		busy = true;
		failed = '';
		try {
			await onSave({ date: startOfDayIn(draft.day), note: draft.text });
			toast(t('message.saved'));
		} catch (reason) {
			failed = errorText(reason);
		} finally {
			busy = false;
		}
	};
	<form class="flex flex-col relative text-sm gap-3" novalidate onSubmit={save}>
		<FormError text={failed} />
		<div class="flex flex-col gap-[var(--zen-gap)]">
			<div class="flex flex-col gap-2">
				<span class={label}>{t('label.date')}</span>
				<popover.root open={picking} onChange={(next: boolean) => (picking = next)}>
					<popover.trigger class={button('outline', 'md', 'picker font-normal')} style="width:100%;max-width:280px" aria-label={t('label.date')}><span>{dayText(draft.day)}</span><lucide.calendar class="w-4 h-4" /></popover.trigger>
					<popover.content class="zen-popover zen-layer-floating outline-none rounded-md border border-edge bg-surface-overlay shadow-lg p-3">
						<Calendar range={false} from={draft.day} to="" today={isoToday()} min="2000-01-01" max="9999-12-31" onChange={(days: { from: string; to: string }) => {
							onDraft({ ...draft, day: days.from });
							picking = false;
						}} />
					</popover.content>
				</popover.root>
			</div>
			<div class="flex flex-col gap-1">
				<div class="flex flex-col gap-2">
					<label for="note-text" class={label}>{t('label.note')}</label>
					<div role="group" class={areaBox}><textarea id="note-text" class={fieldArea} style="min-height:128px" value={draft.text} aria-invalid={error ? 'true' : undefined} onInput={(event: InputEvent) => onDraft({ ...draft, text: (event.currentTarget as HTMLTextAreaElement).value })}></textarea></div>
					<span role="alert" class="text-sm text-status-error" hidden={!error}>{error}</span>
				</div>
				<span class="text-sm text-fg-muted text-right" style={count > MOST ? 'color:var(--zen-status-error)' : undefined}>{`${count} / ${MOST}`}</span>
			</div>
			<div class="pt-3 flex flex-row justify-end gap-3">
				<button type="button" class={button()} disabled={busy} onClick={() => {
					error = '';
					failed = '';
					onDraft({ ...draft, open: false });
				}}>{t('label.cancel')}</button>
				<SubmitButton text={t('label.save')} busy={busy} />
			</div>
		</div>
	</form>
}

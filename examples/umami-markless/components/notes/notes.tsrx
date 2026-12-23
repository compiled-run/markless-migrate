import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { NotesAnswer } from '../../server/pages/notes.ts';
import { go } from '../../lib/address.ts';
import { api } from '../../lib/api.ts';
import { focusWhen } from '../../lib/behaviors.ts';
import { isoToday } from '../../lib/calendar.ts';
import { t } from '../../lib/i18n.ts';
import { loadNotes } from '../../lib/notes.ts';
import { button, cell, headCell } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Spinner } from '../loading.tsrx';
import { ToggleGroup } from '../toggle-group.tsrx';
import { type Draft, NoteForm } from './note-form.tsrx';

const TITLE = 'font-semibold tracking-tight text-xl';
const NONE: NotesAnswer = { rows: [], records: '', pages: '', last: true };

/** The notes of the page's range (or of one bar, `span`), each a way to its day; and adding, changing, deleting them. */
export function Notes({ websiteId, open, span, readonly, onClose }: { websiteId: string; open: boolean; span: string; readonly: boolean; onClose: () => void }) @{
	let draft = state<Draft>({ open: false, id: '', text: '', day: '' });
	let removing = state('');
	let which = state('range');
	let page = state(1);
	let turn = state(0);
	const answer = computed(async ({ signal }) => (open ? await loadNotes({ website: websiteId, page: String(page), turn: String(turn), ...(which === 'all' ? { all: '1' } : span ? { span } : {}) }, signal) : NONE));
	<div class="flex flex-col gap-[var(--zen-gap)]" style="flex-grow:1">
			<div class="flex flex-col gap-[var(--zen-gap)]" hidden={!draft.open} attach={focusWhen(draft.open, 'textarea')}>
				<h2 class={TITLE}>{t('label.notes')}</h2>
				<NoteForm draft={draft} onDraft={(next: Draft) => (draft = next)} onSave={async (saved: { date: string; note: string }) => {
					await api.post(`/websites/${websiteId}/annotations${draft.id ? `/${draft.id}` : ''}`, { ...saved, allDay: true });
					turn++;
					draft = { ...draft, open: false };
				}} />
			</div>
			<div class="flex flex-col gap-[var(--zen-gap)]" style="flex-grow:1" hidden={draft.open}>
				<div class="flex flex-row justify-between items-center">
					<h2 class={TITLE}>{t('label.notes')}</h2>
					<button type="button" class={button('primary')} hidden={readonly} onClick={() => (draft = { open: true, id: '', text: '', day: isoToday() })}><lucide.plus class="w-4 h-4" />{t('label.add-note')}</button>
				</div>
				<ToggleGroup value={which} items={[{ id: 'range', label: `${t('label.current')} ${t('label.date-range')}` }, { id: 'all', label: `${t('label.all')} ${t('label.notes')}` }]} onChange={(next: string) => {
					which = next;
					page = 1;
				}} />
				@try {
					<div class="flex flex-col gap-[var(--zen-gap)]">
						<div role="table" aria-label={t('label.notes')} class="grid w-full relative text-sm note-table" hidden={!answer.rows.length}>
							<div role="row" class="full-row border-b border-edge">
								<div role="columnheader" class={headCell}>{t('label.date')}</div>
								<div role="columnheader" class={headCell}>{t('label.note')}</div>
								<div role="columnheader" class={headCell}></div>
							</div>
							@for (const note of answer.rows; key note.id) {
								<div role="row" class="full-row border-b border-edge-muted">
									<div role="cell" class={cell}><button type="button" class={button()} onClick={() => {
										go({ date: note.opens, offset: undefined });
										onClose();
									}}>{note.date}</button></div>
									<div role="cell" class={cell}><span style="white-space:pre-wrap">{note.text}</span></div>
									<div role="cell" class={cell} style="justify-content:flex-end">
										<button type="button" class={button('quiet')} aria-label={t('label.edit')} hidden={readonly} onClick={() => (draft = { open: true, id: note.id, text: note.text, day: note.day })}><lucide.squarepen class="w-4 h-4" /></button>
										<button type="button" class={button('quiet')} aria-label={t('label.delete')} hidden={readonly} onClick={() => (removing = note.id)}><lucide.trash class="w-4 h-4" /></button>
									</div>
								</div>
							}
						</div>
						<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={answer.rows.length > 0}>{t('message.no-data-available')}</div>
						<div class="flex flex-row flex-wrap justify-between items-center gap-3" hidden={!answer.records}>
							<span class="text-sm text-fg-muted">{answer.records}</span>
							<div class="flex flex-row items-center gap-3">
								<span class="text-sm text-fg-muted">{answer.pages}</span>
								<div class="flex flex-row gap-1">
									<button type="button" class={button('outline')} aria-label="Previous page" disabled={page === 1} onClick={() => page--}><lucide.chevronleft class="w-4 h-4" /></button>
									<button type="button" class={button('outline')} aria-label="Next page" disabled={answer.last} onClick={() => page++}><lucide.chevronright class="w-4 h-4" /></button>
								</div>
							</div>
						</div>
					</div>
				} @pending {
					<div class="flex flex-row justify-center items-center" style="min-height:70px"><Spinner /></div>
				} @catch {
					<p role="alert" class="text-sm p-2">{t('message.error')}</p>
				}
				<div class="flex flex-row justify-end" style="margin-top:auto"><button type="button" class={button()} onClick={() => onClose()}>{t('label.close')}</button></div>
			</div>
		<Confirm open={removing !== ''} title={t('label.confirm')} message={t('message.confirm-delete', { target: t('label.note') })} label={t('label.delete')} onClose={() => (removing = '')} onConfirm={async () => {
			await api.remove(`/websites/${websiteId}/annotations/${removing}`);
			turn++;
		}} />
	</div>
}

// acrm/notes/Note.tsx (desktop) for contact and deal notes: who and when, the text (the newest in full, the others in
// two lines with "Read more", cut off or not, as the original's seed has it), and, while pointed at, Edit and Delete. Edit turns the text into a form.
import { NoteBlocks } from './note-blocks.tsrx';
import type { NoteBlock } from '../lib/note-blocks.ts';
import { state } from '@markless/core';
import { Avatar } from './avatar.tsrx';
import { CircleXIcon } from './icons/circle-x.tsrx';
import { SaveIcon } from './icons/save.tsrx';
import { SelectField } from './select-field.tsrx';
import { notifyInvalid } from '../lib/notify.ts';
import type { Labeled } from '../lib/config.ts';
import { update } from '../lib/data.ts';
import { field, fromLocalInput, toLocalInput } from '../lib/forms.ts';
import { DATE, MARKDOWN, NOTE_TEXTAREA, noteCut } from '../lib/notes-ui.ts';
import { detached, refresh } from '../lib/refresh.ts';
import { button, input, textarea } from '../lib/ui.ts';

export interface NoteView {
	readonly id: number;
	readonly first: boolean;
	readonly who: string;
	readonly hasStatus: boolean;
	readonly statusLabel: string;
	readonly statusColor: string;
	readonly date: string;
	readonly compact: string;
	readonly paragraphs: { key: number; text: string }[];
	/** The text, if it is Markdown (lib/markdown.ts). */
	readonly rich: string;
	/** Its Markdown, where the page can draw it itself. */
	readonly blocks?: NoteBlock[] | null;
	/** The record's own values, for the form. */
	readonly text: string;
	readonly statusValue: string;
	readonly dateValue: string;
	/** The statuses to choose from; none for a deal's note. */
	readonly statuses: Labeled[];
}
const ICON = 'p-1 h-auto cursor-pointer';
const LABEL = 'flex items-center gap-2 text-sm leading-none font-medium text-muted-foreground select-none';
const MORE = 'space-y-3 mt-3 overflow-hidden origin-top transition-transform ease-in-out duration-300';

/** The form, mounted while editing. */
function NoteEditForm({ note, resource }: { note: NoteView; resource: string }) @{
	let options = state(false);
	let error = state(false);
	let saving = state(false);
	const close = (el: Element) => el.closest('[data-note]')?.dispatchEvent(new CustomEvent('noteclose'));
	const save = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text');
		error = !text.trim();
		if (!text.trim()) {
			notifyInvalid();
			return;
		}
		const at = field(form, 'date');
		saving = true;
		detached(async () => {
			try {
				// The field holds minutes: a date not touched keeps its seconds.
				const date = at === toLocalInput(note.dateValue) ? note.dateValue : (fromLocalInput(at) ?? note.dateValue);
				await update(resource, note.id, { text, date, ...(note.statuses.length ? { status: field(form, 'status') || null } : {}) });
				close(form);
				await refresh();
			} finally {
				saving = false;
			}
		});
	};

	<form class="mt-1" onSubmit={save}>
		<div class="space-y-2">
			<div data-slot="form-item" class="grid gap-2" role="group">
				<textarea data-slot="form-control" class={textarea(`${NOTE_TEXTAREA} min-h-[20rem]`)} placeholder="Add a note" rows="2" name="text" id={`note-${note.id}-text`} aria-invalid={error ? 'true' : 'false'}>{note.text}</textarea>
				@if (error) {
					<p class="text-sm text-destructive">Required</p>
				}
			</div>
			@if (!options) {
				<div class="flex justify-end items-center gap-2">
					<button type="button" tabindex="0" data-slot="button" class={button('link', 'sm', 'text-sm text-muted-foreground underline hover:no-underline p-0 h-auto cursor-pointer')} onClick={() => (options = true)}>Show options</button>
					<span class="text-sm text-muted-foreground">(change details)</span>
				</div>
			}
			<div class={options ? `${MORE} scale-y-100` : `${MORE} scale-y-0 max-h-0 h-0`} style={options ? 'overflow: visible;' : undefined}>
				<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
					<div hidden={!note.statuses.length}>
						<SelectField id={`note-${note.id}-status`} name="status" text="Status" required={false} options={note.statuses} initial={note.statusValue} />
					</div>
					<div data-slot="form-item" class="grid gap-2 text-primary" role="group">
						<label data-slot="form-label" class={LABEL} data-error="false" for={`note-${note.id}-date`}><span>Date</span></label>
						<input id={`note-${note.id}-date`} data-slot="form-control" aria-invalid="false" class={input(DATE)} type="datetime-local" value={toLocalInput(note.dateValue)} name="date" />
					</div>
				</div>
			</div>
		</div>
		<div class="flex justify-end mt-2 space-x-4">
			<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'cursor-pointer')} onClick={(event: MouseEvent) => close(event.target as Element)}>
				<CircleXIcon cls="w-4 h-4" />
				Cancel
			</button>
			<button type="submit" tabindex="0" data-slot="button" disabled={saving} data-disabled={saving ? '' : undefined} class={button('default', 'default', 'flex items-center gap-2 cursor-pointer')}>
				<SaveIcon cls="w-4 h-4" />
				Update note
			</button>
		</div>
	</form>
}

export function NoteItem({ note, resource, hasCompany, companyId, companyName, companyLogo, companyInitial }: { note: NoteView; resource: string; hasCompany: boolean; companyId: number; companyName: string; companyLogo: string | null; companyInitial: string }) @{
	let hover = state(false);
	let editing = state(false);
	let expanded = state(false);
	/** Whether two lines cut the text off; it stays so while expanded, for "Show less". */
	let cut = state(false);

	<div class="mb-4" data-note={String(note.id)} onMouseEnter={() => (hover = true)} onMouseLeave={() => (hover = false)} onNotecut={(event: Event) => (cut = (event as CustomEvent<boolean>).detail)} attach={noteCut} onNoteclose={() => {
		editing = false;
		hover = false;
	}}>
		<div class="flex items-center space-x-4 w-full">
			<span hidden={!hasCompany}>
				<a href={`/companies/${companyId}/show`}>
					<Avatar src={companyLogo} logoOf={companyName} first={companyInitial} cls="w-[20px] h-[20px]" fallbackCls="text-xs" />
				</a>
			</span>
			<div class="inline-flex h-full items-center text-sm text-muted-foreground">
				{note.who}{' '}
				@if (note.hasStatus) {
					<div class="group relative inline-block mr-2 ml-2">
						<span class="inline-block w-2.5 h-2.5 rounded-full" style={note.statusColor}></span>
						<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{note.statusLabel}</div>
					</div>
				}
			</div>
			<span class={hover ? 'visible' : 'invisible'}>
				<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Edit note" data-base-ui-tooltip-trigger="" class={button('ghost', 'sm', ICON)} onClick={() => (editing = !editing)}>
					<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-square-pen w-4 h-4" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" /></svg>
				</button>
				<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Delete note" data-base-ui-tooltip-trigger="" class={button('ghost', 'sm', ICON)} onClick={(event: MouseEvent) => (event.target as Element).dispatchEvent(new CustomEvent('notedelete', { bubbles: true, detail: note.id }))}>
					<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash2 lucide-trash-2 w-4 h-4" aria-hidden="true"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
				</button>
			</span>
			<div class="flex-1"></div>
			<span class="text-sm text-muted-foreground">{note.date}</span>
		</div>
		@if (editing) {
			<NoteEditForm note={note} resource={resource} />
		}
		@if (!editing) {
			<div class="pt-2 text-sm max-w-150">
				@if (note.first || expanded) {
					<div class={expanded ? 'overflow-hidden' : 'overflow-hidden max-h-[70vh]'} data-note-text={expanded ? 'expanded' : ''}>
						<div data-markdown={note.rich}>
							<div class={MARKDOWN}>
								@for (const p of note.paragraphs; key p.key) {
									<p>{p.text}</p>
								}
							</div>
							<div class={MARKDOWN}></div>
							<NoteBlocks blocks={note.blocks} cls={MARKDOWN} />
						</div>
					</div>
				}
				@if (!note.first && !expanded) {
					<p class="line-clamp-2" data-note-text="">{note.compact}</p>
				}
				@if (cut || (!note.first && !expanded)) {
					<button type="button" class="text-primary text-sm mt-1 underline hover:no-underline cursor-pointer" onClick={() => (expanded = !expanded)}>{expanded ? 'Show less' : 'Read more'}</button>
				}
			</div>
		}
	</div>
}

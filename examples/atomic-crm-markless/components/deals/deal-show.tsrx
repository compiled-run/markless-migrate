// acrm/deals/DealShow.tsx: a deal in a dialog over the board: company, name, Archive and Edit (Send back to the board
// and Delete once archived), closing date, budget, categories, stage, contacts, description, then its notes
// (notes/NoteCreate.tsx, NotesIterator.tsx). Closing goes back to the board.
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { Avatar } from '../avatar.tsrx';
import { InfinitePagination } from '../infinite-pagination.tsrx';
import { NoteItem } from '../note-item.tsrx';
import { ArchiveIcon } from '../icons/archive.tsrx';
import { ArchiveRestoreIcon } from '../icons/archive-restore.tsrx';
import { PencilIcon } from '../icons/pencil.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { TrashIcon } from '../icons/trash.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { askedAhead } from '../../lib/at-once.ts';
import { create, getList, update } from '../../lib/data.ts';
import { deleted } from '../../lib/deleted.ts';
import { field, fromLocalInput, toLocalInput } from '../../lib/forms.ts';
import { notify, notifyInvalid } from '../../lib/notify.ts';
import { DATE, growNote, NOTE_TEXTAREA, SEP } from '../../lib/notes-ui.ts';
import { badge, button, dialog, input, separator, textarea } from '../../lib/ui.ts';
import { listAddress } from '../../lib/list-memory.ts';
import { DEAL_CONTENT } from '../../lib/deal-dialogs.ts';
import { deal } from '../../server/pages.ts';

const ACTION = 'flex items-center gap-2 h-9';

export function DealShow({ dealId }: { dealId: string }) @{
	const page = computed(async () => deal(Number(dealId)));
	const id = Number(dealId);
	let open = state(true);
	const close = () => {
		open = false;
		void navigate(listAddress('/deals'), { scroll: false });
	};
	let options = state(false);
	let noteDate = state(toLocalInput(new Date()));
	let noteMissing = state(false);
	let saving = state(false);
	/** Deleted notes: their Undo is still to be had, and what was loaded has them yet. */
	let gone = state<number[]>([]);
	const notes = computed(() => page.view.notes.filter((note) => !gone.includes(note.id)));
	const addNote = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text').trim();
		if (!text) {
			noteMissing = true;
			notifyInvalid();
			return;
		}
		saving = true;
		try {
			const date = fromLocalInput(field(form, 'date')) ?? new Date().toISOString();
			await create('deal_notes', { deal_id: id, text, date, sales_id: page.me.id, attachments: [] });
			form.reset();
			notify('resources.notes.added');
			await update('deals', id, {});
		} finally {
			saving = false;
		}
	};
	const deleteNote = (noteId: number) => {
		gone = [...gone, noteId];
		deleted('deal_notes', [noteId], { message: 'resources.notes.deleted', undo: () => (gone = gone.filter((one) => one !== noteId)) });
	};
	const archive = async () => {
		try {
			await update('deals', id, { archived_at: new Date().toISOString() });
			notify('resources.deals.archived.success', { type: 'info' });
			close();
		} catch {
			notify('resources.deals.archived.error', { type: 'error' });
		}
	};
	const unarchive = async () => {
		try {
			const column = await getList('deals', { filter: { stage: page.view.deal.stage }, sort: { field: 'index', order: 'ASC' }, pagination: { page: 1, perPage: 1000 } });
			await Promise.all(column.data.map((d, i) => update('deals', d.id, { index: d.id === id ? 0 : i + 1, archived_at: d.id === id ? null : d.archived_at })));
			notify('resources.deals.unarchived.success', { type: 'info' });
			close();
		} catch {
			notify('resources.deals.unarchived.error', { type: 'error' });
		}
	};
	const deleteDeal = () => {
		deleted('deals', [id]);
		close();
	};

	@if (open) {
	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(DEAL_CONTENT)} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
				@try {
					<div class="space-y-2">
						@if (page.view.archived) {
							<div class="bg-orange-500 px-6 py-4">
								<h3 class="text-lg font-bold text-white">Archived Deal</h3>
							</div>
						}
						<div class="flex-1">
							<div class="flex justify-between items-start mb-8">
								<div class="flex items-center gap-4">
									@if (page.view.hasCompany) {
										<span>
											<a href={`/companies/${page.view.companyId}/show`}>
												<Avatar src={page.view.companyLogo} logoOf={page.view.companyName} first={page.view.companyInitial} cls="w-10 h-10" fallbackCls="text-sm" />
											</a>
										</span>
									}
									<h2 class="text-xl font-semibold">{page.view.name}</h2>
								</div>
								<div class={page.view.archived ? 'flex gap-2 ' : 'flex gap-2 pr-12'}>
									@if (!page.view.archived) {
										<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', ACTION)} data-load-focus="" onClick={archive}>
											<ArchiveIcon cls="w-4 h-4" />
											Archive
										</button>
									}
									@if (!page.view.archived) {
										<a class={button('outline')} href={`/deals/${id}`} aria-label="Edit" attach={askedAhead}>
											<PencilIcon />
											Edit
										</a>
									}
									@if (page.view.archived) {
										<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', ACTION)} onClick={unarchive}>
											<ArchiveRestoreIcon cls="w-4 h-4" />
											Send back to the board
										</button>
									}
									@if (page.view.archived) {
										<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer text-destructive hover:text-destructive')} onClick={deleteDeal}>
											<TrashIcon />
											Delete
										</button>
									}
								</div>
							</div>
							<div class="flex gap-8 m-4">
								<div class="flex flex-col mr-10">
									<span class="text-xs text-muted-foreground tracking-wide">Expected closing date</span>
									<div class="flex items-center gap-2">
										<span class="text-sm">{page.view.closing}</span>
										@if (page.view.past) {
											<span data-slot="badge" data-variant="destructive" class={badge('destructive')}>Past</span>
										}
									</div>
								</div>
								@if (page.view.hasAmount) {
									<div class="flex flex-col mr-10">
										<span class="text-xs text-muted-foreground tracking-wide">Budget</span>
										<span class="text-sm">{page.view.amount}</span>
									</div>
								}
								@if (page.view.hasCategories) {
									<div class="flex flex-col mr-10">
										<span class="text-xs text-muted-foreground tracking-wide">Categories</span>
										<span class="text-sm">{page.view.categories}</span>
									</div>
								}
								<div class="flex flex-col mr-10">
									<span class="text-xs text-muted-foreground tracking-wide">Stage</span>
									<span class="text-sm">{page.view.stage}</span>
								</div>
							</div>
							<div hidden={!page.view.hasContacts} class="m-4">
								<div class="flex flex-col min-h-12 mr-10">
									<span class="text-xs text-muted-foreground tracking-wide">Contacts</span>
									<div>
										<span>
											<div class="flex flex-row flex-wrap gap-4 mt-4">
												@for (const c of page.view.contacts; key c.id) {
													<div class="flex flex-row gap-4 items-center">
														<Avatar src={c.avatar} first={c.first} second={c.last} cls="w-10 h-10" fallbackCls="text-sm" />
														<div class="flex flex-col">
															<a class="text-sm hover:underline" href={`/contacts/${c.id}/show`}>{c.firstName} {c.lastName}</a>
															<span class="text-xs text-muted-foreground">{c.position}</span>
														</div>
													</div>
												}
											</div>
										</span>
									</div>
								</div>
							</div>
							@if (page.view.description) {
								<div class="m-4 whitespace-pre-line">
									<span class="text-xs text-muted-foreground tracking-wide">Description</span>
									<p class="text-sm leading-6">{page.view.description}</p>
								</div>
							}
							<div class="m-4">
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator('mb-4')}></div>
								<div class="mt-4">
								<form onSubmit={addNote}>
									<div class="space-y-3">
										<div class="space-y-2">
											<div data-slot="form-item" class="grid gap-2" role="group">
												<textarea data-slot="form-control" class={textarea(NOTE_TEXTAREA)} placeholder="Add a note" rows="2" name="text" id="note-text" attach={growNote} aria-invalid={noteMissing ? 'true' : 'false'} onInput={() => (noteMissing = false)}></textarea>
												@if (noteMissing) {
													<p class="text-sm text-destructive">A note or an attachment is required</p>
												}
											</div>
											<div hidden={options} class="flex justify-end items-center gap-2">
												<button type="button" tabindex="0" data-slot="button" class={button('link', 'sm', 'text-sm text-muted-foreground underline hover:no-underline p-0 h-auto cursor-pointer')} onClick={() => (options = !options)}>Show options</button>
												<span class="text-sm text-muted-foreground">(change details)</span>
											</div>
											<div class={options ? 'space-y-3 mt-3 overflow-hidden origin-top transition-transform ease-in-out duration-300 scale-y-100 max-h-[1000px]' : 'space-y-3 mt-3 overflow-hidden origin-top transition-transform ease-in-out duration-300 scale-y-0 max-h-0 h-0'} style={options ? 'overflow: visible;' : undefined}>
												<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
													<div data-slot="form-item" class="grid gap-2 text-primary" role="group">
														<label data-slot="form-label" class="flex items-center gap-2 text-sm leading-none font-medium text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 data-[error=true]:text-destructive" data-error="false" for="note-date"><span>Date</span></label>
														<input id="note-date" data-slot="form-control" aria-invalid="false" class={input(DATE)} type="datetime-local" value={noteDate} name="date" />
													</div>
												</div>
											</div>
										</div>
										<div class="flex justify-end">
											<button type="submit" tabindex="0" data-slot="button" disabled={saving} data-disabled={saving ? '' : undefined} class={button('default', 'default', 'cursor-pointer')}>
												<SaveIcon cls="h-4 w-4" />
												Add this note
											</button>
										</div>
									</div>
								</form>
								<div class="mt-4 space-y-4" onNotedelete={(event: Event) => deleteNote((event as CustomEvent<number>).detail)}>
									@for (const note of notes; key note.id) {
										<div class="space-y-4">
											@if (!note.first) {
												<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
											}
											<NoteItem note={note} resource="deal_notes" hasCompany={page.view.hasCompany} companyId={page.view.companyId} companyName={page.view.companyName} companyLogo={page.view.companyLogo} companyInitial={page.view.companyInitial} />
										</div>
									}
								</div>
								<InfinitePagination more={false} />
								</div>
							</div>
						</div>
					</div>
				} @pending {
					<span></span>
				}
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
	</div>
	}
}

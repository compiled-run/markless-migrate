// acrm/deals/DealShow.tsx: a deal in a dialog over the board: company, name, Archive and Edit (Send back to the board
// and Delete once archived), closing date, budget, categories, stage, contacts, description, then its notes
// (notes/NoteCreate.tsx, NotesIterator.tsx). Closing goes back to the board.
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { Avatar } from '../avatar.tsrx';
import { InfinitePagination } from '../infinite-pagination.tsrx';
import { ArchiveIcon, ArchiveRestoreIcon, PencilIcon, SaveIcon, TrashIcon, XIcon } from '../icons.tsrx';
import { create, getList, remove, update } from '../../lib/data.ts';
import { dealView } from '../../lib/deals.ts';
import { field, fromLocalInput, toLocalInput } from '../../lib/forms.ts';
import { notify } from '../../lib/notify.ts';
import { DATE, MARKDOWN, NOTE_TEXTAREA, SEP } from '../../lib/notes-ui.ts';
import { refresh } from '../../lib/refresh.ts';
import { badge, button, dialog, input, separator, textarea } from '../../lib/ui.ts';

const CONTENT = 'lg:max-w-4xl p-4 overflow-y-auto max-h-9/10 top-1/20 translate-y-0';
const ACTION = 'flex items-center gap-2 h-9';

export function DealShow({ dealId, meId }: { dealId: string; meId: number }) @{
	const id = Number(dealId);
	const page = computed(async () => ({ view: await dealView(id, meId) }));
	let options = state(false);
	let noteDate = state(toLocalInput(new Date()));
	let saving = state(false);
	let expanded = state<number[]>([]);
	const close = () => void navigate('/deals', { scroll: false });
	const addNote = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text').trim();
		if (!text) return;
		saving = true;
		try {
			const date = fromLocalInput(field(form, 'date')) ?? new Date().toISOString();
			await create('deal_notes', { deal_id: id, text, date, sales_id: meId, attachments: [] });
			await update('deals', id, {});
			form.reset();
			notify('resources.notes.added');
			await refresh();
		} finally {
			saving = false;
		}
	};
	const deleteNote = (noteId: number) => {
		notify('resources.notes.deleted', { undoable: true, commit: async () => {
			await remove('deal_notes', noteId);
			await refresh();
		} });
	};
	const archive = async () => {
		try {
			await update('deals', id, { archived_at: new Date().toISOString() });
			await navigate('/deals', { scroll: false });
			notify('resources.deals.archived.success', { type: 'info' });
		} catch {
			notify('resources.deals.archived.error', { type: 'error' });
		}
	};
	const unarchive = async () => {
		try {
			const deal = page.view.deal;
			const column = await getList('deals', { filter: { stage: deal.stage }, sort: { field: 'index', order: 'ASC' }, pagination: { page: 1, perPage: 1000 } });
			await Promise.all(column.data.map((d, i) => update('deals', d.id, { index: d.id === id ? 0 : i + 1, archived_at: d.id === id ? null : d.archived_at })));
			await navigate('/deals', { scroll: false });
			notify('resources.deals.unarchived.success', { type: 'info' });
		} catch {
			notify('resources.deals.unarchived.error', { type: 'error' });
		}
	};
	const deleteDeal = () => {
		notify('ra.notification.deleted', { messageArgs: { smart_count: 1 }, undoable: true, commit: () => remove('deals', id) });
		void navigate('/deals', { scroll: false });
	};

	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(CONTENT)} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			@try {
				<div class="space-y-2">
					<div class="bg-orange-500 px-6 py-4" hidden={!page.view.archived}>
						<h3 class="text-lg font-bold text-white">Archived Deal</h3>
					</div>
					<div class="flex-1">
						<div class="flex justify-between items-start mb-8">
							<div class="flex items-center gap-4">
								<span hidden={!page.view.hasCompany}>
									<a href={`/companies/${page.view.companyId}/show`}>
										<Avatar src={page.view.companyLogo} first={page.view.companyInitial} cls="w-10 h-10" fallbackCls="text-sm" />
									</a>
								</span>
								<h2 class="text-xl font-semibold">{page.view.name}</h2>
							</div>
							<div class={page.view.archived ? 'flex gap-2 ' : 'flex gap-2 pr-12'}>
								<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', ACTION)} hidden={page.view.archived} onClick={archive}>
									<ArchiveIcon cls="w-4 h-4" />
									Archive
								</button>
								<a class={button('outline')} hidden={page.view.archived} href={`/deals/${id}`} aria-label="Edit">
									<PencilIcon />
									Edit
								</a>
								<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', ACTION)} hidden={!page.view.archived} onClick={unarchive}>
									<ArchiveRestoreIcon cls="w-4 h-4" />
									Send back to the board
								</button>
								<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer text-destructive hover:text-destructive')} hidden={!page.view.archived} onClick={deleteDeal}>
									<TrashIcon />
									Delete
								</button>
							</div>
						</div>
						<div class="flex gap-8 m-4">
							<div class="flex flex-col mr-10">
								<span class="text-xs text-muted-foreground tracking-wide">Expected closing date</span>
								<div class="flex items-center gap-2">
									<span class="text-sm">{page.view.closing}</span>
									<span data-slot="badge" data-variant="destructive" class={badge('destructive')} hidden={!page.view.past}>Past</span>
								</div>
							</div>
							<div class="flex flex-col mr-10" hidden={!page.view.hasAmount}>
								<span class="text-xs text-muted-foreground tracking-wide">Budget</span>
								<span class="text-sm">{page.view.amount}</span>
							</div>
							<div class="flex flex-col mr-10" hidden={!page.view.hasCategories}>
								<span class="text-xs text-muted-foreground tracking-wide">Categories</span>
								<span class="text-sm">{page.view.categories}</span>
							</div>
							<div class="flex flex-col mr-10">
								<span class="text-xs text-muted-foreground tracking-wide">Stage</span>
								<span class="text-sm">{page.view.stage}</span>
							</div>
						</div>
						<div class="m-4" hidden={!page.view.hasContacts}>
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
						<div class="m-4 whitespace-pre-line" hidden={!page.view.description}>
							<span class="text-xs text-muted-foreground tracking-wide">Description</span>
							<p class="text-sm leading-6">{page.view.description}</p>
						</div>
						<div class="m-4">
							<div data-orientation="horizontal" role="none" data-slot="separator" class={separator('mb-4')}></div>
							<div class="mt-4">
							<form onSubmit={addNote}>
								<div class="space-y-3">
									<div class="space-y-2">
										<div data-slot="form-item" class="grid gap-2" role="group">
											<textarea data-slot="form-control" class={textarea(NOTE_TEXTAREA)} placeholder="Add a note" rows="2" name="text" id="note-text" aria-invalid="false"></textarea>
										</div>
										<div class="flex justify-end items-center gap-2">
											<button type="button" tabindex="0" data-slot="button" class={button('link', 'sm', 'text-sm text-muted-foreground cursor-pointer px-0')} onClick={() => (options = !options)}>Show options</button>
											<span class="text-sm text-muted-foreground">(attach files, or change details)</span>
										</div>
										<div class={options ? 'space-y-3 mt-3 overflow-hidden origin-top transition-transform ease-in-out duration-300 scale-y-100 max-h-[1000px]' : 'space-y-3 mt-3 overflow-hidden origin-top transition-transform ease-in-out duration-300 scale-y-0 max-h-0 h-0'}>
											<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
												<div data-slot="form-item" class="grid gap-2 text-primary" role="group">
													<label data-slot="form-label" class="flex items-center gap-2 text-sm leading-none font-medium text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 data-[error=true]:text-destructive" data-error="false" for="note-date"><span>Date</span></label>
													<input id="note-date" data-slot="form-control" aria-invalid="false" class={input(DATE)} type="datetime-local" value={noteDate} name="date" />
												</div>
											</div>
											<div data-slot="form-item" class="grid gap-2 w-full" role="group">
												<label data-slot="form-label" class="flex items-center gap-2 text-sm leading-none font-medium text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 data-[error=true]:text-destructive cursor-pointer" data-error="false" for="note-attachments"><span>Attachments</span></label>
												<div role="presentation" tabindex="0" class="border-2 border-dashed border-muted rounded-lg p-6 text-center transition-colors hover:border-sidebar-ring focus:outline-none bg-muted text-muted-foreground cursor-pointer">
													<input id="note-attachments" multiple="" tabindex="-1" type="file" name="attachments" style="border: 0px; clip: rect(0px, 0px, 0px, 0px); clip-path: inset(50%); height: 1px; margin: 0px -1px -1px 0px; overflow: hidden; padding: 0px; position: absolute; width: 1px; white-space: nowrap;" />
													<p class="text-sm">Drop some files to upload, or click to select one.</p>
												</div>
												<div class="previews flex flex-col gap-1"></div>
											</div>
										</div>
									</div>
									<div class="flex justify-end">
										<button type="submit" tabindex="0" data-slot="button" disabled={saving} class={button('default', 'default', 'flex items-center gap-2 cursor-pointer')}>
											<SaveIcon cls="h-4 w-4" />
											Add this note
										</button>
									</div>
								</div>
							</form>
							<div class="mt-4 space-y-4">
								@for (const note of page.view.notes; key note.id) {
									<div class="space-y-4">
										<div hidden={note.first} data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
										<div class="mb-4">
											<div class="flex items-center space-x-4 w-full">
												<span hidden={!page.view.hasCompany}>
													<a href={`/companies/${page.view.companyId}/show`}>
														<Avatar src={page.view.companyLogo} first={page.view.companyInitial} cls="w-[20px] h-[20px]" fallbackCls="text-xs" />
													</a>
												</span>
												<div class="inline-flex h-full items-center text-sm text-muted-foreground">
													{note.who}
												</div>
												<span class="invisible">
													<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Edit note" data-base-ui-tooltip-trigger="" class={button('ghost', 'icon-sm', 'p-1 h-auto cursor-pointer')}>
														<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-square-pen w-4 h-4" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" /></svg>
													</button>
													<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Delete note" data-base-ui-tooltip-trigger="" class={button('ghost', 'icon-sm', 'p-1 h-auto cursor-pointer')} onClick={() => deleteNote(note.id)}>
														<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash2 lucide-trash-2 w-4 h-4" aria-hidden="true"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
													</button>
												</span>
												<div class="flex-1"></div>
												<span class="text-sm text-muted-foreground">{note.date}</span>
											</div>
											<div class="pt-2 text-sm max-w-150">
												<div class="overflow-hidden max-h-[70vh]" hidden={!note.first}>
													<div class={MARKDOWN}>
														@for (const p of note.paragraphs; key p.key) {
															<p>{p.text}</p>
														}
													</div>
												</div>
												<p class={expanded.includes(note.id) ? '' : 'line-clamp-2'} hidden={note.first}>{note.compact}</p>
												<button hidden={note.first || note.compact.length < 180} class="text-primary text-sm mt-1 underline hover:no-underline cursor-pointer" onClick={() => (expanded = expanded.includes(note.id) ? expanded.filter((n) => n !== note.id) : [...expanded, note.id])}>{expanded.includes(note.id) ? 'Show less' : 'Read more'}</button>
											</div>
										</div>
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

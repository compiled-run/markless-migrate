// /contacts/:id/show: acrm/contacts/ContactShow.tsx (desktop): the contact, a note form, the notes newest first,
// and the aside (edit, status, personal info, background, tags, tasks, delete).
import { computed, state } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { AddTask } from '../../../components/add-task.tsrx';
import { Avatar } from '../../../components/avatar.tsrx';
import { InfinitePagination } from '../../../components/infinite-pagination.tsrx';
import { PencilIcon, PlusIcon, SaveIcon } from '../../../components/icons.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { MobileContactShow } from '../../../components/mobile/contact-show.tsrx';
import { MobileLayout } from '../../../components/mobile/layout.tsrx';
import { SelectField } from '../../../components/select-field.tsrx';
import { TasksByDueDate } from '../../../components/tasks-by-due-date.tsrx';
import { contactPage } from '../../../lib/contact-show.ts';
import { create, identity, isMobile, remove, update } from '../../../lib/data.ts';
import { activeSales } from '../../../lib/sales.ts';
import { field, fromLocalInput, toLocalInput } from '../../../lib/forms.ts';
import { notify } from '../../../lib/notify.ts';
import { refresh } from '../../../lib/refresh.ts';
import { NOTE_STATUSES } from '../../../lib/config.ts';
import { placePopup } from '../../../lib/behaviors.ts';
import { DATE, MARKDOWN, NOTE_TEXTAREA, SEP } from '../../../lib/notes-ui.ts';
import { button, card, cardContent, menu, textarea, input } from '../../../lib/ui.ts';


export default function ContactShow({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		const [view, sales] = await Promise.all([contactPage(Number(params.id), me!.id), mobile ? activeSales() : Promise.resolve([])]);
		return { me: me!, mobile, sales, view };
	});
	let options = state(false);
	let noteDate = state(toLocalInput(new Date()));
	let saving = state(false);
	let expanded = state<number[]>([]);
	let tagMenu = state(false);
	const contactId = Number(params.id);

	const addNote = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text').trim();
		if (!text) return;
		saving = true;
		try {
			const date = fromLocalInput(field(form, 'date')) ?? new Date().toISOString();
			const status = field(form, 'status') || null;
			await create('contact_notes', { contact_id: contactId, text, date, status, sales_id: page.me.id, attachments: [] });
			await update('contacts', contactId, { last_seen: date, ...(status ? { status } : {}) });
			form.reset();
			notify('resources.notes.added');
			await refresh();
		} finally {
			saving = false;
		}
	};
	const deleteNote = (id: number) => {
		notify('resources.notes.deleted', { undoable: true, commit: async () => {
			await remove('contact_notes', id);
			await refresh();
		} });
	};
	const setStatus = async (event: Event) => {
		const value = String((event as CustomEvent<string>).detail ?? '');
		await update('contacts', contactId, { status: value || null });
	};
	const removeTag = async (tagId: number) => {
		await update('contacts', contactId, { tags: (page.view.contact.tags as number[]).filter((t) => t !== tagId) });
		await refresh();
	};
	const addTag = async (tagId: number) => {
		tagMenu = false;
		await update('contacts', contactId, { tags: [...(page.view.contact.tags as number[]), tagId] });
		await refresh();
	};
	const deleteContact = () => {
		notify('ra.notification.deleted', { messageArgs: { smart_count: 1 }, undoable: true, commit: () => remove('contacts', contactId) });
		void navigate('/contacts');
	};

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={page.view.contact.id} contactName={page.view.name}>
				<MobileContactShow contactId={page.view.contact.id} search={url.search} name={page.view.name} first={page.view.first} last={page.view.last} avatarSrc={page.view.avatarSrc} position={page.view.position} hasCompany={page.view.hasCompany} companyId={page.view.companyId} companyName={page.view.companyName} companyLogo={page.view.companyLogo} companyInitial={page.view.companyInitial} taskCount={page.view.taskCount} notes={page.view.mobileNotes} statusLabel={page.view.statusLabel} background={page.view.background} />
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div class="mt-2 mb-2 flex gap-8">
					<div class="flex-1">
						<div data-slot="card" data-size="default" class={card()}>
							<div data-slot="card-content" class={cardContent()}>
								<div class="flex">
									<Avatar src={page.view.avatarSrc} first={page.view.first} second={page.view.last} cls="w-10 h-10" fallbackCls="text-sm" />
									<div class="ml-2 flex-1">
										<h5 class="text-xl font-semibold">{page.view.name}</h5>
										<div class="inline-flex text-sm text-muted-foreground">
											{page.view.position}
											<span hidden={!page.view.hasCompany}>
												<a href={`/companies/${page.view.companyId}/show`}>{'\u00a0'}<span>{page.view.companyName}</span></a>
											</span>
										</div>
									</div>
									<div hidden={!page.view.hasCompany}>
										<span class="no-underline">
											<a href={`/companies/${page.view.companyId}/show`}>
												<Avatar src={page.view.companyLogo} first={page.view.companyInitial} cls="w-10 h-10" fallbackCls="text-sm" />
											</a>
										</span>
									</div>
								</div>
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
														<SelectField id="note-status" name="status" text="Status" required={false} options={NOTE_STATUSES} initial={page.view.statusValue} />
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
															{note.who}{' '}
															<div class="group relative inline-block mr-2 ml-2" hidden={!note.hasStatus}>
																<span class="inline-block w-2.5 h-2.5 rounded-full" style={note.statusColor}></span>
																<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{note.statusLabel}</div>
															</div>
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
					<div class="hidden sm:block w-92 min-w-92 text-sm">
						<div class="mb-4 -ml-1">
							<a class={button('outline', 'default')} aria-label="Edit contact" href={`/contacts/${params.id}`}>
								<PencilIcon />
								Edit contact
							</a>
						</div>
						<div class="mb-6 text-sm">
							<h3 class="font-medium pb-1">Status</h3>
							<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
							<div class="pt-2 flex flex-col gap-1">
								<div class="[&_button]:w-auto" onSelectchange={setStatus}>
									<SelectField id="aside-status" name="aside_status" text="" required={false} options={NOTE_STATUSES} initial={page.view.statusValue} swatch={true} />
								</div>
							</div>
						</div>
						<div class="mb-6 text-sm">
							<h3 class="font-medium pb-1">Personal info</h3>
							<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
							<div class="pt-2 flex flex-col gap-1">
								<div>
									<div class="flex gap-2 flex-col gap-y-0">
										@for (const e of page.view.emails; key e.key) {
											<div class="flex flex-row items-center gap-x-2 py-1 min-h-6">
												<button type="button" title="Copy" class="text-muted-foreground hover:text-foreground transition-colors cursor-pointer" onClick={() => navigator.clipboard?.writeText(e.email)}>
													<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-mail w-4 h-4" aria-hidden="true"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><rect x="2" y="4" width="20" height="16" rx="2" /></svg>
												</button>
												<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
													<a class="underline hover:no-underline" href={`mailto:${e.email}`}>{e.email}</a>
												</div>
											</div>
										}
									</div>
									<div class="flex gap-2 flex-col gap-y-0">
										@for (const p of page.view.phones; key p.key) {
											<div class="flex flex-row items-center gap-x-2 py-1 min-h-6">
												<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-phone w-4 h-4 text-muted-foreground" aria-hidden="true"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" /></svg>
												<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
													<a class="underline hover:no-underline" href={p.href}>{p.number}</a>
												</div>
											</div>
										}
									</div>
									<div class="flex flex-row items-center gap-x-2 py-1 min-h-6" hidden={!page.view.gender}>
										<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
											<div>{page.view.gender}</div>
										</div>
									</div>
								</div>
							</div>
						</div>
						<div class="mb-6 text-sm">
							<h3 class="font-medium pb-1">Background info</h3>
							<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
							<div class="pt-2 flex flex-col gap-1">
								<div>
									<div class="pb-2 text-sm" hidden={!page.view.background}><span>{page.view.background}</span></div>
									<div class="text-muted-foreground md:py-0.5"><span class="text-sm">{page.view.addedOn}</span></div>
									<div class="text-muted-foreground md:py-0.5"><span class="text-sm">{page.view.lastActivity}</span></div>
									<div class="inline-flex text-muted-foreground text-sm md:py-0.5">{page.view.followedBy}</div>
								</div>
							</div>
						</div>
						<div class="mb-6 text-sm">
							<h3 class="font-medium pb-1">Tags</h3>
							<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
							<div class="pt-2 flex flex-col gap-1">
								<div class="flex flex-wrap gap-2">
									@for (const tag of page.view.tags; key tag.id) {
										<div>
											<div class="text-black inline-flex items-center gap-1 px-4 md:px-2 py-2 md:py-1 rounded-full text-sm md:text-xs" style={tag.style}>
												{tag.name}
												<button class="transition-colors p-0 ml-1 cursor-pointer" onClick={() => removeTag(tag.id)}>
													<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x w-4 h-4 md:w-3 md:h-3" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
												</button>
											</div>
										</div>
									}
									<div>
										<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={tagMenu ? 'true' : 'false'} id="add-tag-trigger" class={button('outline', 'sm', 'h-6 cursor-pointer')} onClick={() => {
											tagMenu = !tagMenu;
											if (tagMenu) placePopup('add-tag-trigger', 'add-tag-pos', 'bottom', 'start');
										}}>
											<PlusIcon cls="w-4 h-4 md:w-3 md:h-3 mr-1" />
											Add tag
										</button>
									</div>
								</div>
							</div>
						</div>
						<div class="mb-6 text-sm">
							<h3 class="font-medium pb-1">Tasks</h3>
							<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
							<div class="pt-2 flex flex-col gap-1">
								<TasksByDueDate saleId={null} contactId={contactId} perPage={1000} empty="" />
								<div class="my-2">
									<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-6 cursor-pointer')} onClick={() => document.querySelector<HTMLElement>('[data-task-creator]')?.dispatchEvent(new CustomEvent('opentask', { detail: { contactId, contactName: page.view.name } }))}>
										<PlusIcon cls="w-4 h-4" />
										Add task
									</button>
								</div>
							</div>
						</div>
					</div>
				</div>
				<AddTask meId={page.me.id} />
				<div data-base-ui-portal="" hidden={!tagMenu}>
					<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (tagMenu = false)}></div>
					<div role="presentation" class="isolate z-50 outline-none" id="add-tag-pos">
						<div tabindex="-1" role="menu" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (tagMenu = false)}>
							@for (const tag of page.view.otherTags; key tag.id) {
								<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => addTag(tag.id)}>
									<span class="text-black inline-flex items-center px-2 py-1 rounded-full text-xs" style={tag.style}>{tag.name}</span>
								</div>
							}
						</div>
					</div>
				</div>
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}


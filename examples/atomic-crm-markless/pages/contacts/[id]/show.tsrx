// /contacts/:id/show: acrm/contacts/ContactShow.tsx (desktop): the contact, a note form, the notes newest first,
// and the aside (edit, status, personal info, background, tags, tasks, delete).
import { computed, state } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { AddTask } from '../../../components/add-task.tsrx';
import { Avatar } from '../../../components/avatar.tsrx';
import { InfinitePagination } from '../../../components/infinite-pagination.tsrx';
import { PencilIcon } from '../../../components/icons/pencil.tsrx';
import { PlusIcon } from '../../../components/icons/plus.tsrx';
import { SaveIcon } from '../../../components/icons/save.tsrx';
import { ContactAside } from '../../../components/contacts/contact-aside.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { MobileContactShow } from '../../../components/mobile/contact-show.tsrx';
import { MobileLayout } from '../../../components/mobile/layout.tsrx';
import { NoteItem } from '../../../components/note-item.tsrx';
import { SelectField } from '../../../components/select-field.tsrx';
import { TasksByDueDate } from '../../../components/tasks-by-due-date.tsrx';
import { contactPage } from '../../../lib/contact-show.ts';
import { create, identity, isMobile, update } from '../../../lib/data.ts';
import { deleted } from '../../../lib/deleted.ts';
import { activeSales } from '../../../lib/sales.ts';
import { field, fromLocalInput, toLocalInput } from '../../../lib/forms.ts';
import { notify, notifyInvalid } from '../../../lib/notify.ts';
import { trackContact } from '../../../lib/recent-contacts.ts';
import { detached, refresh } from '../../../lib/refresh.ts';
import { placePopup } from '../../../lib/behaviors.ts';
import { DATE, growNote, NOTE_TEXTAREA, SEP } from '../../../lib/notes-ui.ts';
import { button, card, cardContent, menu, textarea, input } from '../../../lib/ui.ts';
import { contactAhead } from '../../../lib/ahead.ts';
import { listAddress } from '../../../lib/list-memory.ts';


export default function ContactShow({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		void contactAhead(Number(params.id));
		const [view, sales] = await Promise.all([contactPage(Number(params.id), me!.id), mobile ? activeSales() : Promise.resolve([])]);
		return { me: me!, mobile, sales, view };
	});
	let options = state(false);
	let noteDate = state(toLocalInput(new Date()));
	let noteMissing = state(false);
	let saving = state(false);
	const contactId = Number(params.id);

	const addNote = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text').trim();
		if (!text) {
			noteMissing = true;
			notifyInvalid();
			return;
		}
		saving = true;
		detached(async () => {
			try {
				const date = fromLocalInput(field(form, 'date')) ?? new Date().toISOString();
				const status = field(form, 'status') || null;
				await create('contact_notes', { contact_id: contactId, text, date, status, sales_id: page.me.id, attachments: [] });
				form.reset();
				notify('resources.notes.added');
				// The note first: a save under way makes the router ask for the page a second time.
				await refresh();
				await update('contacts', contactId, { last_seen: date, ...(status ? { status } : {}) });
				await refresh();
			} finally {
				saving = false;
			}
		});
	};
	const deleteNote = (id: number) => {
		deleted('contact_notes', [id], { message: 'resources.notes.deleted' });
		void refresh();
	};
	const deleteContact = () => {
		deleted('contacts', [contactId], { list: '/contacts' });
		void navigate(listAddress('/contacts'));
	};

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={page.view.contact.id} contactName={page.view.name}>
				<MobileContactShow contactId={page.view.contact.id} meId={page.me.id} search={url.search} name={page.view.name} first={page.view.first} last={page.view.last} avatarSrc={page.view.avatarSrc} position={page.view.position} hasCompany={page.view.hasCompany} companyId={page.view.companyId} companyName={page.view.companyName} companyLogo={page.view.companyLogo} companyInitial={page.view.companyInitial} taskCount={page.view.taskCount} notes={page.view.mobileNotes} view={page.view} sales={page.sales} />
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div class="mt-2 mb-2 flex gap-8" data-contact-viewed={String(page.view.contact.id)} attach={trackContact}>
					<div class="flex-1">
						<div data-slot="card" data-size="default" class={card()}>
							<div data-slot="card-content" class={cardContent()}>
								<div class="flex">
									<Avatar src={page.view.avatarSrc} first={page.view.first} second={page.view.last} cls="w-10 h-10" fallbackCls="text-sm" />
									<div class="ml-2 flex-1">
										<h5 class="text-xl font-semibold">{page.view.name}</h5>
										<div class="inline-flex text-sm text-muted-foreground">
											{page.view.position}
											@if (page.view.hasCompany) {
												<span>
													<a href={`/companies/${page.view.companyId}/show`}>{'\u00a0'}<span>{page.view.companyName}</span></a>
												</span>
											}
										</div>
									</div>
									@if (page.view.hasCompany) {
										<div>
											<span class="no-underline">
												<a href={`/companies/${page.view.companyId}/show`}>
													<Avatar src={page.view.companyLogo} logoOf={page.view.companyName} first={page.view.companyInitial} cls="w-10 h-10" fallbackCls="text-sm" />
												</a>
											</span>
										</div>
									}
								</div>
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
														<SelectField id="note-status" name="status" text="Status" required={false} options={page.view.noteStatuses} initial={page.view.statusValue} />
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
										@for (const note of page.view.notes; key note.id) {
											<div class="space-y-4">
												@if (!note.first) {
													<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
												}
												<NoteItem note={note} resource="contact_notes" hasCompany={page.view.hasCompany} companyId={page.view.companyId} companyName={page.view.companyName} companyLogo={page.view.companyLogo} companyInitial={page.view.companyInitial} />
											</div>
										}
									</div>
									<InfinitePagination more={false} />
								</div>
							</div>
						</div>
					</div>
					<ContactAside link="edit" view={page.view} meId={page.me.id} />
				</div>
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}


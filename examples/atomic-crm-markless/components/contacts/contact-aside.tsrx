// acrm/contacts/ContactAside.tsx: Edit (on the contact's page) or Show (on its edit page); status, personal info,
// background, tags (added and removed in place), tasks with "Add task"; on the edit page, Export to vCard, Merge and
// Delete. Merge opens its dialog (components/contacts/merge-dialog.tsrx).
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { AddTask } from '../add-task.tsrx';
import { DownloadIcon, EyeIcon, GenderIcon, LinkedinIcon, PencilIcon, PlusIcon, TrashIcon } from '../icons.tsrx';
import { MergeButton } from './merge-dialog.tsrx';
import { SelectField } from '../select-field.tsrx';
import { TasksByDueDate } from '../tasks-by-due-date.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import type { contactPage } from '../../lib/contact-show.ts';
import { remove, update } from '../../lib/data.ts';
import { notify } from '../../lib/notify.ts';
import { SEP } from '../../lib/notes-ui.ts';
import { refresh } from '../../lib/refresh.ts';
import { button, menu } from '../../lib/ui.ts';
import { downloadVCard } from '../../lib/vcard.ts';
import { listAddress } from '../../lib/list-memory.ts';

const DELETE = 'h-6 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40';

export function ContactAside({ link, view, meId }: { link: string; view: Awaited<ReturnType<typeof contactPage>>; meId: number }) @{
	let tagMenu = state(false);
	const setStatus = async (event: Event) => {
		const value = String((event as CustomEvent<string>).detail ?? '');
		await update('contacts', view.contact.id, { status: value || null });
	};
	const removeTag = async (tagId: number) => {
		await update('contacts', view.contact.id, { tags: (view.contact.tags as number[]).filter((t) => t !== tagId) });
		await refresh();
	};
	const addTag = async (tagId: number) => {
		tagMenu = false;
		await update('contacts', view.contact.id, { tags: [...(view.contact.tags as number[]), tagId] });
		await refresh();
	};
	const deleteContact = () => {
		notify('ra.notification.deleted', { messageArgs: { smart_count: 1 }, undoable: true, commit: () => remove('contacts', view.contact.id) });
		void navigate(listAddress('/contacts'));
	};
	const exportVCard = () => downloadVCard(view.contact);

	<span style="display: contents;">
		<div class="hidden sm:block w-92 min-w-92 text-sm">
			<div class="mb-4 -ml-1">
				@if (link === 'edit') {
					<a class={button('outline', 'default')} aria-label="Edit contact" href={`/contacts/${view.contact.id}`}>
						<PencilIcon />
						Edit contact
					</a>
				}
				@if (link !== 'edit') {
					<a class={button('outline', 'default')} aria-label="Show contact" href={`/contacts/${view.contact.id}/show`}>
						<EyeIcon />
						Show contact
					</a>
				}
			</div>
			<div class="mb-6 text-sm">
				<h3 class="font-medium pb-1">Status</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
				<div class="pt-2 flex flex-col gap-1">
					<div class="[&_button]:w-auto" onSelectchange={setStatus}>
						<SelectField id="aside-status" name="aside_status" text="" required={false} options={view.noteStatuses} initial={view.statusValue} swatch={true} bare={true} />
					</div>
				</div>
			</div>
			<div class="mb-6 text-sm">
				<h3 class="font-medium pb-1">Personal info</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
				<div class="pt-2 flex flex-col gap-1">
					<div>
						<div class="flex gap-2 flex-col gap-y-0">
							@for (const e of view.emails; key e.key) {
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
						@if (view.newsletter) {
							<p class="pl-6 py-1 text-sm text-muted-foreground">Has newsletter</p>
						}
						<div hidden={!view.linkedin} class="flex flex-row items-center gap-x-2 py-1 min-h-6">
							<LinkedinIcon cls="w-4 h-4 text-muted-foreground" />
							<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
								<a class="underline hover:no-underline text-sm text-muted-foreground" href={view.linkedin} target="_blank" rel="noopener noreferrer" title={view.linkedin}>LinkedIn</a>
							</div>
						</div>
						<div class="flex gap-2 flex-col gap-y-0">
							@for (const p of view.phones; key p.key) {
								<div class="flex flex-row items-center gap-x-2 py-1 min-h-6">
									<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-phone w-4 h-4 text-muted-foreground" aria-hidden="true"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" /></svg>
									<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
										<a class="underline hover:no-underline" href={p.href}>{p.number}</a>
										<span class="text-muted-foreground" hidden={p.type === 'Other'}>{p.type}</span>
									</div>
								</div>
							}
						</div>
						<div hidden={!view.gender} class="flex flex-row items-center gap-x-2 py-1 min-h-6">
							<GenderIcon gender={view.genderValue} />
							<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
								<div>{view.gender}</div>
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
						@if (view.background) {
							<div class="pb-2 text-sm"><span>{view.background}</span></div>
						}
						<div class="text-muted-foreground md:py-0.5"><span class="text-sm">{view.addedOn}</span></div>
						<div class="text-muted-foreground md:py-0.5"><span class="text-sm">{view.lastActivity}</span></div>
						<div class="inline-flex text-muted-foreground text-sm md:py-0.5">{view.followedBy}</div>
					</div>
				</div>
			</div>
			<div class="mb-6 text-sm">
				<h3 class="font-medium pb-1">Tags</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
				<div class="pt-2 flex flex-col gap-1">
					<div class="flex flex-wrap gap-2">
						@for (const tag of view.tags; key tag.id) {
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
					<TasksByDueDate saleId={null} contactId={view.contact.id} perPage={1000} empty="" />
					<div class="my-2">
						<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-6 cursor-pointer')} onClick={() => document.querySelector<HTMLElement>('[data-task-creator]')?.dispatchEvent(new CustomEvent('opentask', { detail: { contactId: view.contact.id, contactName: view.name } }))}>
							<PlusIcon cls="w-4 h-4" />
							Add task
						</button>
					</div>
				</div>
			</div>
			@if (link !== 'edit') {
				<div class="mt-6 pt-6 border-t hidden sm:flex flex-col gap-2 items-start">
					<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-6 cursor-pointer')} onClick={exportVCard}>
						<DownloadIcon cls="w-4 h-4" />
						Export to vCard
					</button>
					<MergeButton loser={view.mergeLoser} />
				</div>
			}
			@if (link !== 'edit') {
				<div class="mt-6 pt-6 border-t hidden sm:flex flex-col gap-2 items-start">
					<button type="button" tabindex="0" data-slot="button" aria-label="Delete" class={button('outline', 'sm', DELETE)} onClick={deleteContact}>
						<TrashIcon />
						Delete
					</button>
				</div>
			}
		</div>
		<AddTask meId={meId} taskTypes={view.taskTypes} pickContact={false} />
		@if (tagMenu) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (tagMenu = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="add-tag-pos">
					<div tabindex="-1" role="menu" aria-labelledby="add-tag-trigger" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (tagMenu = false)}>
						@for (const tag of view.otherTags; key tag.id) {
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => addTag(tag.id)}>
								<span class="text-black inline-flex items-center px-2 py-1 rounded-full text-xs" style={tag.style}>{tag.name}</span>
							</div>
						}
					</div>
				</div>
			</div>
		}
	</span>
}

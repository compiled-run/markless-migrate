// acrm/contacts/ContactAside.tsx: Edit (on the contact's page) or Show (on its edit page); status, personal info,
// background, tags (added and removed in place), tasks with "Add task"; on the edit page, Export to vCard, Merge and
// Delete. Merge opens its dialog (components/contacts/merge-dialog.tsrx).
import { detached, refresh } from '../../lib/refresh.ts';
import { navigate } from '@markless/router';
import { AddTask } from '../add-task.tsrx';
import { DownloadIcon } from '../icons/download.tsrx';
import { EyeIcon } from '../icons/eye.tsrx';
import { PencilIcon } from '../icons/pencil.tsrx';
import { PlusIcon } from '../icons/plus.tsrx';
import { TrashIcon } from '../icons/trash.tsrx';
import { ContactBackgroundInfo, ContactPersonalInfo, ContactTags } from './contact-details.tsrx';
import { MergeButton } from './merge-dialog.tsrx';
import { SelectField } from '../select-field.tsrx';
import { TasksByDueDate } from '../tasks-by-due-date.tsrx';
import type { contactPage } from '../../lib/contact-show.ts';
import { update } from '../../lib/data.ts';
import { deleted } from '../../lib/deleted.ts';
import { SEP } from '../../lib/notes-ui.ts';
import { button } from '../../lib/ui.ts';
import { setSelect } from '../../lib/forms.ts';
import { downloadVCard } from '../../lib/vcard.ts';
import { listAddress } from '../../lib/list-memory.ts';

const NONE = { value: '', label: 'None' };
const DELETE = 'h-6 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40';

export function ContactAside({ link, view, meId }: { link: string; view: Awaited<ReturnType<typeof contactPage>>; meId: number }) @{
	const setStatus = (event: Event) => {
		const value = String((event as CustomEvent<string>).detail ?? '');
		detached(async () => {
			try {
				await update('contacts', view.contact.id, { status: value || null });
			} catch (error) {
				// Not saved: the field shows what is.
				setSelect('aside-status', view.statusValue);
				throw error;
			}
			await refresh();
		});
	};
	const deleteContact = () => {
		deleted('contacts', [view.contact.id], { list: '/contacts' });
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
						<SelectField id="aside-status" name="aside_status" text="" required={false} options={[NONE, ...view.noteStatuses]} initial={view.statusValue} swatch={true} bare={true} plain={true} />
					</div>
				</div>
			</div>
			<div class="mb-6 text-sm">
				<h3 class="font-medium pb-1">Personal info</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
				<div class="pt-2 flex flex-col gap-1">
					<ContactPersonalInfo view={view} />
				</div>
			</div>
			<div class="mb-6 text-sm">
				<h3 class="font-medium pb-1">Background info</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
				<div class="pt-2 flex flex-col gap-1">
					<ContactBackgroundInfo view={view} />
				</div>
			</div>
			<div class="mb-6 text-sm">
				<h3 class="font-medium pb-1">Tags</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={SEP}></div>
				<div class="pt-2 flex flex-col gap-1">
					<ContactTags view={view} />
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
	</span>
}

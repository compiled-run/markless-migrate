// acrm/contacts/ContactMergeButton.tsx, ContactMergeDialog: the merge dialog's content (mounted by MergeButton while
// open, components/contacts/merge-dialog.tsrx): the current
// contact (deleted), the target picked from the contacts (the first with the same first and last name suggested),
// what will move, and "Merge Contacts", which calls the merge function and opens the kept contact.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { TriangleAlertIcon, ArrowDownIcon, ChevronsUpDownIcon, CircleXIcon, MergeIcon, XIcon, SearchIcon } from '../icons.tsrx';
import { focusSoon } from '../../lib/popups.ts';
import { placePopup } from '../../lib/behaviors.ts';
import { drawChosen, drawMergeOptions, drawMergeSummary, type ContactChoice } from '../../lib/contacts-input-render.ts';
import { getList, getManyReference, mergeContacts, type Row } from '../../lib/data.ts';
import { contactPosition } from '../../lib/deals.ts';
import { suggestTarget } from '../../lib/merge.ts';
import { notify } from '../../lib/notify.ts';
import { button, command, dialog, formLabel } from '../../lib/ui.ts';

const ALERT = 'group/alert relative grid w-full gap-0.5 rounded-lg border px-2.5 py-2 text-left text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*=size-])]:size-4 bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current';
const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';
const choice = (c: Row): ContactChoice => ({
	id: c.id,
	name: `${c.first_name ?? ''} ${c.last_name ?? ''}`,
	first: String(c.first_name ?? '').charAt(0).toUpperCase(),
	last: String(c.last_name ?? '').charAt(0).toUpperCase(),
	avatar: (c.avatar?.src as string | undefined) ?? null,
	position: contactPosition(c),
});
const plural = (n: number, one: string, many: string, rest: string) => `${n} ${n === 1 ? one : many} ${rest}`;

export interface MergeLoser {
	readonly id: number;
	readonly firstName: string;
	readonly lastName: string;
	readonly emails: number;
	readonly phones: number;
	readonly option: ContactChoice;
}

export function MergeDialogBody({ loser }: { loser: MergeLoser }) @{
	// What will be merged is hidden until a contact is chosen, not in an `@if`: this dialog is drawn in the browser, and an
	// `@if` in it around an `attach` made from state fails at run time with `Unknown async symbol` (LOG M29).
	let winner = state<ContactChoice | null>(null);
	let picker = state<{ open: boolean; options: ContactChoice[]; query: string }>({ open: false, options: [], query: '' });
	let summary = state<string[]>([]);
	let merging = state(false);
	const close = () => document.querySelector('[data-merge-dialog]')?.dispatchEvent(new CustomEvent('mergeclose'));
	const choose = async (c: ContactChoice) => {
		winner = c;
		picker = { ...picker, open: false };
		const [tasks, notes, deals] = await Promise.all([
			getManyReference('tasks', 'contact_id', loser.id, { pagination: { page: 1, perPage: 1 } }),
			getManyReference('contact_notes', 'contact_id', loser.id, { pagination: { page: 1, perPage: 1 } }),
			getList('deals', { filter: { 'contact_ids@cs': `{${loser.id}}` }, pagination: { page: 1, perPage: 1 } }),
		]);
		summary = [
			...(notes.total ? [plural(notes.total, 'note', 'notes', 'will be reassigned')] : []),
			...(tasks.total ? [plural(tasks.total, 'task', 'tasks', 'will be reassigned')] : []),
			...(deals.total ? [plural(deals.total, 'deal', 'deals', 'will be updated')] : []),
			...(loser.emails ? [plural(loser.emails, 'email address', 'email addresses', 'will be added')] : []),
			...(loser.phones ? [plural(loser.phones, 'phone number', 'phone numbers', 'will be added')] : []),
		];
	};
	const search = async (q: string) => {
		picker = { ...picker, open: true, query: q };
		const found = await getList('contacts', { filter: { 'id@neq': loser.id, ...(q ? { q } : {}) }, pagination: { page: 1, perPage: 25 } });
		if (q !== picker.query) return;
		picker = { open: true, options: found.data.map(choice), query: q };
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		const c = picker.options.find((o) => String(o.id) === item?.dataset.id);
		if (c) void choose(c);
	};
	const merge = async () => {
		if (!winner) {
			notify('resources.contacts.merge.select_target', { type: 'warning' });
			return;
		}
		merging = true;
		try {
			await mergeContacts(loser.id, winner.id);
			notify('resources.contacts.merge.success', { type: 'success' });
			const target = winner.id;
			close();
			await navigate(`/contacts/${target}/show`);
		} catch {
			merging = false;
			notify('resources.contacts.merge.error', { type: 'error' });
		}
	};

	<div data-base-ui-portal="" data-slot="dialog-portal" data-loser-id={String(loser.id)} data-first-name={loser.firstName} data-last-name={loser.lastName} attach={suggestTarget} onSuggest={(event: Event) => void choose((event as CustomEvent<ContactChoice>).detail)}>
		<div role="presentation" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content('md:min-w-lg max-w-2xl')} aria-labelledby="merge-title" aria-describedby="merge-description" style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			<div data-slot="dialog-header" class={dialog.header}>
				<h2 id="merge-title" data-slot="dialog-title" class={dialog.title}>Merge Contact</h2>
				<p id="merge-description" data-slot="dialog-description" class={dialog.description}>Merge this contact with another one.</p>
			</div>
			<div class="space-y-4">
				<div class="p-4 bg-primary/5 rounded-lg border border-primary/20">
					<p class="font-medium text-sm">Current Contact (will be deleted)</p>
					<div class="font-medium text-sm mt-4" attach={drawChosen(loser.option, 0)}></div>
					<div class="flex justify-center my-4">
						<ArrowDownIcon cls="h-5 w-5 text-muted-foreground" />
					</div>
					<p class="font-medium text-sm mb-2">Target Contact (will be kept)</p>
					<form onSubmit={(event: SubmitEvent) => event.preventDefault()}>
						<div data-slot="form-item" class="grid gap-2" role="group">
							<label data-slot="form-label" class={formLabel()} data-error="false" for="merge-target" id="merge-target-label"></label>
							<div class="relative">
								<button type="button" tabindex="0" data-slot="form-control" role="combobox" aria-expanded={picker.open ? 'true' : 'false'} aria-labelledby="merge-target-label" id="merge-target" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
									if (picker.open) picker = { ...picker, open: false };
									else {
										void search('');
										placePopup('merge-target', 'merge-target-pos', 'bottom', 'start');
										focusSoon('#merge-target-search');
									}
								}}>
									<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left" attach={drawChosen(winner, 0)}></div>
									<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
								</button>
							</div>
							@if (picker.open) {
								<div data-base-ui-portal="">
									<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (picker = { ...picker, open: false })}></div>
									<div role="presentation" class="isolate z-50 outline-none" id="merge-target-pos">
										<div role="dialog" data-open="" data-side="bottom" data-slot="popover-content" class="z-50 flex w-(--anchor-width) origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-0 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (picker = { ...picker, open: false })}>
											<div data-slot="command" class={command.root}>
												<label cmdk-label="" for="merge-target-search" id="merge-target-search-label" style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
												<div data-slot="command-input-wrapper" class="p-1 pb-0">
													<div data-slot="input-group" role="group" class={command.field}>
														<input id="merge-target-search" data-slot="command-input" autocomplete="off" class={command.input} cmdk-input="" aria-labelledby="merge-target-search-label" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search..." value={picker.query} onInput={(event: InputEvent) => void search((event.target as HTMLInputElement).value)} />
														<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
															<SearchIcon cls="size-4 shrink-0 opacity-50" />
														</div>
													</div>
												</div>
												<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} attach={drawMergeOptions(picker, 0)} onClick={pick}></div>
											</div>
										</div>
									</div>
								</div>
							}
						</div>
					</form>
				</div>
				<div hidden={!winner} class="space-y-2">
					<p class="font-medium text-sm">What will be merged:</p>
					<ul class="text-sm text-muted-foreground space-y-1 ml-4" attach={drawMergeSummary(summary, 0)}></ul>
				</div>
				@if (winner) {
					<div data-slot="alert" role="alert" data-variant="destructive" class={ALERT}>
						<TriangleAlertIcon cls="h-4 w-4" />
						<div data-slot="alert-title" class="font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground">Warning: Destructive Operation</div>
						<div data-slot="alert-description" class="text-sm text-balance text-muted-foreground md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4">All data will be transferred to the second contact. This action cannot be undone.</div>
					</div>
				}
			</div>
			<div data-slot="dialog-footer" class={dialog.footer}>
				<button type="button" tabindex="0" data-slot="button" class={button('ghost')} disabled={merging} onClick={close}>
					<CircleXIcon />
					Cancel
				</button>
				<button type="button" tabindex="0" data-slot="button" class={button('default')} disabled={!winner || merging} onClick={merge}>
					<MergeIcon />
					{merging ? 'Merging...' : 'Merge Contacts'}
				</button>
			</div>
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
	</div>
}


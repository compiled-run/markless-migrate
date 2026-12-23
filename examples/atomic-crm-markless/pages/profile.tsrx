// /profile: acrm/settings/ProfilePage.tsx: the signed-in user's card (avatar, names, email, secondary emails, language)
// with "Change password" (the reset email) and Edit, which turns the fields into inputs with Cancel and Save; then the
// inbound email and MCP cards. Inbound email, MCP and translations are out of scope (LOG Scope): those cards show what
// the original shows with its local settings, and the language selector lists the original's languages.
import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ClearRows } from '../components/clear-rows.tsrx';
import { ImageEditor } from '../components/image-editor.tsrx';
import { CirclePlusIcon } from '../components/icons/circle-plus.tsrx';
import { CircleXIcon } from '../components/icons/circle-x.tsrx';
import { CopyIcon } from '../components/icons/copy.tsrx';
import { PencilIcon } from '../components/icons/pencil.tsrx';
import { SaveIcon } from '../components/icons/save.tsrx';
import { Layout } from '../components/layout.tsrx';
import { SelectField } from '../components/select-field.tsrx';
import { getOne, identity, salesUpdate, updatePassword } from '../lib/data.ts';
import { roleOf, saveMyPicture } from '../lib/my-picture.ts';
import { field } from '../lib/forms.ts';
import { markEmails, notifySalesError } from '../lib/my-profile.ts';
import { notify, notifyInvalid } from '../lib/notify.ts';
import { detached, refresh } from '../lib/refresh.ts';
import { emptyRows, removeRow, showRows } from '../lib/rows.ts';
import { passFocus } from '../lib/focus.ts';
import { button, card, cardContent, formLabel, input } from '../lib/ui.ts';
import { copyText } from '../lib/tooltips.ts';

const INBOUND_EMAIL = '2aff30e603e54dc3eb556bd9e03ee099@inbound.postmarkapp.com';
const MCP_URL = 'http://127.0.0.1:54321/functions/v1/mcp';
const LANGUAGES = [
	{ value: 'en', label: 'English' },
	{ value: 'fr', label: 'Français' },
];
const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ i, name: `secondary_emails.${i}` }));
const ARRAY_LABEL = 'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-muted-foreground text-sm';
const COPY = 'normal-case justify-between w-full';

function emailAt(sale: { secondary_emails?: string[] }, i: number): string {
	return (sale?.secondary_emails ?? [])[i] ?? '';
}

export default function Profile({ url }: PageProps) @{
	const page = computed(async () => {
		const me = (await identity())!;
		const sale = await getOne('sales', me.id);
		const emails = ((sale.secondary_emails ?? []) as string[]).filter(Boolean);
		return { me, sale, secondary: emails.length ? emails.join(', ') : 'None', count: emails.length };
	});
	let editing = state(false);
	/** Save waits for a change (react-hook-form's isDirty). */
	let dirty = state(false);
	let rows = state(0);
	const edit = () => {
		rows = page.count;
		editing = !editing;
		dirty = false;
		// One button in the original, which keeps the focus; two here, so that all of the form changes in one step.
		passFocus('profile-edit');
	};
	const save = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		if (!markEmails(form)) return void notifyInvalid();
		const secondary = SLOTS.slice(0, rows).map((s) => field(form, s.name).trim()).filter(Boolean);
		detached(async () => {
			try {
				await salesUpdate(page.me.id, { ...roleOf(page.sale), first_name: field(form, 'first_name'), last_name: field(form, 'last_name'), email: field(form, 'email'), secondary_emails: secondary });
				editing = false;
				notify('crm.profile.updated');
				await refresh();
			} catch (error) {
				notifySalesError(error);
			}
		});
	};
	const changePassword = async () => {
		try {
			await updatePassword();
			notify('crm.profile.password_reset_sent');
		} catch (error) {
			notify(String(error), { type: 'error' });
		}
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="max-w-lg mx-auto mt-8">
				<form onSubmit={save} onInput={(event: InputEvent) => {
					dirty = true;
					markEmails((event.target as HTMLInputElement).form!, true);
				}} onPicturechange={(event: Event) => saveMyPicture(event)}>
					<div class="space-y-4">
						<div data-slot="card" data-size="default" class={card()}>
							<div data-slot="card-content" class={cardContent()}>
								<div class="mb-4 flex flex-row justify-between">
									<h2 class="text-xl font-semibold text-muted-foreground">Profile</h2>
								</div>
								<div class="space-y-4 mb-4">
									<div class="contents">
										<ImageEditor id="profile-avatar" cls="mb-4" name="avatar" src={page.me.avatar?.src ?? ''} round={true} first="" second="" size="width: 50px; height: 50px;" link="right" linkCls="text-xs underline hover:no-underline text-center" background="" />
									</div>
									@if (editing) {
										<>
											<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
											<div data-slot="form-item" class="grid gap-2" role="group">
												<label data-slot="form-label" class={formLabel()} data-error="false" for="profile-first_name"><span>First name</span></label>
												<input id="profile-first_name" data-slot="form-control" aria-invalid="false" class={input()} name="first_name" value={page.sale.first_name ?? ''} />
											</div>
											<div data-slot="form-item" class="grid gap-2" role="group">
												<label data-slot="form-label" class={formLabel()} data-error="false" for="profile-last_name"><span>Last name</span></label>
												<input id="profile-last_name" data-slot="form-control" aria-invalid="false" class={input()} name="last_name" value={page.sale.last_name ?? ''} />
											</div>
											</div>
											<div data-slot="form-item" class="grid gap-2" role="group">
												<label data-slot="form-label" class={formLabel()} data-error="false" for="profile-email"><span>Email</span></label>
												<input id="profile-email" data-slot="form-control" aria-invalid="false" class={input()} name="email" value={page.sale.email ?? ''} />
											</div>
											<div data-slot="form-item" id="profile-emails" class="ra-input ra-input-secondary_emails w-full flex flex-col gap-2" role="group" aria-labelledby="profile-emails-label" onRowsclear={() => {
												emptyRows(document.querySelector('#profile-emails ul'));
												rows = 0;
												dirty = true;
											}}>
												<label data-slot="label" id="profile-emails-label" class={ARRAY_LABEL}><span>Secondary emails</span></label>
												<div class="w-full">
													<ul class="p-0 m-0 flex flex-col gap-2" attach={showRows(rows, false)}>
														@for (const slot of SLOTS; key slot.i) {
															<li class="flex flex-row items-start justify-between gap-2" hidden={slot.i >= page.count}>
																<div class="flex flex-1 gap-2 flex-col">
																	<div data-slot="form-item" class="grid gap-2" role="group">
																		<input data-slot="form-control" placeholder="Email" aria-invalid="false" class={input()} name={slot.name} value={emailAt(page.sale, slot.i)} />
																		<p class="text-sm text-destructive" hidden={true}>Must be a valid email</p>
																	</div>
																</div>
																<div class="simple-form-iterator-item-actions flex flex-row h-9 items-center gap-1">
																	<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Remove" data-tip-plain="" class={button('ghost', 'icon', 'button-remove')} onClick={(event: MouseEvent) => {
																		rows = removeRow(event);
																		dirty = true;
																	}}>
																		<CircleXIcon cls="h-5 w-5 text-red-500" />
																	</button>
																</div>
															</li>
														}
													</ul>
													<div class="flex flex-row items-center gap-2">
														<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Add" data-tip-plain="" class={button('ghost', 'icon', 'button-add button-add-secondary_emails')} onClick={() => {
															rows = Math.min(SLOTS.length, rows + 1);
															dirty = true;
														}}>
															<CirclePlusIcon cls="h-5 w-5" />
														</button>
														<div hidden={!rows}><ClearRows list="profile-emails" /></div>
													</div>
												</div>
											</div>
										</>
									} @else {
										<>
											<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
											<div>
												<div class="flex flex-col">
													<div class="text-xs text-muted-foreground"><span>First name</span></div>
													<span class="flex-1">{page.sale.first_name}</span>
												</div>
											</div>
											<div>
												<div class="flex flex-col">
													<div class="text-xs text-muted-foreground"><span>Last name</span></div>
													<span class="flex-1">{page.sale.last_name}</span>
												</div>
											</div>
											</div>
											<div>
												<div class="flex flex-col">
													<div class="text-xs text-muted-foreground"><span>Email</span></div>
													<span class="flex-1">{page.sale.email}</span>
												</div>
											</div>
											<div class="flex flex-col">
													<div class="text-xs text-muted-foreground"><span>Secondary emails</span></div>
													<span class="flex-1">{page.secondary}</span>
												</div>
										</>
									}
									<div class="space-y-2">
										<p class="text-xs text-muted-foreground">Language</p>
										<SelectField id="profile-language" name="language" text="" required={false} options={LANGUAGES} initial="en" cls="w-full" bare={true} plain={true} trigger="w-full mb-2" />
									</div>
								</div>
								<div class="flex flex-row justify-end gap-2">
									@if (editing) {
										<>
											<button type="button" tabindex="0" data-slot="button" id="profile-edit" class={button('ghost', 'default', 'flex items-center')} onClick={edit}>
												<CircleXIcon />
												Cancel
											</button>
											<button type="submit" tabindex="0" data-slot="button" class={button('outline')} disabled={!dirty}>
												<SaveIcon />
												Save
											</button>
										</>
									} @else {
										<>
											<button type="button" tabindex="0" data-slot="button" class={button('outline')} onClick={changePassword}>Change password</button>
											<button type="button" tabindex="0" data-slot="button" id="profile-edit" class={button('outline', 'default', 'flex items-center')} onClick={edit}>
												<PencilIcon />
												Edit
											</button>
										</>
									}
								</div>
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()}>
							<div data-slot="card-content" class={cardContent()}>
								<div class="space-y-4 justify-between">
									<h2 class="text-xl font-semibold text-muted-foreground">Inbound email</h2>
									<p class="text-sm text-muted-foreground">You can start sending emails to your server's inbound email address, e.g. by adding it to the Cc: field. Atomic CRM will process the emails and add notes to the corresponding contacts.</p>
									<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Copy" class={button('ghost', 'default', COPY)} onClick={(event: MouseEvent) => copyText(event, INBOUND_EMAIL)}>
										<span class="overflow-hidden text-ellipsis">{INBOUND_EMAIL}</span>
										<CopyIcon cls="h-4 w-4 ml-2" /><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check h-4 w-4 ml-2" aria-hidden="true" hidden={true}><path d="M20 6 9 17l-5-5" /></svg>
									</button>
								</div>
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()}>
							<div data-slot="card-content" class={cardContent()}>
								<div class="space-y-4 justify-between">
									<h2 class="text-xl font-semibold text-muted-foreground">MCP Server</h2>
									<p class="text-sm text-muted-foreground">Use this URL to connect your AI assistant to your CRM data via the Model Context Protocol (MCP).</p>
									<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Copy" class={button('ghost', 'default', COPY)} onClick={(event: MouseEvent) => copyText(event, MCP_URL)}>
										<span class="overflow-hidden text-ellipsis">{MCP_URL}</span>
										<CopyIcon cls="h-4 w-4 ml-2" /><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check h-4 w-4 ml-2" aria-hidden="true" hidden={true}><path d="M20 6 9 17l-5-5" /></svg>
									</button>
								</div>
							</div>
						</div>
					</div>
				</form>
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

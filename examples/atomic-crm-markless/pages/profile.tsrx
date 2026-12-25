// /profile: acrm/settings/ProfilePage.tsx: the signed-in user's card (avatar, names, email, secondary emails)
// with "Change password" (the reset email) and Edit, which turns the fields into inputs with Cancel and Save; then the
// inbound email and MCP cards. Inbound email and MCP are out of scope (LOG Scope): those cards show what the original shows with
// its local settings. So are translations: there is no choice of language, as in the original where it has one only.
import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { CopyButton } from '../components/copy-button.tsrx';
import { ImageEditor } from '../components/image-editor.tsrx';
import { CircleXIcon } from '../components/icons/circle-x.tsrx';
import { PencilIcon } from '../components/icons/pencil.tsrx';
import { SaveIcon } from '../components/icons/save.tsrx';
import { Layout } from '../components/layout.tsrx';
import { TextList } from '../components/text-list.tsrx';
import { salesUpdate, updatePassword } from '../lib/data.ts';
import { roleOf, saveMyPicture } from '../lib/my-picture.ts';
import { field, rowsOf } from '../lib/forms.ts';
import { markEmails, notifySalesError } from '../lib/my-profile.ts';
import { notify, notifyInvalid } from '../lib/notify.ts';
import { button, card, cardContent, formLabel, input } from '../lib/ui.ts';
import { profile } from '../server/pages.ts';

const INBOUND_EMAIL = '2aff30e603e54dc3eb556bd9e03ee099@inbound.postmarkapp.com';
const MCP_URL = 'http://127.0.0.1:54321/functions/v1/mcp';

export default function Profile({ url }: PageProps) @{
	const page = computed(async () => profile());
	let editing = state(false);
	/** Save waits for something that differs from what is stored (react-hook-form's isDirty): not after a change taken back. */
	let dirty = state(false);
	const edit = () => {
		editing = !editing;
		dirty = false;
	};
	const differs = (form: HTMLFormElement, emails: string[]) =>
		['first_name', 'last_name', 'email'].some((name) => field(form, name) !== (page.sale[name] ?? '')) || emails.join('\n') !== page.emails.join('\n') || emails.length !== page.emails.length;
	const listEdited = (emails: string[]) => (dirty = differs(document.getElementById('profile-emails')!.closest('form')!, emails));
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		if (!markEmails(form)) return void notifyInvalid();
		const secondary = rowsOf(form, 'secondary_emails').map((row) => row.text!.trim()).filter(Boolean);
		try {
			await salesUpdate(page.me.id, { ...roleOf(page.sale), first_name: field(form, 'first_name'), last_name: field(form, 'last_name'), email: field(form, 'email'), secondary_emails: secondary });
			editing = false;
			notify('crm.profile.updated');
		} catch (error) {
			notifySalesError(error);
		}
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
					const { form } = event.target as HTMLInputElement;
					dirty = differs(form!, rowsOf(form!, 'secondary_emails').map((row) => row.text!));
					markEmails(form!, true);
				}} onPicturechange={(event: Event) => saveMyPicture(event, page.sale)}>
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
											<TextList id="profile-emails" name="secondary_emails" label="Secondary emails" placeholder="Email" items={page.emails} wrong="Must be a valid email" edited={listEdited} />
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
								</div>
								<div class="flex flex-row justify-end gap-2">
									@if (!editing) {
										<button type="button" tabindex="0" data-slot="button" class={button('outline')} onClick={changePassword}>Change password</button>
									}
									<button type="button" tabindex="0" data-slot="button" class={button(editing ? 'ghost' : 'outline', 'default', 'flex items-center')} onClick={edit}>
										@if (editing) {
											<CircleXIcon />
										} @else {
											<PencilIcon />
										}
										{editing ? 'Cancel' : 'Edit'}
									</button>
									@if (editing) {
										<button type="submit" tabindex="0" data-slot="button" class={button('outline')} disabled={!dirty} data-disabled={!dirty ? '' : undefined}>
											<SaveIcon />
											Save
										</button>
									}
								</div>
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()}>
							<div data-slot="card-content" class={cardContent()}>
								<div class="space-y-4 justify-between">
									<h2 class="text-xl font-semibold text-muted-foreground">Inbound email</h2>
									<p class="text-sm text-muted-foreground">You can start sending emails to your server's inbound email address, e.g. by adding it to the Cc: field. Atomic CRM will process the emails and add notes to the corresponding contacts.</p>
									<CopyButton text={INBOUND_EMAIL} />
								</div>
							</div>
						</div>
						<div data-slot="card" data-size="default" class={card()}>
							<div data-slot="card-content" class={cardContent()}>
								<div class="space-y-4 justify-between">
									<h2 class="text-xl font-semibold text-muted-foreground">MCP Server</h2>
									<p class="text-sm text-muted-foreground">Use this URL to connect your AI assistant to your CRM data via the Model Context Protocol (MCP).</p>
									<CopyButton text={MCP_URL} />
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

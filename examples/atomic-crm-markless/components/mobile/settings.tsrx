// /settings on mobile: acrm/settings/SettingsPageMobile.tsx: "Settings"; Profile (avatar, names, email, "Add an email"),
// Preferences (language, theme), inbound email and MCP (out of scope, shown as the original shows them, see
// pages/profile.tsrx), About (Changelog), then Change password and Logout.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { ImageEditor } from '../image-editor.tsrx';
import { ChevronRightIcon } from '../icons/chevron-right.tsrx';
import { CopyIcon } from '../icons/copy.tsrx';
import { KeyRoundIcon } from '../icons/key-round.tsrx';
import { LogOutIcon } from '../icons/log-out.tsrx';
import { MoonIcon } from '../icons/moon.tsrx';
import { SmartphoneIcon } from '../icons/smartphone.tsrx';
import { SunIcon } from '../icons/sun.tsrx';
import { SelectField } from '../select-field.tsrx';
import { EditRow } from './edit-row.tsrx';
import { MobileHeader } from './header.tsrx';
import { logout, updatePassword } from '../../lib/data.ts';
import { saveMyPicture } from '../../lib/my-picture.ts';
import { saveMyField } from '../../lib/my-profile.ts';
import { notify } from '../../lib/notify.ts';
import { setTheme, storedTheme } from '../../lib/theme.ts';
import { button } from '../../lib/ui.ts';
import { copyText } from '../../lib/tooltips.ts';

const GROUP_LABEL = 'text-xs font-medium text-muted-foreground uppercase tracking-wide px-1 mb-1.5';
const GROUP = 'group/item-group flex w-full flex-col gap-4 has-data-[size=sm]:gap-2.5 has-data-[size=xs]:gap-2 gap-0! rounded-lg border overflow-hidden *:data-[slot=item-separator]:my-0';
const ITEM = 'group/item flex w-full flex-wrap items-center rounded-md border text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-muted border-transparent gap-2.5 px-3 py-2.5';
const ITEM_STACKED = 'group/item flex w-full flex-wrap rounded-md border text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-muted border-transparent px-3 py-2.5 flex-col items-stretch gap-2';
const ITEM_COPY = 'group/item flex w-full items-center rounded-md border text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-muted border-transparent gap-2.5 px-3 py-2.5 cursor-pointer flex-nowrap';
const CONTENT = 'flex flex-1 flex-col gap-1 group-data-[size=xs]/item:gap-0 [&+[data-slot=item-content]]:flex-none';
const TITLE = 'line-clamp-1 flex w-fit items-center gap-2 text-sm leading-snug underline-offset-4 font-normal text-muted-foreground';
const PLAIN_TITLE = 'line-clamp-1 flex w-fit items-center gap-2 text-sm leading-snug underline-offset-4 font-normal';
const COPY_TITLE = 'line-clamp-1 flex w-fit items-center gap-2 text-sm leading-snug underline-offset-4 font-normal truncate';
const SEP = 'shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch my-2';
const TOGGLE_GROUP = 'group/toggle-group flex flex-row items-center gap-[--spacing(var(--gap))] rounded-md data-[spacing=0]:data-[variant=outline]:shadow-xs data-vertical:flex-col data-vertical:items-stretch w-full';
const TOGGLE = "group-data-[spacing=0]/toggle-group:rounded-none group-data-[spacing=0]/toggle-group:px-2 group-data-[spacing=0]/toggle-group:shadow-none focus:z-10 focus-visible:z-10 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-end]:pr-1.5 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-start]:pl-1.5 group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-md group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-md group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-md group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-md data-[state=on]:bg-muted group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:border-l-0 group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:border-t-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-l group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-t group/toggle inline-flex items-center justify-center rounded-md text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:bg-muted dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 border border-input bg-transparent shadow-xs hover:bg-muted h-10 min-w-10 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 flex-1 gap-2";
const INBOUND_EMAIL = '2aff30e603e54dc3eb556bd9e03ee099@inbound.postmarkapp.com';
const MCP_URL = 'http://127.0.0.1:54321/functions/v1/mcp';
const LANGUAGES = [
	{ value: 'en', label: 'English' },
	{ value: 'fr', label: 'Français' },
];

export function MobileSettings({ avatar, firstName, lastName, email, secondary, add }: { avatar: string | null; firstName: string; lastName: string; email: string; secondary: { name: string; label: string; value: string }[]; add: string }) @{
	let theme = state(storedTheme());
	const choose = (value: 'light' | 'dark' | 'system') => {
		theme = value;
		setTheme(value);
	};
	const changePassword = async () => {
		try {
			await updatePassword();
			notify('crm.profile.password_reset_sent');
		} catch (error) {
			notify(String(error), { type: 'error' });
		}
	};
	const signOut = async () => {
		await logout();
		await navigate('/login');
	};

	<span style="display: contents;">
		<MobileHeader>
			<h1 class="text-xl font-semibold">Settings</h1>
		</MobileHeader>
		<main class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
			<div class="flex flex-col min-h-[calc(100dvh-4.5rem-6rem)]">
				<div class="space-y-6">
					<div>
						<p class={GROUP_LABEL}>Profile</p>
						<div role="list" data-slot="item-group" class={GROUP} onRowsave={(event: Event) => saveMyField(event)}>
							<form onPicturechange={(event: Event) => saveMyPicture(event)} onSubmit={(event: SubmitEvent) => event.preventDefault()}>
								<div data-slot="item" data-variant="default" data-size="sm" class={ITEM}>
									<div data-slot="item-content" class={CONTENT}>
										<ImageEditor id="settings-avatar" name="avatar" src={avatar ?? ''} round={true} first="" second="" size="width: 50px; height: 50px;" link="right" linkCls="text-xs underline hover:no-underline text-center" background="" />
									</div>
								</div>
							</form>
							<div data-orientation="horizontal" role="none" data-slot="item-separator" class={SEP}></div>
							<EditRow name="first_name" label="First name" value={firstName} type="text" />
							<div data-orientation="horizontal" role="none" data-slot="item-separator" class={SEP}></div>
							<EditRow name="last_name" label="Last name" value={lastName} type="text" />
							<div data-orientation="horizontal" role="none" data-slot="item-separator" class={SEP}></div>
							<EditRow name="email" label="Email" value={email} type="email" />
							<div data-orientation="horizontal" role="none" data-slot="item-separator" class={SEP}></div>
							<div class="contents">
								@for (const row of secondary; key row.name) {
									<div class="contents">
										<EditRow name={row.name} label={row.label} value={row.value} type="email" />
										<div data-orientation="horizontal" role="none" data-slot="item-separator" class={SEP}></div>
									</div>
								}
							</div>
							<EditRow name={add} label="Add an email" value="" type="email" />
						</div>
						<p class="text-xs text-muted-foreground px-1 mt-1.5">Other addresses you send emails from. Leave one empty to remove it.</p>
					</div>
					<div>
						<p class={GROUP_LABEL}>Preferences</p>
						<div role="list" data-slot="item-group" class={GROUP}>
							<div data-slot="item" data-variant="default" data-size="sm" class={ITEM}>
								<div data-slot="item-content" class={CONTENT}><div data-slot="item-title" class={TITLE}>Language</div></div>
								<div data-slot="item-actions" class="flex items-center gap-2">
									<SelectField id="mobile-language" name="language" text="" required={false} options={LANGUAGES} initial="en" cls="w-auto" bare={true} size="sm" trigger="w-auto !h-auto py-0 pr-0 border-none shadow-none text-base" />
								</div>
							</div>
							<div data-orientation="horizontal" role="none" data-slot="item-separator" class={SEP}></div>
							<div data-slot="item" data-variant="default" data-size="sm" class={ITEM_STACKED}>
								<div data-slot="item-title" class={TITLE}>Theme</div>
								<div data-orientation="horizontal" role="group" data-slot="toggle-group" data-variant="outline" data-size="lg" data-spacing="0" class={TOGGLE_GROUP}>
									<button type="button" aria-pressed={theme === 'system' ? 'true' : 'false'} data-pressed={theme === 'system' ? '' : undefined} data-slot="toggle-group-item" data-variant="outline" data-size="lg" data-spacing="0" aria-label="System" class={TOGGLE} onClick={() => choose('system')}>
										<SmartphoneIcon cls="size-4" />
										System
									</button>
									<button type="button" aria-pressed={theme === 'light' ? 'true' : 'false'} data-pressed={theme === 'light' ? '' : undefined} data-slot="toggle-group-item" data-variant="outline" data-size="lg" data-spacing="0" aria-label="Light" class={TOGGLE} onClick={() => choose('light')}>
										<SunIcon cls="size-4" />
										Light
									</button>
									<button type="button" aria-pressed={theme === 'dark' ? 'true' : 'false'} data-pressed={theme === 'dark' ? '' : undefined} data-slot="toggle-group-item" data-variant="outline" data-size="lg" data-spacing="0" aria-label="Dark" class={TOGGLE} onClick={() => choose('dark')}>
										<MoonIcon cls="size-4" />
										Dark
									</button>
								</div>
							</div>
						</div>
					</div>
					<div>
						<p class={GROUP_LABEL}>Inbound email</p>
						<p class="text-sm text-muted-foreground mb-2 px-1">You can start sending emails to your server's inbound email address, e.g. by adding it to the Cc: field. Atomic CRM will process the emails and add notes to the corresponding contacts.</p>
						<div role="list" data-slot="item-group" class={GROUP}>
							<div data-slot="tooltip-trigger" data-tip="Copy" data-tip-stays="" data-variant="default" data-size="sm" class={ITEM_COPY} onClick={(event: MouseEvent) => copyText(event, INBOUND_EMAIL)}>
								<div data-slot="item-content" class={`${CONTENT} overflow-hidden`}><div data-slot="item-title" class={COPY_TITLE}>{INBOUND_EMAIL}</div></div>
								<div data-slot="item-actions" class="flex items-center gap-2 shrink-0"><CopyIcon cls="size-4 text-muted-foreground" /><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check size-4 text-muted-foreground" aria-hidden="true" hidden={true}><path d="M20 6 9 17l-5-5" /></svg></div>
							</div>
						</div>
					</div>
					<div>
						<p class={GROUP_LABEL}>MCP Server</p>
						<p class="text-sm text-muted-foreground mb-2 px-1">Use this URL to connect your AI assistant to your CRM data via the Model Context Protocol (MCP).</p>
						<div role="list" data-slot="item-group" class={GROUP}>
							<div data-slot="tooltip-trigger" data-tip="Copy" data-tip-stays="" data-variant="default" data-size="sm" class={ITEM_COPY} onClick={(event: MouseEvent) => copyText(event, MCP_URL)}>
								<div data-slot="item-content" class={`${CONTENT} overflow-hidden`}><div data-slot="item-title" class={COPY_TITLE}>{MCP_URL}</div></div>
								<div data-slot="item-actions" class="flex items-center gap-2 shrink-0"><CopyIcon cls="size-4 text-muted-foreground" /><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check size-4 text-muted-foreground" aria-hidden="true" hidden={true}><path d="M20 6 9 17l-5-5" /></svg></div>
							</div>
						</div>
					</div>
					<div>
						<p class={GROUP_LABEL}>About</p>
						<div role="list" data-slot="item-group" class={GROUP}>
							<a data-slot="item" data-variant="default" data-size="sm" class={`${ITEM} cursor-pointer`} href="/changelog">
								<div data-slot="item-content" class={CONTENT}><div data-slot="item-title" class={PLAIN_TITLE}>Changelog</div></div>
								<div data-slot="item-actions" class="flex items-center gap-2"><ChevronRightIcon cls="size-4 text-muted-foreground" /></div>
							</a>
						</div>
					</div>
				</div>
				<div class="mt-auto pt-6 space-y-3">
					<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'w-full h-12 text-base')} onClick={changePassword}>
						<KeyRoundIcon cls="size-5 mr-3" />
						Change password
					</button>
					<button type="button" tabindex="0" data-slot="button" class={button('destructive', 'default', 'w-full h-12 text-base')} onClick={signOut}>
						<LogOutIcon cls="size-5 mr-3" />
						Logout
					</button>
				</div>
			</div>
		</main>
	</span>
}

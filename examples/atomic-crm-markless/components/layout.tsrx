// acrm/layout/Layout.tsx and Header.tsx (desktop): the header with the logo, the four tabs, global search, the theme
// menu, refresh and the user menu, then the page in <main>, then the notifications.
import type { Children } from '@markless/core';
import { state } from '@markless/core';
import { loadingSign } from '../lib/loading.ts';
import { refresh } from '../lib/refresh.ts';
import { navigate } from '@markless/router';
import { Avatar } from './avatar.tsrx';
import { Brand } from './brand.tsrx';
import { GlobalSearch, SearchDialog } from './global-search.tsrx';
import { CheckIcon } from './icons/check.tsrx';
import { FileTextIcon } from './icons/file-text.tsrx';
import { ImportIcon } from './icons/import.tsrx';
import { LogOutIcon } from './icons/log-out.tsrx';
import { MoonIcon } from './icons/moon.tsrx';
import { RotateCwIcon } from './icons/rotate-cw.tsrx';
import { SettingsIcon } from './icons/settings.tsrx';
import { SunIcon } from './icons/sun.tsrx';
import { UserIcon } from './icons/user.tsrx';
import { UsersIcon } from './icons/users.tsrx';
import { Toaster } from './toaster.tsrx';
import { layoutRoot } from '../lib/layout-root.ts';
import { placePopup } from '../lib/behaviors.ts';
import { logout, type Identity } from '../lib/data.ts';
import { setTheme, storedTheme } from '../lib/theme.ts';
import { button, cn, menu } from '../lib/ui.ts';

const TAB_ACTIVE = 'px-6 py-3 text-sm font-medium transition-colors border-b-2 text-secondary-foreground border-secondary-foreground';
const TAB = 'px-6 py-3 text-sm font-medium transition-colors border-b-2 text-secondary-foreground/70 border-transparent hover:text-secondary-foreground/80';
const LINK_ITEM = `flex items-center gap-2 ${menu.item()}`;

function section(path: string): string | false {
	if (path === '/') return '/';
	for (const s of ['/contacts', '/companies', '/deals']) if (path === s || path.startsWith(`${s}/`)) return s;
	return false;
}

/** Beside a menu's trigger, what assistive technology follows to the menu, drawn elsewhere (Floating UI's portal does the same). */
const OWNS = 'clip-path: inset(50%); position: fixed; top: 0px; left: 0px;';

export function Layout({ path, me, children }: { path: string; me: Identity; children?: Children }) @{
	let themeOpen = state(false);
	let userOpen = state(false);
	let theme = state(storedTheme());
	const current = section(path);
	const choose = (value: 'light' | 'dark' | 'system') => {
		theme = value;
		setTheme(value);
		themeOpen = false;
	};
	const signOut = async () => {
		userOpen = false;
		await logout();
		await navigate('/login');
	};

	{/* Markless would announce "Updated" each time the page reads its data again (its refresh announcer); the original says nothing. Messages have their own live region. */}
	<div id="root" aria-live="off" attach={layoutRoot}>
		<nav class="grow">
			<header class="bg-secondary">
				<div class="px-4">
					<div class="flex justify-between items-center flex-1">
						<Brand variant="header" cls="flex items-center gap-2 text-secondary-foreground no-underline" />
						<div>
							<nav class="flex">
								<a class={current === '/' ? TAB_ACTIVE : TAB} href="/">Dashboard</a>
								<a class={current === '/contacts' ? TAB_ACTIVE : TAB} href="/contacts">Contacts</a>
								<a class={current === '/companies' ? TAB_ACTIVE : TAB} href="/companies">Companies</a>
								<a class={current === '/deals' ? TAB_ACTIVE : TAB} href="/deals">Deals</a>
							</nav>
						</div>
						<div class="flex items-center">
							<GlobalSearch />
							<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={themeOpen ? 'true' : 'false'} data-popup-open={themeOpen ? '' : undefined} id="base-ui-_r_8_" class={button('ghost', 'icon', 'hidden sm:inline-flex')} onClick={() => {
								themeOpen = !themeOpen;
								if (themeOpen) placePopup('base-ui-_r_8_', 'pos-theme', 'bottom', 'end');
							}}>
								<SunIcon cls="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
								<MoonIcon cls="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
								<span class="sr-only">Toggle theme</span>
							</button>
							<span aria-owns={themeOpen ? 'portal-theme' : undefined} style={OWNS}></span>
							<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'icon', 'hidden sm:inline-flex')} attach={loadingSign} onClick={() => void refresh()}>
								<RotateCwIcon />
							</button>
							<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={userOpen ? 'true' : 'false'} data-popup-open={userOpen ? '' : undefined} id="base-ui-_r_d_" class={button('ghost', 'default', 'relative h-8 w-8 ml-2 rounded-full')} onClick={() => {
								userOpen = !userOpen;
								if (userOpen) placePopup('base-ui-_r_d_', 'pos-user', 'bottom', 'end');
							}}>
								<Avatar user={true} src={me.avatar?.src} first={me.first_name?.charAt(0)} cls="h-8 w-8" />
							</button>
							<span aria-owns={userOpen ? 'portal-user' : undefined} style={OWNS}></span>
						</div>
					</div>
				</div>
			</header>
		</nav>
		<main class="max-w-screen-xl mx-auto p-4" id="main-content">{children}</main>
		<Toaster />
		<SearchDialog />
		@if (themeOpen) {
			<div id="portal-theme" data-base-ui-portal="" data-modal="false">
					<div role="presentation" data-base-ui-inert="" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (themeOpen = false)}></div>
					<div data-open="" data-side="bottom" data-align="end" role="presentation" class="isolate z-50 outline-none" id="pos-theme">
						<span data-type="inside" aria-hidden="true" tabindex="0" data-base-ui-focus-guard="" style="clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;"></span>
						<div data-side="bottom" data-align="end" data-open="" tabindex="-1" data-base-ui-focusable="" id="base-ui-_r_6_" role="menu" aria-labelledby="base-ui-_r_8_" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (themeOpen = false)}>
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => choose('light')}>
								Light
								<CheckIcon cls={theme === 'light' ? 'ml-auto' : 'ml-auto hidden'} />
							</div>
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => choose('dark')}>
								Dark
								<CheckIcon cls={theme === 'dark' ? 'ml-auto' : 'ml-auto hidden'} />
							</div>
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => choose('system')}>
								System
								<CheckIcon cls={theme === 'system' ? 'ml-auto' : 'ml-auto hidden'} />
							</div>
						</div>
						<span data-type="inside" aria-hidden="true" tabindex="0" data-base-ui-focus-guard="" style="clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;"></span>
					</div>
			</div>
		}
		@if (userOpen) {
			<div id="portal-user" data-base-ui-portal="">
					<div role="presentation" data-base-ui-inert="" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (userOpen = false)}></div>
					<div data-open="" data-side="bottom" data-align="end" role="presentation" class="isolate z-50 outline-none" id="pos-user">
						<span data-type="inside" aria-hidden="true" tabindex="0" data-base-ui-focus-guard="" style="clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;"></span>
						<div data-side="bottom" data-align="end" data-open="" tabindex="-1" data-base-ui-focusable="" id="base-ui-_r_b_" role="menu" aria-labelledby="base-ui-_r_d_" data-slot="dropdown-menu-content" class={menu.content('w-56')} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (userOpen = false)}>
							<div role="group" data-slot="dropdown-menu-group" aria-labelledby="user-menu-name">
								<div aria-hidden="true" id="user-menu-name" data-slot="dropdown-menu-label" class={cn(menu.label, 'font-normal')}>
									<div class="flex flex-col space-y-1">
										<p class="text-sm font-medium leading-none">{`${me.first_name} ${me.last_name}`}</p>
									</div>
								</div>
							</div>
							<div data-orientation="horizontal" role="separator" aria-orientation="horizontal" data-slot="dropdown-menu-separator" class={menu.separator}></div>
							<a class={LINK_ITEM} role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" href="/profile" onClick={() => (userOpen = false)}>
								<UserIcon />
								Profile
							</a>
							<a hidden={!me.administrator} class={LINK_ITEM} role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" href="/sales" onClick={() => (userOpen = false)}>
								<UsersIcon />
								Users
							</a>
							<a hidden={!me.administrator} class={LINK_ITEM} role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" href="/settings" onClick={() => (userOpen = false)}>
								<SettingsIcon />
								Settings
							</a>
							<a class={LINK_ITEM} role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" href="/changelog" onClick={() => (userOpen = false)}>
								<FileTextIcon />
								Changelog
							</a>
							<div data-orientation="horizontal" role="separator" aria-orientation="horizontal" data-slot="dropdown-menu-separator" class={menu.separator}></div>
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item('cursor-pointer')} onClick={signOut}>
								<LogOutIcon />
								Logout
							</div>
						</div>
						<span data-type="inside" aria-hidden="true" tabindex="0" data-base-ui-focus-guard="" style="clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;"></span>
					</div>
			</div>
		}
	</div>
}

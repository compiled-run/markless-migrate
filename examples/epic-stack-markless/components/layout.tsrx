import { element, state, type Children } from '@markless/core';
import sprite from '../assets/sprite.svg?url';
import { SearchBar } from './search-bar.tsrx';
import { ThemeSwitch } from './theme-switch.tsrx';
import { Toaster } from './toaster.tsrx';
import { imgSet, userImgSrc } from '../lib/img.ts';
import { blockPage, focusItem, menuKeys, placeMenu } from '../lib/menu.ts';
import { postInPlace } from '../lib/forms.ts';
import { watchNavigation } from '../lib/progress.ts';
import { buttonClass } from '../lib/ui.ts';
import type { RootData } from '../server/root.ts';

const itemClass =
	'focus:bg-accent focus:text-accent-foreground relative flex items-center rounded-sm px-2 py-1.5 text-sm outline-hidden transition-colors select-none data-disabled:pointer-events-none data-disabled:opacity-50';
const menuClass =
	'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 min-w-[8rem] overflow-hidden rounded-md border p-1 shadow-md';

function Logo() @{
	<a class="group grid leading-snug" href="/">
		<span class="font-light transition group-hover:-translate-x-1">epic</span>
		<span class="font-bold transition group-hover:translate-x-1">notes</span>
	</a>
}

/**
 * The original's root route (app/root.tsx `App`): the header with the search bar and the user menu (a Radix dropdown
 * menu there: app/components/user-dropdown.tsx), the page, the footer with the theme switch, the toaster and the
 * progress bar. Every page renders it around itself, so a navigation keeps its nodes and a save reloads the user it
 * shows. Markup that depends on the signed-in user is written out here, not in child components, so the page can
 * rebuild it when the user changes.
 */
export function Layout({ root, searchBar = true, children }: {
	readonly root: RootData;
	readonly searchBar?: boolean;
	readonly children?: Children;
}) @{
	// 'closed' while the exit animation runs, then 'gone'.
	let shown = state<'gone' | 'open' | 'closed'>('gone');
	const trigger = element<HTMLAnchorElement | undefined>();
	const menu = element<HTMLDivElement | undefined>();
	const avatar = imgSet(userImgSrc(root.user?.image?.objectKey), 256, 256);
	const displayName = root.user ? (root.user.name ?? root.user.username) : '';
	const username = root.user?.username ?? '';

	<>
		<div class="flex min-h-screen flex-col justify-between" attach={() => watchNavigation()}>
			<header class="container py-6">
				<nav class="flex flex-wrap items-center justify-between gap-4 sm:flex-nowrap md:gap-8">
					<Logo />
					<div class="ml-auto hidden max-w-sm flex-1 sm:block">
						@if (searchBar) {
							<SearchBar status="idle" id="header-search" />
						}
					</div>
					<div class="flex items-center gap-10">
						@if (root.user) {
							<a
								el={trigger}
								class={buttonClass('secondary', undefined, 'flex items-center gap-2')}
								aria-label="User menu"
								data-slot="dropdown-menu-trigger"
								type="button"
								id="user-menu-trigger"
								aria-haspopup="menu"
								aria-expanded={shown === 'open' ? 'true' : 'false'}
								aria-controls={shown === 'open' ? 'user-menu' : undefined}
								data-state={shown === 'open' ? 'open' : 'closed'}
								href={`/users/${username}`}
								onClick={(event) => event.preventDefault()}
								onPointerDown={(event) => {
									if (event.button !== 0 || event.ctrlKey) return;
									event.preventDefault();
									if (shown === 'open') {
										shown = 'closed';
										blockPage(false);
										return;
									}
									shown = 'open';
									blockPage(true);
									requestAnimationFrame(() => menu?.focus());
								}}
								onKeyDown={(event) => {
									if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
										event.preventDefault();
										shown = 'open';
										blockPage(true);
										requestAnimationFrame(() => focusItem(menu, 'first'));
									}
								}}
							>
								<picture>
									<source width="256" height="256" srcset={avatar.sources[0]!.srcset} sizes="256px" type="image/avif" />
									<source width="256" height="256" srcset={avatar.sources[1]!.srcset} sizes="256px" type="image/webp" />
									<img
										width="256"
										height="256"
										loading="lazy"
										decoding="async"
										fetchpriority="low"
										src={avatar.src}
										class="size-8 rounded-full object-cover"
										alt={displayName}
										aria-hidden="true"
										style="background-repeat:no-repeat"
									/>
								</picture>
								<span class="text-body-sm font-bold">{displayName}</span>
							</a>
						} @else {
							<a data-slot="button" class={buttonClass('default', 'lg')} href="/login">Log In</a>
						}
					</div>
					<div class="block w-full sm:hidden">
						@if (searchBar) {
							<SearchBar status="idle" id="header-search-narrow" />
						}
					</div>
				</nav>
			</header>
			<div class="flex flex-1 flex-col">{children}</div>
			<div class="container flex justify-between pb-5">
				<Logo />
				<ThemeSwitch userPreference={root.requestInfo.userPrefs.theme} path={root.requestInfo.path} />
			</div>
		</div>
		<Toaster toast={root.toast} />
		@if (shown !== 'gone' && root.user) {
			<div
				data-radix-popper-content-wrapper=""
				dir="ltr"
				style="position: fixed; left: 0px; top: 0px; min-width: max-content; z-index: 50;"
				attach={(wrapper) =>
					placeMenu(wrapper, trigger, () => {
						shown = 'closed';
						blockPage(false);
					})}
			>
				<div
					el={menu}
					data-side="bottom"
					data-align="end"
					role="menu"
					aria-orientation="vertical"
					data-state={shown === 'open' ? 'open' : 'closed'}
					data-radix-menu-content=""
					dir="ltr"
					id="user-menu"
					aria-labelledby="user-menu-trigger"
					data-slot="dropdown-menu-content"
					class={menuClass}
					tabindex="-1"
					data-orientation="vertical"
					style="outline: none; pointer-events: auto;"
					onAnimationEnd={(event) => {
						if (event.target !== event.currentTarget || shown !== 'closed') return;
						// The focus goes back to the button once the menu has left, unless it has moved on.
						if (menu?.contains(document.activeElement) || document.activeElement === document.body) trigger?.focus();
						shown = 'gone';
					}}
					onKeyDown={(event) => {
						if (event.key === 'Escape') {
							event.preventDefault();
							shown = 'closed';
							blockPage(false);
						} else if (event.key === 'Tab') {
							event.preventDefault();
						} else {
							menuKeys(menu, event);
						}
					}}
				>
					<a
						role="menuitem"
						data-slot="dropdown-menu-item"
						class={itemClass}
						tabindex="-1"
						data-orientation="vertical"
						data-radix-collection-item=""
						href={`/users/${username}`}
						onPointerMove={(event) => (event.target as HTMLElement).closest('a')?.focus()}
						onClick={() => {
							shown = 'closed';
							blockPage(false);
						}}
					>
						<span class="inline-flex items-center gap-1.5">
							<svg class="size-[1em] inline self-center text-body-md">
								<use href={`${sprite}#avatar`} />
							</svg>
							Profile
						</span>
					</a>
					<a
						role="menuitem"
						data-slot="dropdown-menu-item"
						class={itemClass}
						tabindex="-1"
						data-orientation="vertical"
						data-radix-collection-item=""
						href={`/users/${username}/notes`}
						onPointerMove={(event) => (event.target as HTMLElement).closest('a')?.focus()}
						onClick={() => {
							shown = 'closed';
							blockPage(false);
						}}
					>
						<span class="inline-flex items-center gap-1.5">
							<svg class="size-[1em] inline self-center text-body-md">
								<use href={`${sprite}#pencil-2`} />
							</svg>
							Notes
						</span>
					</a>
					<form
						method="post"
						action="/logout"
						onSubmit={(event) => {
							postInPlace(event);
							shown = 'closed';
							blockPage(false);
						}}
					>
						<button
							type="submit"
							class={`${itemClass} w-full`}
							role="menuitem"
							data-slot="dropdown-menu-item"
							tabindex="-1"
							data-orientation="vertical"
							data-radix-collection-item=""
							onPointerMove={(event) => (event.target as HTMLElement).closest('button')?.focus()}
						>
							<span class="inline-flex items-center gap-1.5">
								<svg class="size-[1em] inline self-center text-body-md">
									<use href={`${sprite}#exit`} />
								</svg>
								Logout
							</span>
						</button>
					</form>
				</div>
			</div>
		}
	</>
}

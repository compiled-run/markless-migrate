import type { Children } from '@markless/core';
import sprite from '../assets/sprite.svg?url';

/**
 * The original's app/routes/settings/profile/_layout.tsx: breadcrumbs (Profile, Edit Profile, and the open
 * page's own), then the page in a panel.
 */
export function SettingsLayout({ username, crumb, crumbIcon, crumbPath, children }: {
	readonly username: string;
	/** The open page's breadcrumb, or empty for the settings index. */
	readonly crumb: string;
	readonly crumbIcon: string;
	readonly crumbPath: string;
	readonly children?: Children;
}) @{
	<div class="m-auto mt-16 mb-24 max-w-3xl">
		<div class="container">
			<ul class="flex gap-3">
				<li>
					<a class="text-muted-foreground" href={`/users/${username}`}>Profile</a>
				</li>
				<li class={crumb ? 'flex items-center gap-3 text-muted-foreground' : 'flex items-center gap-3'}>
					<span class="inline-flex items-center gap-1.5">
						<svg class="size-4 inline self-center">
							<use href={`${sprite}#arrow-right`} />
						</svg>
						<a class="flex items-center" href="/settings/profile">
							<span class="inline-flex items-center gap-1.5">
								<svg class="size-[1em] inline self-center">
									<use href={`${sprite}#file-text`} />
								</svg>
								Edit Profile
							</span>
						</a>
					</span>
				</li>
				@if (crumb) {
					<li class="flex items-center gap-3">
						<span class="inline-flex items-center gap-1.5">
							<svg class="size-4 inline self-center">
								<use href={`${sprite}#arrow-right`} />
							</svg>
							<a class="flex items-center" href={crumbPath}>
								<span class="inline-flex items-center gap-1.5">
									<svg class="size-[1em] inline self-center">
										<use href={`${sprite}#${crumbIcon}`} />
									</svg>
									{crumb}
								</span>
							</a>
						</span>
					</li>
				}
			</ul>
		</div>
		<div class="h-16"></div>
		<main class="bg-muted mx-auto px-6 py-8 md:container md:rounded-3xl">{children}</main>
	</div>
}

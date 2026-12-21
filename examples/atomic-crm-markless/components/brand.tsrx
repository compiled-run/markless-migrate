// The app's title and logos from the configuration (Branding on /settings), in the four places the original shows them:
// the desktop header (a link home), the mobile dashboard's header, the dark panel of the sign-in pages, and the
// sign-up page's top line.
import { computed } from '@markless/core';
import { configuration } from '../lib/configuration.ts';

export function Brand({ variant, cls }: { variant: 'header' | 'mobile' | 'panel' | 'signup'; cls?: string }) @{
	const brand = computed(async () => configuration());

	@try {
		@switch (variant) {
			@case 'panel': {
				<div class="relative z-20 flex items-center text-lg font-medium">
					<img class="h-6 mr-2" alt={brand.title} src={brand.darkModeLogo} />
					{brand.title}
				</div>
			}
			@case 'signup': {
				<div class="flex items-center gap-4">
					<img src={brand.darkModeLogo} alt={brand.title} width="24" class="filter brightness-0 dark:invert" />
					<h1 class="text-xl font-semibold">{brand.title}</h1>
				</div>
			}
			@case 'mobile': {
				<div class="flex items-center gap-2 text-secondary-foreground no-underline py-3">
					<img class="[.light_&]:hidden h-6" src={brand.darkModeLogo} alt={brand.title} />
					<img class="[.dark_&]:hidden h-6" src={brand.lightModeLogo} alt={brand.title} />
					<h1 class="text-xl font-semibold">{brand.title}</h1>
				</div>
			}
			@default: {
				<a class={cls} href="/">
					<img class="[.light_&]:hidden h-6" alt={brand.title} src={brand.darkModeLogo} />
					<img class="[.dark_&]:hidden h-6" alt={brand.title} src={brand.lightModeLogo} />
					<h1 class="text-xl font-semibold">{brand.title}</h1>
				</a>
			}
		}
	} @pending {
		<span></span>
	}
}

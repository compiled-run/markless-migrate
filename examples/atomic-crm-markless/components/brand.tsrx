// The app's title and logos from the configuration (Branding on /settings), as the header and the mobile dashboard
// show them: the dark-mode logo hidden in light mode, the light-mode logo hidden in dark mode, then the title.
import { computed } from '@markless/core';
import { configuration } from '../lib/configuration.ts';

export function Brand({ cls }: { cls: string }) @{
	const brand = computed(async () => configuration());

	@try {
		<a class={cls} href="/">
			<img class="[.light_&]:hidden h-6" alt={brand.title} src={brand.darkModeLogo} />
			<img class="[.dark_&]:hidden h-6" alt={brand.title} src={brand.lightModeLogo} />
			<h1 class="text-xl font-semibold">{brand.title}</h1>
		</a>
	} @pending {
		<a class={cls} href="/"></a>
	}
}

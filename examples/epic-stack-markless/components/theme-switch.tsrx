import { computed, state } from '@markless/core';
import sprite from '../assets/sprite.svg?url';
import { switchTheme } from '../lib/theme.ts';

type Mode = 'system' | 'light' | 'dark';

/** The original's ThemeSwitch (app/routes/resources/theme-switch.tsx): cycles system, light, dark. */
export function ThemeSwitch({ userPreference, path }: { readonly userPreference: 'light' | 'dark' | null; readonly path: string }) @{
	let chosen = state<Mode | ''>('');
	// The page to come back to is sent only without scripts (the original's ServerOnly).
	let scripted = state(false);
	const mode = computed<Mode>(() => chosen || (userPreference ?? 'system'));

	<form
		id="theme-switch"
		novalidate
		action="/resources/theme-switch"
		method="post"
		attach={() => {
			scripted = true;
		}}
		onSubmit={async (event) => {
			event.preventDefault();
			const next: Mode = mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system';
			chosen = next;
			await switchTheme(next);
			// From here on the button shows what the server has, read again after the save.
			chosen = '';
		}}
	>
		@if (!scripted) {
			<input type="hidden" name="redirectTo" value={path} />
		}
		<input type="hidden" name="theme" value={mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system'} />
		<div class="flex gap-2">
			<button type="submit" class="flex size-8 cursor-pointer items-center justify-center">
				@if (mode === 'light') {
					<span class="inline-flex items-center gap-1.5">
						<svg class="size-[1em] inline self-center">
							<use href={`${sprite}#sun`} />
						</svg>
						<span class="sr-only">Light</span>
					</span>
				} @else if (mode === 'dark') {
					<span class="inline-flex items-center gap-1.5">
						<svg class="size-[1em] inline self-center">
							<use href={`${sprite}#moon`} />
						</svg>
						<span class="sr-only">Dark</span>
					</span>
				} @else {
					<span class="inline-flex items-center gap-1.5">
						<svg class="size-[1em] inline self-center">
							<use href={`${sprite}#laptop`} />
						</svg>
						<span class="sr-only">System</span>
					</span>
				}
			</button>
		</div>
	</form>
}

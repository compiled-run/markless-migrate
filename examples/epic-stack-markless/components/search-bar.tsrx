import { element } from '@markless/core';
import sprite from '../assets/sprite.svg?url';
import { Icon } from './icon.tsrx';
import { buttonClass, cn, inputClass, labelClass } from '../lib/ui.ts';
import { debounceSubmit } from '../lib/debounce.ts';

/** The original's app/components/search-bar.tsx: a GET form to /users. */
export function SearchBar({ id, status, value = '', autoFocus = false, autoSubmit = false }: {
	readonly id: string;
	readonly status: 'idle' | 'pending' | 'success' | 'error';
	readonly value?: string;
	readonly autoFocus?: boolean;
	readonly autoSubmit?: boolean;
}) @{
	const form = element<HTMLFormElement>();

	<form
		el={form}
		class="flex flex-wrap items-center justify-center gap-2"
		action="/users"
		method="get"
		onInput={() => {
			if (autoSubmit && form) debounceSubmit(form, 400);
		}}
	>
		<div class="flex-1">
			<label data-slot="label" class={labelClass('sr-only')} for={id}>Search</label>
			<input
				data-slot="input"
				type="search"
				class={inputClass('w-full')}
				id={id}
				placeholder="Search"
				name="search"
				value={value}
				autofocus={autoFocus}
			/>
		</div>
		<div>
			<button
				data-slot="button"
				class={buttonClass(undefined, undefined, cn('flex justify-center gap-4', 'flex w-full items-center justify-center'))}
				type="submit"
			>
				<div>
					<Icon name="magnifying-glass" size="md" />
					<span class="sr-only">Search</span>
				</div>
				<div role="status" data-searching="" hidden class="inline-flex size-6 items-center justify-center">
					<svg class="size-[1em] inline self-center animate-spin">
						<title>loading</title>
						<use href={`${sprite}#update`} />
					</svg>
				</div>
			</button>
		</div>
	</form>
}

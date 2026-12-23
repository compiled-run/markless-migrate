import { computed, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import { t } from '../lib/i18n.ts';
import { openList, stepOptions, toButton } from '../lib/options.ts';
import { label as labelLook, option, popup, selectTrigger } from '../lib/ui.ts';

/** The kit's Select over plain names, with a search field above them. */
export function PickSelect({ label, value, options, placeholder, onChange }: { label: string; value: string; options: readonly string[]; placeholder: string; onChange: (value: string) => void }) @{
	let open = state(false);
	let words = state('');
	const shown = computed(() => options.filter((one) => one.toLowerCase().includes(words.toLowerCase())).map((one) => ({ name: one, on: one === value })));
	<div class="flex flex-col gap-2" style="min-width:0">
		<span class={labelLook}>{label}</span>
		<popover.root open={open} onChange={(next: boolean) => {
			open = next;
			words = '';
		}}>
			<popover.trigger class={selectTrigger} style="min-width:0;max-width:100%;overflow:hidden" role="combobox" aria-label={label}>
				<span class={value ? 'truncate' : 'truncate text-fg-muted'}>{value || placeholder}</span>
				<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
			</popover.trigger>
			<popover.content class={popup} style="min-width:anchor-size(width);padding:0;overflow:hidden" aria-label={label} onKeydown={(event: KeyboardEvent) => stepOptions(event)}>
				<div class="relative flex items-center border-b border-edge" attach={openList(open)}>
					<lucide.search class="w-4 h-4 text-fg-muted" style="flex-shrink:0;margin-inline-start:12px" />
					<input type="search" value={words} class="h-9 w-full px-3 py-1 text-sm bg-transparent outline-none" aria-label={t('label.search')} onInput={(event: InputEvent) => (words = (event.currentTarget as HTMLInputElement).value)} />
				</div>
				<div role="listbox" aria-label={label} class="grid gap-1 p-1 overflow-y-auto" style="max-height:400px" onClick={(event: MouseEvent) => {
					const name = (event.target as HTMLElement).closest<HTMLElement>('[role=option]')?.dataset.name;
					if (name === undefined) return;
					toButton(event);
					open = false;
					onChange(name);
				}}>
					@for (const one of shown; key one.name) {
						<div role="option" tabindex="-1" class={option} data-name={one.name} aria-selected={one.on ? 'true' : 'false'}>{one.name}<span class="mark-on"><lucide.check class="w-4 h-4" /></span></div>
					}
					<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={shown.length > 0}>{t('message.no-results-found')}</div>
				</div>
			</popover.content>
		</popover.root>
	</div>
}

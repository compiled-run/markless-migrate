import { computed, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import type { Named } from '../lib/choices.ts';
import { t } from '../lib/i18n.ts';
import { openList, stepOptions, toButton } from '../lib/options.ts';
import { label as labelLook, option, popup, selectTrigger } from '../lib/ui.ts';

/** The kit's Select with a search field, over a list the page holds. */
export function ListSelect({ label, value, options, width, onChange }: { label: string; value: string; options: readonly Named[]; width: string; onChange: (id: string) => void }) @{
	// Named: a prop read in a handler that also calls a callback is undefined when the parent only hands it on (umami-LOG.md, 72)
	const now = computed(() => value);
	let open = state(false);
	let words = state('');
	const text = computed(() => options.find(({ id }) => id === value)?.label ?? value);
	const shown = computed(() => options.filter((one) => one.label.toLowerCase().includes(words.toLowerCase())).map((one) => ({ ...one, on: one.id === value })));
	<div class="flex flex-col gap-2" style={`width:${width};max-width:100%`}>
		<span class={labelLook}>{label}</span>
		<popover.root open={open} onChange={(next: boolean) => {
			open = next;
			words = '';
		}}>
			<popover.trigger class={selectTrigger} role="combobox" aria-label={label}>
				<span class="truncate">{text}</span>
				<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
			</popover.trigger>
			<popover.content class={popup} style="width:anchor-size(width);padding:0;overflow:hidden" aria-label={label} onKeydown={(event: KeyboardEvent) => stepOptions(event)}>
				<div class="relative flex items-center border-b border-edge" attach={openList(open)}>
					<lucide.search class="w-4 h-4 text-fg-muted" style="flex-shrink:0;margin-inline-start:12px" />
					<input type="search" value={words} class="h-9 w-full px-3 py-1 text-sm bg-transparent outline-none" aria-label={t('label.search')} onInput={(event: InputEvent) => (words = (event.currentTarget as HTMLInputElement).value)} />
				</div>
				<div role="listbox" aria-label={label} class="grid gap-1 p-1 overflow-y-auto" style="max-height:480px" onClick={(event: MouseEvent) => {
					const id = (event.target as HTMLElement).closest<HTMLElement>('[role=option]')?.dataset.id;
					if (!id) return;
					toButton(event);
					open = false;
					if (id !== now) onChange(id);
				}}>
					@for (const one of shown; key one.id) {
						<div role="option" tabindex="-1" class={option} data-id={one.id} aria-selected={one.on ? 'true' : 'false'}>{one.label}<span class="mark-on"><lucide.check class="w-4 h-4" /></span></div>
					}
					<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={shown.length > 0}>{t('message.no-results-found')}</div>
				</div>
			</popover.content>
		</popover.root>
	</div>
}

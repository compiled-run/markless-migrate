import { computed, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import { api } from '../lib/api.ts';
import { follow } from '../lib/behaviors.ts';
import { t } from '../lib/i18n.ts';
import { openList, stepOptions, toButton } from '../lib/options.ts';
import { option, popup, selectTrigger } from '../lib/ui.ts';

const TRIGGER = `${selectTrigger} border-transparent bg-transparent shadow-none hover:border-transparent hover:bg-interactive active:bg-interactive-hover`;

/** One of the sites, links or pixels of a visitor or a team, found by name. `from` is whose: /users/:id or /teams/:id. */
export function EntityField({ kind, value, from, onChange }: { kind: string; value: string; from: string; onChange: (id: string) => void }) @{
	let open = state(false);
	let words = state('');
	let found = state<readonly { id: string; name: string }[]>([]);
	let asked = state(0);
	let name = state('');
	const placeholder = computed(() => t(kind === 'pixel' ? 'label.select-pixel' : kind === 'link' ? 'label.select-link' : 'label.select-website'));
	const options = computed(() => found.map((one) => ({ ...one, on: one.id === value })));
	const find = async (text: string) => {
		words = text;
		const mine = asked + 1;
		asked = mine;
		const own = kind !== 'website' && from.startsWith('/users');
		const { data } = await api.get(`${own ? '' : from}/${kind}s`, { search: text, pageSize: kind === 'website' ? 100 : 20 });
		if (asked === mine) found = data;
	};
	<div attach={follow(value ? `/${kind}s/${value}` : '-')} onFollowed={async (event: CustomEvent<string>) => {
		const mine = event.detail;
		if (mine === '-') name = '';
		else name = (await api.get(mine).catch(() => null))?.name ?? '';
	}}>
		<popover.root open={open} onChange={(next: boolean) => {
			open = next;
			if (next) find('');
		}}>
			<popover.trigger class={TRIGGER} role="combobox" aria-label={placeholder}>
				<span class="flex flex-row items-center gap-[var(--zen-gap)]" style="min-width:0">
					<span class="inline-flex" hidden={kind !== 'website'}><lucide.globe class="w-4 h-4" /></span>
					<span class="inline-flex" hidden={kind !== 'link'}><lucide.link class="w-4 h-4" /></span>
					<span class="inline-flex" hidden={kind !== 'pixel'}><lucide.grid2x2 class="w-4 h-4" /></span>
					<span class={name ? 'text-sm truncate' : 'text-sm truncate text-fg-muted'}>{name || placeholder}</span>
				</span>
				<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
			</popover.trigger>
			<popover.content class={popup} style="min-width:anchor-size(width);padding:0;overflow:hidden" aria-label={placeholder} onKeydown={(event: KeyboardEvent) => stepOptions(event)}>
				<div class="relative flex items-center border-b border-edge" attach={openList(open)}>
					<lucide.search class="w-4 h-4 text-fg-muted" style="flex-shrink:0;margin-inline-start:12px" />
					<input type="search" value={words} class="h-9 w-full px-3 py-1 text-sm bg-transparent outline-none" aria-label={t('label.search')} onInput={(event: InputEvent) => find((event.currentTarget as HTMLInputElement).value)} />
				</div>
				<div role="listbox" aria-label={placeholder} class="grid gap-1 p-1 overflow-y-auto" style="max-height:480px" onClick={(event: MouseEvent) => {
					const id = (event.target as HTMLElement).closest<HTMLElement>('[role=option]')?.dataset.id;
					if (!id) return;
					toButton(event);
					open = false;
					if (id !== value) onChange(id);
				}}>
					@for (const one of options; key one.id) {
						<div role="option" tabindex="-1" class={option} data-id={one.id} aria-selected={one.on ? 'true' : 'false'}>{one.name}<span class="mark-on"><lucide.check class="w-4 h-4" /></span></div>
					}
					<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={found.length > 0}>{t('message.no-results-found')}</div>
				</div>
			</popover.content>
		</popover.root>
	</div>
}

import { computed, element, state } from '@markless/core';
import { navigate } from '@markless/router';
import { lucide, popover } from '@markless/ui';
import type { Entity } from '../server/shell.ts';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { stepOptions, toButton } from '../lib/options.ts';
import { option, popup, selectTrigger } from '../lib/ui.ts';

const TRIGGER = `${selectTrigger} border-transparent bg-transparent shadow-none hover:border-transparent hover:bg-interactive active:bg-interactive-hover`;

/** Changes the site (link, pixel, board) being looked at; typing asks the server for its name. */
export function EntitySelect({ entity, base }: { entity: Entity; base: string }) @{
	let open = state(false);
	let found = state<readonly { id: string; name: string }[] | null>(null);
	let asked = state(0);
	const options = computed(() => (found ?? entity.options).map((one) => ({ ...one, on: one.id === entity.id })));
	const some = computed(() => options.length > 0);
	const field = element<HTMLInputElement | undefined>();
	const choose = (event: MouseEvent) => {
		toButton(event);
		open = false;
	};
	const search = async (value: string) => {
		const mine = asked + 1;
		asked = mine;
		if (!value) {
			found = null;
			return;
		}
		const { data } = await api.get(`${entity.from}&search=${encodeURIComponent(value)}`);
		if (asked === mine) found = data;
	};
	<div class="flex flex-row items-center" style={entity.kind === 'websites' ? undefined : 'min-height:40px'}>
		<span class="inline-flex items-center justify-center shrink-0" style="opacity:0.7;margin:0 6px;transform:rotate(90deg)"><lucide.minus class="w-4 h-4 text-fg-muted" /></span>
		<popover.root open={open} onChange={(next: boolean) => {
			open = next;
			if (next) requestAnimationFrame(() => field?.focus());
			else {
				found = null;
				if (field) field.value = '';
			}
		}}>
			<popover.trigger class={TRIGGER} style="min-width:200px;max-width:200px;gap:0" role="combobox">
				<span class="flex flex-row items-center gap-[var(--zen-gap)]" style="min-width:0">
					<span class="inline-flex" hidden={entity.kind !== 'websites'}><lucide.globe class="w-4 h-4" /></span>
					<span class="inline-flex" hidden={entity.kind !== 'links'}><lucide.link class="w-4 h-4" /></span>
					<span class="inline-flex" hidden={entity.kind !== 'pixels'}><lucide.grid2x2 class="w-4 h-4" /></span>
					<span class="inline-flex" hidden={entity.kind !== 'boards'}><lucide.layoutdashboard class="w-4 h-4" /></span>
					<span class="text-sm truncate">{entity.name}</span>
				</span>
				<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
			</popover.trigger>
			<popover.content class={popup} style="width:282px;padding:0;overflow:hidden" aria-label={t('label.select-website')} onKeydown={(event: KeyboardEvent) => stepOptions(event)}>
				<div class="relative flex items-center border-b border-edge">
					<lucide.search class="w-4 h-4 text-fg-muted" style="flex-shrink:0;margin-inline-start:12px" />
					<input el={field} type="search" class="h-9 w-full px-3 py-1 text-sm bg-transparent outline-none" aria-label={t('label.search')} onInput={(event: InputEvent) => search((event.currentTarget as HTMLInputElement).value)} />
				</div>
				<div role="listbox" aria-label={t('label.select-website')} class="grid gap-1 p-1 overflow-y-auto" style="max-height:480px">
					@for (const one of options; key one.id) {
						<a role="option" tabindex="-1" class={option} href={`${base}/${one.id}`} aria-selected={one.on ? 'true' : 'false'} onClick={choose}>{one.name}<span class="mark-on"><lucide.check class="w-4 h-4" /></span></a>
					}
					<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={some}>{t('message.no-results-found')}</div>
				</div>
			</popover.content>
		</popover.root>
	</div>
}

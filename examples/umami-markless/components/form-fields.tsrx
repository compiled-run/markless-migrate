// Fields that hold a choice, a switch, a value to copy: a form reads them by name like any other.
import { computed, state } from '@markless/core';
import { lucide, popover, select } from '@markless/ui';
import { api } from '../lib/api.ts';
import { copyFrom, onReset } from '../lib/form.ts';
import { t } from '../lib/i18n.ts';
import { openList, stepOptions, toButton } from '../lib/options.ts';
import { areaBox, button, choiceOption, fieldArea, fieldBox, fieldInput, label as labelLook, option, popup, selectTrigger } from '../lib/ui.ts';
import type { Choice } from './choice.tsrx';

/** The kit's select, written out for the reason components/date-filter.tsrx gives. */
export function SelectField({ name, label, value = '', options, error = '', test, onPick }: { name: string; label: string; value?: string; options: readonly Choice[]; error?: string; test?: string; onPick?: (value: string) => void }) @{
	let chosen = state<string | null>(null);
	const now = computed(() => chosen ?? value);
	const shown = computed(() => options.find((one) => one.value === now)?.label ?? '');
	<div data-test={test} class="flex flex-col gap-2" attach={onReset} onReset={() => (chosen = null)}>
		<span class={labelLook} hidden={!label}>{label}</span>
		<input type="hidden" name={name} value={now} />
		<select.root value={now} onOpenChange={() => {}} onChange={(next: string) => {
			chosen = next;
			onPick?.(next);
		}} class="choose">
			<select.trigger role="combobox" class={selectTrigger} aria-label={label} aria-invalid={error ? 'true' : undefined}>
				<span class="truncate">{shown}</span>
				<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
			</select.trigger>
			<select.content class={popup}>
				<div class="grid gap-1 p-1">
					@for (const one of options; key one.value) {
						<div role="presentation"><select.item value={one.value} class={choiceOption}><select.itemlabel>{one.label}</select.itemlabel><select.itemindicator class="mark"><lucide.check class="w-4 h-4" /></select.itemindicator></select.item></div>
					}
				</div>
			</select.content>
		</select.root>
		<span role="alert" class="text-sm text-status-error" hidden={!error}>{error}</span>
	</div>
}

/** One of the users of this installation, found by name. `without`: ids that are not offered. */
export function UserField({ name, label, error = '', without = '' }: { name: string; label: string; error?: string; without?: string }) @{
	let open = state(false);
	let words = state('');
	let users = state<readonly { id: string; username: string }[]>([]);
	let chosen = state({ id: '', username: '' });
	let asked = state(0);
	const find = async (text: string) => {
		words = text;
		const mine = asked + 1;
		asked = mine;
		const { data } = await api.get(`/admin/users${text ? `?search=${encodeURIComponent(text)}` : ''}`);
		if (asked === mine) users = data.filter(({ id }: { id: string }) => !without.includes(id));
	};
	<div class="flex flex-col gap-2" attach={onReset} onReset={() => (chosen = { id: '', username: '' })}>
		<span class={labelLook}>{label}</span>
		<input type="hidden" name={name} value={chosen.id} />
		<popover.root open={open} onChange={(next: boolean) => {
			open = next;
			if (!next) return;
			find('');
		}}>
			<popover.trigger class={selectTrigger} role="combobox" aria-label={label} aria-invalid={error ? 'true' : undefined}>
				<span class="truncate">{chosen.username}</span>
				<lucide.chevrondown class="w-4 h-4 text-fg-muted" />
			</popover.trigger>
			<popover.content class={popup} style="min-width:250px;padding:0;overflow:hidden" aria-label={label} onKeydown={(event: KeyboardEvent) => stepOptions(event)}>
				<div class="relative flex items-center border-b border-edge" attach={openList(open)}>
					<lucide.search class="w-4 h-4 text-fg-muted" style="flex-shrink:0;margin-inline-start:12px" />
					<input type="search" value={words} class="h-9 w-full px-3 py-1 text-sm bg-transparent outline-none" aria-label={t('label.search')} onInput={(event: InputEvent) => find((event.currentTarget as HTMLInputElement).value)} />
				</div>
				<div role="listbox" aria-label={label} class="grid gap-1 p-1 overflow-y-auto" style="max-height:480px" onClick={(event: MouseEvent) => {
					const id = (event.target as HTMLElement).closest<HTMLElement>('[role=option]')?.dataset.id;
					const user = users.find((one) => one.id === id);
					if (!user) return;
					toButton(event);
					chosen = { id: user.id, username: user.username };
					open = false;
				}}>
					@for (const user of users; key user.id) {
						<div role="option" tabindex="-1" class={option} data-id={user.id}>{user.username}</div>
					}
					<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={users.length > 0}>{t('message.no-results-found')}</div>
				</div>
			</popover.content>
		</popover.root>
		<span role="alert" class="text-sm text-status-error" hidden={!error}>{error}</span>
	</div>
}

/** A value to take away: read only, with a button that copies it. */
export function CopyField({ name = 'copy', label = '', value, area = false, test }: { name?: string; label?: string; value: string; area?: boolean; test?: string }) @{
	let copied = state(false);
	<div data-test={test} class="flex flex-col gap-2" style="flex:1">
		<label for={`field-${name}`} class={labelLook} hidden={!label}>{label}</label>
		<div role="group" class={area ? areaBox : fieldBox}>
			@if (area) {
				<textarea class={`${fieldArea} code-textarea`} readonly aria-label={label || name} value={value}></textarea>
			} @else {
				<input id={`field-${name}`} name={name} value={value} class={fieldInput} readonly />
			}
			<div class={area ? 'copy-spot' : 'order-last pe-2 flex items-center'}>
				<button type="button" class={button('quiet', 'icon-xs')} aria-label={t('label.copy')} onClick={async (event: MouseEvent) => {
					await copyFrom(event.currentTarget as HTMLElement);
					copied = true;
					setTimeout(() => (copied = false), 2000);
				}}>
					<span class="inline-flex" hidden={copied}><lucide.copy class="w-4 h-4 text-fg-muted" /></span>
					<span class="inline-flex" hidden={!copied}><lucide.check class="w-4 h-4" /></span>
				</button>
			</div>
		</div>
	</div>
}

/** On or off, and done at once. */
export function Switch({ on, label = '', disabled = false, title, onChange }: { on: boolean; label?: string; disabled?: boolean; title?: string; onChange: (on: boolean) => void }) @{
	// Named: a prop read in a handler that also calls a callback is undefined when the parent only hands it on (umami-LOG.md, 72)
	const down = computed(() => on);
	<label class="flex items-center gap-3 text-sm cursor-pointer" data-hint={title} data-hint-wait="600">
		<button type="button" role="switch" aria-checked={on ? 'true' : 'false'} aria-label={label} disabled={disabled} class="switch" onClick={() => onChange(!down)}><span></span></button>
		<span>{label}</span>
	</label>
}

/** A number between two others, dragged or stepped with the arrow keys. */
export function Slider({ name, label, value, min, max, step }: { name: string; label: string; value: number; min: number; max: number; step: number }) @{
	let moved = state<number | null>(null);
	const now = computed(() => moved ?? value);
	<div class="flex gap-2 flex-col w-full" style="max-width:360px">
		<div class="flex flex-row justify-between items-center"><label for={`field-${name}`} class={labelLook}>{label}</label><output class="text-sm tabular-nums">{now}</output></div>
		<input id={`field-${name}`} name={name} type="range" class="slider" min={min} max={max} step={step} value={now} style={`--at:${((now - min) / (max - min)) * 100}%`} onInput={(event: InputEvent) => (moved = Number((event.currentTarget as HTMLInputElement).value))} />
	</div>
}

import { computed, element, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { ConversionsView } from '../../server/pages/conversions.ts';
import { api } from '../../lib/api.ts';
import { definitionForm } from '../../lib/definition-form.tsrx';
import { formSteps, newStep } from '../../lib/definitions.ts';
import { t } from '../../lib/i18n.ts';
import { forgetParts } from '../../lib/parts.ts';
import { openRowMenu, stepMenu } from '../../lib/row-menu.ts';
import { button, card, menuItem, menuPopup } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { Controls } from './controls.tsrx';
import { ConversionFull } from './conversion-full.tsrx';
import { DefinitionForm } from './definition-form.tsrx';
import { Steps } from './steps.tsrx';

/** The goals or the funnels of a site: each with how far its visitors got. */
export function Conversions({ view, search }: { view: ConversionsView; search: string }) @{
	const form = definitionForm();
	const menu = element<HTMLDivElement>();
	let writing = state(false);
	let chosen = state('');
	let removing = state('');
	let opened = state('');
	const website = computed(() => view.site.id);
	const title = computed(() => t(view.of === 'goals' ? 'label.goal' : 'label.funnel'));
	const name = computed(() => view.all.find((one) => one.id === chosen)?.name ?? '');
	const write = (id: string) => {
		const found = view.all.find((one) => one.id === id)?.definition;
		form.of = view.of;
		form.website = view.site.id;
		form.id = id;
		form.name = found?.name ?? '';
		form.description = found?.description ?? '';
		form.window = found?.window ?? '60';
		form.strict = found?.strict ?? false;
		form.steps = found ? formSteps(found.steps) : [newStep()];
		form.tried = false;
		writing = true;
	};
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		<div class="flex flex-row justify-end items-center" style="height:60px" hidden={!view.canEdit}>
			<button type="button" class={button('primary')} onClick={() => write('')}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{title}</span></button>
		</div>
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={view.all.length > 0}>{t('message.no-data-available')}</div>
		<div class={view.of === 'goals' ? 'two-columns grid gap-[var(--zen-gap)]' : 'grid gap-[var(--zen-gap)]'} hidden={view.all.length === 0} onClick={(event: MouseEvent) => {
			const pressed = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
			if (!pressed) return;
			if (pressed.dataset.action === 'open') opened = pressed.dataset.row ?? '';
			else {
				chosen = pressed.dataset.row ?? '';
				openRowMenu(menu, pressed);
			}
		}}>
			@for (const one of view.all; key one.id) {
				<div class={card} data-conversion={one.id}>
					<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:1fr auto">
						<div class="flex flex-row items-center self-start gap-[var(--zen-gap)]"><span class="text-lg font-bold">{one.name}</span><span class="strict-badge" hidden={!one.strict}>{t('label.strict-order')}</span></div>
						<div class="flex flex-row items-center gap-1">
							<button type="button" class={button('quiet', 'icon', 'wide-only')} data-hint={t('label.maximize')} aria-label={t('label.maximize')} data-action="open" data-row={one.id} hidden={one.steps.length === 0}><lucide.maximize class="w-4 h-4" /></button>
							<button type="button" class={button('quiet', 'icon')} aria-label={t('label.actions')} data-action="menu" data-row={one.id} hidden={!view.canEdit}><lucide.ellipsis class="w-4 h-4" /></button>
						</div>
					</div>
					<Steps of={view.of} steps={one.steps} />
				</div>
			}
		</div>
		<div el={menu} popover="auto" role="menu" class={`${menuPopup} row-menu`} style="min-width:140px" onKeydown={(event: KeyboardEvent) => stepMenu(event)}>
			<a role="menuitem" tabindex="-1" class={menuItem} onClick={(event: MouseEvent) => {
				event.preventDefault();
				menu?.hidePopover();
				write(chosen);
			}}><span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.squarepen class="w-4 h-4" />{t('label.edit')}</span></a>
			<button type="button" role="menuitem" tabindex="-1" class={menuItem} onClick={() => {
				menu?.hidePopover();
				removing = chosen;
			}}><span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.trash class="w-4 h-4" />{t('label.delete')}</span></button>
		</div>
		<Dialog title={title} width={view.of === 'goals' ? '560px' : '700px'} least={view.of === 'goals' ? '300px' : '600px'} open={writing} onChange={(next: boolean) => (writing = next)}>
			<DefinitionForm onClose={() => {
				forgetParts();
				writing = false;
			}} />
		</Dialog>
		<Confirm small title={t('label.delete')} label="Confirm" open={removing !== ''} message={t('message.confirm-delete', { target: name })} onConfirm={() => api.remove(`/websites/${website}/${view.of}/${removing}`)} onClose={() => (removing = '')} />
		<ConversionFull of={view.of} all={view.all} opened={opened} website={website} search={search} onClose={() => (opened = '')} />
	</div>
}

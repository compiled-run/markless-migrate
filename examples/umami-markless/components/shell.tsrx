import { computed, state, type Children } from '@markless/core';
import { navigate } from '@markless/router';
import { lucide, modal } from '@markless/ui';
import type { ShellView } from '../server/shell.ts';
import { giveFocusBack, rememberTeam, scrollHints, scrollMenu } from '../lib/behaviors.ts';
import { hints } from '../lib/hints.ts';
import { t } from '../lib/i18n.ts';
import { sidebar } from '../lib/sidebar.tsrx';
import { button } from '../lib/ui.ts';
import { EntitySelect } from './entity-select.tsrx';
import { LogoIcon } from './icons.tsrx';
import { PasswordForm } from './password-form.tsrx';
import { SideNav } from './side-nav.tsrx';
import { TeamMenu } from './team-menu.tsrx';
import { Toasts } from './toasts.tsrx';
import { NeededDialog } from './two-factor/needed-dialog.tsrx';
import { NeededSetup } from './two-factor/setup.tsrx';
import { UserMenu } from './user-menu.tsrx';

/** The frame around every signed-in page: the side menu, the bar on top, the page. */
export function Shell({ shell, search = '', children }: { shell: ShellView; search?: string; children?: Children }) @{
	const side = sidebar();
	let settingUp = state(shell.twoFactorSetup);
	let changing = state(shell.passwordChange);
	const blocked = computed(() => settingUp || changing);
	<div class="h-screen grid cols rows" style="--cols:1fr;--cols-lg:auto 1fr;--rows:auto 1fr;--rows-lg:1fr" data-team={shell.teamId} data-search={search} attach={rememberTeam}>
		<div class="p-3 flex lg:hidden flex-row items-center gap-[var(--zen-gap)]">
			<div class="bg-surface-sunken rounded-[var(--zen-radius)] grid" style="grid-template-columns:auto 1fr;flex-grow:1">
				<modal.root onChange={() => {}}>
					<modal.trigger class={button('default')} aria-label="Menu"><lucide.menu class="w-4 h-4" /></modal.trigger>
					<modal.backdrop class="dialog-back" style="justify-content:flex-start;padding:0">
						<modal.content class="sheet-box bg-surface border-edge shadow-xl border-r h-full p-6 overflow-auto outline-none" style="--from:-100% 0;width:24rem;max-width:100dvw" aria-label="Menu">
							<modal.close class={button('quiet', 'icon-sm', 'absolute top-4 right-4 z-10')} aria-label="Close"><lucide.x class="w-4 h-4" /></modal.close>
							<div class="p-1 flex flex-col gap-2" style="height:100%">
								<SideNav sections={shell.sections} back={shell.back} />
								<div class="flex flex-row" style="margin-top:auto"><UserMenu name={shell.name} isAdmin={shell.isAdmin} locale={shell.locale} /></div>
							</div>
						</modal.content>
					</modal.backdrop>
				</modal.root>
				<div class="flex flex-row justify-center items-center gap-2" style="flex-grow:1">
					<LogoIcon />
					<span class="text-sm font-bold">umami</span>
				</div>
			</div>
		</div>
		<div class="min-h-0 hidden lg:flex flex-col" style="overflow:hidden">
			<div class="side-menu bg-surface border border-edge rounded-[var(--zen-radius)] p-2 m-2 min-h-0 flex flex-col" style="flex-grow:1" data-folded={side.folded ? '' : undefined}>
				<div class="min-h-9 flex flex-row justify-between items-center" style="flex-shrink:0">
					<div class="p-3 flex flex-row justify-between items-center nav-item" style="flex-grow:1">
						<div class="flex flex-row items-center gap-2 nav-text"><LogoIcon /><span class="text-sm font-bold">umami</span></div>
						<button type="button" class={button('zero')} style="padding:0" aria-label="Fold the menu" onClick={() => (side.folded = !side.folded)}>
							<lucide.panelleft class="w-4 h-4 text-fg-muted" />
						</button>
					</div>
				</div>
				<div class="overlay-scroll-box" style="flex-grow:1;min-height:0px" attach={scrollHints}>
					<div data-scroll-view class="thin-scroll" style="overflow-y:auto;overflow-x:hidden;flex:1;min-height:0" onPointerover={(event: PointerEvent) => {
						const link = side.folded ? (event.target as HTMLElement).closest('a') : null;
						side.tip = link?.dataset.label ?? '';
						side.tipTop = link?.getBoundingClientRect().top ?? 0;
					}} onPointerleave={() => (side.tip = '')}>
						<SideNav sections={shell.sections} back={shell.back} />
					</div>
					<div class="scroll-hint scroll-hint-top"><button type="button" class="scroll-hint-button" aria-label={t('label.scroll-up')} onClick={(event: MouseEvent) => scrollMenu(event.currentTarget as HTMLElement, -1)}><lucide.chevronup class="w-4 h-4" /></button></div>
					<div class="scroll-hint scroll-hint-bottom"><button type="button" class="scroll-hint-button" aria-label={t('label.scroll-down')} onClick={(event: MouseEvent) => scrollMenu(event.currentTarget as HTMLElement, 1)}><lucide.chevrondown class="w-4 h-4" /></button></div>
				</div>
				<div role="tooltip" class="tip nav-tip" hidden={!side.tip} style={{ top: `${side.tipTop}px` }}>{side.tip}</div>
				<div class="pt-2 flex flex-row" style="flex-shrink:0;width:100%"><UserMenu test="button-profile" name={shell.name} isAdmin={shell.isAdmin} locale={shell.locale} /></div>
			</div>
		</div>
		<div class="min-h-0 relative overflow-x-hidden flex flex-col" data-page-scroll attach={giveFocusBack}>
			<div class="bg-surface-raised px-3 py-2 pr-5 sticky flex flex-row justify-start items-center" style="width:100%;top:0;z-index:100">
				<div class="flex flex-row items-center">
					<TeamMenu name={shell.name} teamId={shell.teamId} team={shell.team} teams={shell.teams} />
					@if (shell.entity) {
						<EntitySelect entity={shell.entity} base={shell.entity.base} />
					}
				</div>
				<div style="position:absolute;bottom:-16px;left:0px;right:0px;height:16px;background:linear-gradient(to bottom, var(--zen-surface-raised), transparent);pointer-events:none"></div>
			</div>
			<div class="flex flex-col items-center" inert={blocked}>{children}</div>
		</div>
		@if (settingUp) {
			<NeededSetup onClose={() => (settingUp = false)} />
		} @else if (changing) {
			<NeededDialog title={t('label.change-password')} width="400px">
				<div class="flex flex-col gap-4"><span>{t('message.password-change-required')}</span><PasswordForm open={true} onDone={() => (changing = false)} /></div>
			</NeededDialog>
		}
		<Toasts />
		<div hidden attach={hints}></div>
	</div>
}

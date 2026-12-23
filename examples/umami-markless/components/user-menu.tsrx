import { navigate } from '@markless/router';
import { lucide, menu } from '@markless/ui';
import { t } from '../lib/i18n.ts';
import { LANGUAGES } from '../lib/languages.ts';
import { intoLanguages, stepMenu } from '../lib/row-menu.ts';
import { setLocale, setTheme } from '../lib/preferences.ts';
import { button, menuItem, menuPopup } from '../lib/ui.ts';

const SUB = `${menuPopup} submenu`;

/**
 * The visitor's own menu at the foot of the side menu: settings, language, theme, admin, sign out.
 * The languages are plain buttons: as items of the kit's menu they made up 400 of the 550 KB each page wakes with (LOG 49).
 */
export function UserMenu({ name, isAdmin, locale, test }: { test?: string; name: string; isAdmin: boolean; locale: string }) @{
	<menu.root delay={100} style="width:100%">
		<menu.trigger data-test={test} class={button('zero')} style="display:flex;padding:0;width:100%;flex-grow:1;justify-content:flex-start">
			<div class="rounded-[var(--zen-radius)] hover:bg-surface-sunken flex flex-row items-center nav-item" data-hint-folded={name} style="text-wrap:nowrap;overflow:hidden;width:100%;min-height:40px;flex-grow:1">
				<div class="px-[var(--zen-padding-x)] py-[var(--zen-padding-y)] flex flex-row items-center gap-[var(--zen-gap)]">
					<span class="inline-flex items-center justify-center shrink-0"><lucide.circleuser class="w-4 h-4" /></span>
					<span class="text-sm nav-text">{name}</span>
				</div>
			</div>
		</menu.trigger>
		<menu.content class={`${menuPopup} menu-in opens-up`} style="min-width:200px">
			<menu.item value="settings" class={menuItem} onClick={() => void navigate('/settings/preferences')}>
				<span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.settings class="w-4 h-4" />{t('label.settings')}</span>
			</menu.item>
			<menu.item value="language" class={menuItem} submenu onKeydown={(event: KeyboardEvent) => intoLanguages(event)}>
				<span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.globe class="w-4 h-4" />{t('label.language')}</span>
				<lucide.chevronright class="w-4 h-4" />
				<menu.itemcontent class={SUB} style="max-height:300px">
					<div class="contents" onKeydown={(event: KeyboardEvent) => stepMenu(event)} onClick={(event: MouseEvent) => {
						const chosen = (event.target as HTMLElement).closest<HTMLElement>('[data-language]')?.dataset.language;
						if (chosen) setLocale(chosen);
					}}>
						@for (const language of LANGUAGES; key language.id) {
							<button type="button" role="menuitem" tabindex="-1" class="language text-sm" data-language={language.id} lang={language.id}>{language.label}</button>
						}
					</div>
				</menu.itemcontent>
			</menu.item>
			<menu.item value="theme" class={menuItem} submenu>
				<span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.sunmoon class="w-4 h-4" />{t('label.theme')}</span>
				<lucide.chevronright class="w-4 h-4" />
				<menu.itemcontent class={SUB}>
					<menu.item value="light" class={menuItem} onClick={() => setTheme('light')}>
						<span class="flex flex-row items-center gap-[var(--zen-gap)] theme-light"><lucide.sun class="w-4 h-4" />Light</span>
					</menu.item>
					<menu.item value="dark" class={menuItem} onClick={() => setTheme('dark')}>
						<span class="flex flex-row items-center gap-[var(--zen-gap)] theme-dark"><lucide.moon class="w-4 h-4" />Dark</span>
					</menu.item>
				</menu.itemcontent>
			</menu.item>
			@if (isAdmin) {
				<menu.item value="admin" class={menuItem} onClick={() => void navigate('/admin/users')}>
					<span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.lockkeyhole class="w-4 h-4" />{t('label.admin')}</span>
				</menu.item>
			}
			<div role="separator" class="block h-px bg-edge-muted my-2 -mx-2"></div>
			<menu.item value="logout" class={menuItem} onClick={() => void navigate('/logout')}>
				<span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.logout class="w-4 h-4" />{t('label.logout')}</span>
			</menu.item>
		</menu.content>
	</menu.root>
}

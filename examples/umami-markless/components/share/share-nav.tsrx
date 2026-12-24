import { Link } from '@markless/router';
import { lucide, popover } from '@markless/ui';
import type { ShareView } from '../../server/share.ts';
import { t } from '../../lib/i18n.ts';
import { LANGUAGES } from '../../lib/languages.ts';
import { setLocale, setTheme } from '../../lib/preferences.ts';
import { stepMenu } from '../../lib/row-menu.ts';
import { foldShareMenu } from '../../lib/share.ts';
import { button, menuPopup, popup } from '../../lib/ui.ts';
import { LogoIcon } from '../icons.tsrx';
import { NavIcon } from '../nav-icon.tsrx';
import { ClockSetting, RangeSetting, TimezoneSetting } from '../settings/preferences.tsrx';

const ITEM = 'rounded-[var(--zen-radius)] hover:bg-surface-sunken flex flex-row items-center share-item';
const ON = `bg-surface-sunken ${ITEM}`;

/** The menu of a share page: the parts its link shows, and the visitor's own choices. */
export function ShareNav({ share, drawer }: { share: ShareView; drawer: boolean }) @{
	<div class="share-nav py-3 flex flex-col">
		<header class="flex flex-row items-center gap-[var(--zen-gap)] share-head">
			<a href="https://umami.is" target="_blank" rel="noopener" class="share-word" style="margin-left:12px">
				<span class="flex flex-row items-center gap-[var(--zen-gap)]"><span class="inline-flex items-center justify-center shrink-0"><LogoIcon /></span><span class="text-base font-bold">umami</span></span>
			</a>
			<button type="button" class={button('quiet')} aria-label="Fold the menu" hidden={drawer} onClick={foldShareMenu}><lucide.panelleft class="w-4 h-4 text-fg-muted" /></button>
		</header>
		<div class="mt-2 overflow-y-auto flex flex-col gap-2" style="flex-grow:1">
			@for (const section of share.sections; key section.id) {
				<div class="mb-1 flex flex-col gap-1">
					<div class="px-3 mt-2 flex flex-row share-word"><span class="text-sm font-bold">{section.label}</span></div>
					@for (const item of section.items; key item.id) {
						<Link href={item.href as '/websites'} prefetch="intent" data-hint-folded={item.label} aria-label={item.label} aria-current={item.selected ? 'page' : undefined}>
							<div class={item.selected ? ON : ITEM} style="min-height:40px">
								<div class="px-[var(--zen-padding-x)] py-[var(--zen-padding-y)] flex flex-row items-center gap-2 share-label">
									<NavIcon name={item.icon} />
									<span class={item.selected ? 'text-sm font-bold share-word' : 'text-sm share-word'}>{item.label}</span>
								</div>
							</div>
						</Link>
					}
				</div>
			}
		</div>
		<div class="flex flex-row share-tools">
			<button type="button" class={button('quiet', 'md', 'theme-swap')} aria-label={t('label.theme')} hidden={!!share.theme} onClick={() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')}>
				<span class="theme-sun"><lucide.sun class="w-4 h-4" /></span>
				<span class="theme-moon"><lucide.moon class="w-4 h-4" /></span>
			</button>
			<popover.root>
				<popover.trigger class={button('quiet')} aria-label={t('label.language')} aria-haspopup="menu"><lucide.globe class="w-4 h-4" /></popover.trigger>
				<popover.content role="menu" class={`${menuPopup} opens-up`} style="max-height:300px" aria-label={t('label.language')}>
					<div class="contents" onKeydown={(event: KeyboardEvent) => stepMenu(event)} onClick={(event: MouseEvent) => {
						const chosen = (event.target as HTMLElement).closest<HTMLElement>('[data-language]')?.dataset.language;
						if (chosen) setLocale(chosen);
					}}>
						@for (const language of LANGUAGES; key language.id) {
							<button type="button" role="menuitem" tabindex="-1" class="language text-sm" data-language={language.id} lang={language.id}>{language.label}</button>
						}
					</div>
				</popover.content>
			</popover.root>
			<popover.root>
				<popover.trigger class={button('quiet')} aria-label={t('label.preferences')}><lucide.settings class="w-4 h-4" /></popover.trigger>
				<popover.content class={`${popup} p-1 opens-up share-choices`} aria-label={t('label.preferences')}>
					<div class="p-4 flex flex-col gap-3">
						<TimezoneSetting saved={share.saved} />
						<ClockSetting saved={share.saved} />
						<RangeSetting saved={share.saved} />
					</div>
				</popover.content>
			</popover.root>
		</div>
	</div>
}

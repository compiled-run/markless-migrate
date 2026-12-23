import type { NavSection } from '../server/shell.ts';
import { Link } from '@markless/router';
import { lucide } from '@markless/ui';
import { NavIcon } from './nav-icon.tsrx';
import { t } from '../lib/i18n.ts';

const ITEM = 'rounded-[var(--zen-radius)] min-h-9 hover:bg-surface-sunken flex flex-row items-center nav-item';
const ON = `bg-surface-sunken ${ITEM}`;

/**
 * The entries of the side menu; on a phone the same entries in a drawer. Each page counts a site's events anew, so it is
 * fetched when the pointer rests on its entry, not all sixteen with every page.
 */
export function SideNav({ sections, back }: { sections: readonly NavSection[]; back: string }) @{
	<div class="flex flex-col gap-2">
		<a href={back || '/websites'} hidden={!back} data-label={t('label.back')}>
			<div class={ITEM}>
				<div class="px-[var(--zen-padding-x)] py-[var(--zen-padding-y)] flex flex-row items-center gap-2">
					<span class="inline-flex items-center justify-center shrink-0"><lucide.arrowleft class="w-4 h-4" /></span>
					<span class="text-sm nav-text">{t('label.back')}</span>
				</div>
			</div>
		</a>
		@for (const section of sections; key section.id) {
			<div class={section.label ? 'mb-1 flex flex-col gap-1' : 'flex flex-col gap-2'}>
				<div class="px-3 mt-2 flex flex-row nav-text" hidden={!section.label}><span class="text-sm font-bold">{section.label}</span></div>
				@for (const item of section.items; key item.id) {
					<Link href={item.href as '/websites'} prefetch="intent" data-label={item.label} aria-current={item.selected ? 'page' : undefined}>
						<div class={item.selected ? ON : ITEM}>
							<div class="px-[var(--zen-padding-x)] py-[var(--zen-padding-y)] flex flex-row items-center gap-2">
								<NavIcon name={item.icon} />
								<span class={item.selected ? 'text-sm font-bold nav-text' : 'text-sm nav-text'}>{item.label}</span>
							</div>
						</div>
					</Link>
				}
			</div>
		}
	</div>
}

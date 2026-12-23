import { navigate } from '@markless/router';
import { lucide, menu } from '@markless/ui';
import { removeItem } from '@/lib/storage';
import { t } from '../lib/i18n.ts';
import { button, menuItem, menuPopup } from '../lib/ui.ts';

type Props = { name: string; teamId: string; team: string; teams: readonly { readonly id: string; readonly name: string; readonly current: boolean }[] };

/** Whose sites are shown: the visitor's own or a team's. */
export function TeamMenu({ name, teamId, team, teams }: Props) @{
	<menu.root>
		<menu.trigger class={button('quiet')}>
			<div class="relative flex flex-row items-center gap-[var(--zen-gap)] team-name">
				<span class="inline-flex items-center justify-center shrink-0" hidden={!teamId}><lucide.users class="w-4 h-4" /></span>
				<span class="inline-flex items-center justify-center shrink-0" hidden={!!teamId}><lucide.user class="w-4 h-4" /></span>
				<span class="text-sm truncate">{teamId ? team : name}</span>
			</div>
			<span class="inline-flex items-center justify-center shrink-0" style="transform:rotate(90deg)"><lucide.chevronright class="w-4 h-4" /></span>
		</menu.trigger>
		<menu.content class={`${menuPopup} menu-in`} style="min-width:300px">
			<div class="text-sm font-bold px-2 py-1.5">{t('label.my-account')}</div>
			<menu.item value="user" class={menuItem} onClick={() => {
				removeItem('umami.last-team');
				void navigate('/websites');
			}}>
				<span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.user class="w-4 h-4" />{name}</span>
				<span hidden={!!teamId}><lucide.check class="w-4 h-4" /></span>
			</menu.item>
			<div role="separator" class="block h-px bg-edge-muted my-2 -mx-2"></div>
			<div class="text-sm font-bold px-2 py-1.5">{t('label.teams')}</div>
			<div role="presentation">
				@for (const one of teams; key one.id) {
					<menu.item value={one.id} class={menuItem} onClick={() => void navigate(`/teams/${one.id}/websites`)}>
						<span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.users class="w-4 h-4" /><span class="text-nowrap">{one.name}</span></span>
						<span hidden={!one.current}><lucide.check class="w-4 h-4" /></span>
					</menu.item>
				}
			</div>
			<div role="separator" class="block h-px bg-edge-muted my-2 -mx-2"></div>
			<menu.item value="manage" class={menuItem} onClick={() => void navigate('/settings/teams')}>
				<span class="text-sm">Manage teams</span>
				<lucide.arrowright class="w-4 h-4" />
			</menu.item>
		</menu.content>
	</menu.root>
}

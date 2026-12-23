import type { Children } from '@markless/core';
import { lucide, modal } from '@markless/ui';
import type { ShareView } from '../../server/share.ts';
import { giveFocusBack } from '../../lib/behaviors.ts';
import { hints } from '../../lib/hints.ts';
import { shareTheme } from '../../lib/share.ts';
import { button } from '../../lib/ui.ts';
import { PageBody } from '../page.tsrx';
import { Toasts } from '../toasts.tsrx';
import { ShareNav } from './share-nav.tsrx';

/** The frame around a shared site. The requests its parts make by themselves carry the link's token (lib/api.ts). */
export function ShareFrame({ share, children }: { share: ShareView; children?: Children }) @{
	<div class="share-page grid" style="width:100%" data-share-token={share.token} data-plain={share.kind ? '' : undefined} data-theme={share.theme || undefined} attach={shareTheme}>
		<div class="share-menu p-3 flex lg:hidden flex-row items-center gap-[var(--zen-gap)]">
			<modal.root onChange={() => {}}>
				<modal.trigger class={button('default')} aria-label="Menu"><lucide.menu class="w-4 h-4" /></modal.trigger>
				<modal.backdrop class="dialog-back" style="justify-content:flex-start;padding:0">
					<modal.content class="sheet-box share-drawer bg-surface border-edge shadow-xl border-r h-full p-6 overflow-auto outline-none" style="--from:-100% 0;width:24rem;max-width:100dvw" aria-label="Menu">
						<modal.close class={button('quiet', 'icon-sm', 'absolute top-4 right-4 z-10')} aria-label="Close"><lucide.x class="w-4 h-4" /></modal.close>
						<ShareNav share={share} drawer={true} />
					</modal.content>
				</modal.backdrop>
			</modal.root>
		</div>
		<div class="hidden lg:flex flex-col mr-2 share-side"><ShareNav share={share} drawer={false} /></div>
		<div class="contents" attach={giveFocusBack}><PageBody>{children}</PageBody></div>
		<Toasts />
		<div hidden attach={hints}></div>
	</div>
}

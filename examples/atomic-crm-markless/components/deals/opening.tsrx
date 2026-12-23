// A deal's dialog, or a new deal's, from the press on until its page is there: the frame in its final size with what the board
// knows (lib/deal-ahead.ts fills in the rest it has asked for ahead). The page brings the dialog itself in its place.
import { state } from '@markless/core';
import { Avatar } from '../avatar.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { DEAL_CONTENT, FORM_CONTENT } from '../../lib/deal-dialogs.ts';
import type { DealCard } from '../../lib/deals.ts';
import { badge, button, dialog } from '../../lib/ui.ts';

const tell = (event: Event) => (event.target as Element).closest('#deal-dialogs')?.dispatchEvent(new CustomEvent('dealdialog', { detail: null }));

/** What the board knows of the deal, where it will stand, until the rest is there. */
function DealHeading({ card }: { card: DealCard | null }) @{
	let deal = state(card);
	<div class="space-y-2">
		@if (deal) {
			<div class="flex-1">
				<div class="flex justify-between items-start mb-8">
					<div class="flex items-center gap-4">
						@if (deal.hasCompany) {
							<span>
								<a href={`/companies/${deal.companyId}/show`}><Avatar src={deal.companyLogo} logoOf={deal.companyName} first={deal.companyInitial} cls="w-10 h-10" fallbackCls="text-sm" /></a>
							</span>
						}
						<h2 class="text-xl font-semibold">{deal.title}</h2>
					</div>
				</div>
				<div class="flex gap-8 m-4">
					<div class="flex flex-col mr-10">
						<span class="text-xs text-muted-foreground tracking-wide">Expected closing date</span>
						<div class="flex items-center gap-2">
							<span class="text-sm">{deal.closing}</span>
							@if (deal.past) {
								<span data-slot="badge" data-variant="destructive" class={badge('destructive')}>Past</span>
							}
						</div>
					</div>
					@if (deal.amount) {
						<div class="flex flex-col mr-10">
							<span class="text-xs text-muted-foreground tracking-wide">Budget</span>
							<span class="text-sm">{deal.amount}</span>
						</div>
					}
					@if (deal.categories) {
						<div class="flex flex-col mr-10">
							<span class="text-xs text-muted-foreground tracking-wide">Categories</span>
							<span class="text-sm">{deal.categories}</span>
						</div>
					}
					<div class="flex flex-col mr-10">
						<span class="text-xs text-muted-foreground tracking-wide">Stage</span>
						<span class="text-sm">{deal.stage}</span>
					</div>
				</div>
			</div>
		}
	</div>
}

export function DealOpening({ id, card }: { id: number; card: DealCard | null }) @{
	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={tell}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(DEAL_CONTENT)} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && tell(event)}>
			<div style="display: contents;" data-deal={String(id)}>
				<DealHeading card={card} />
			</div>
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={tell}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
	</div>
}

export function NewDealOpening() @{
	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={tell}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(FORM_CONTENT)} aria-labelledby="deal-opening-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && tell(event)}>
			<h2 id="deal-opening-title" data-slot="dialog-title" class="text-xl font-semibold">Create Deal</h2>
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={tell}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
	</div>
}

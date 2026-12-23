import { lucide } from '@markless/ui';
import type { Fact } from '../server/pages/sessions.ts';

/** Who a visitor is: when they came, from where, with what. */
export function SessionFacts({ facts }: { facts: readonly Fact[] }) @{
	<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:repeat(auto-fit, minmax(200px, 1fr))">
		@for (const fact of facts; key fact.key) {
			<div class="flex flex-col gap-2" style="min-width:0">
				<span class="text-sm font-bold">{fact.label}</span>
				<div class="flex flex-row items-center gap-[var(--zen-gap)]">
					<span class="inline-flex items-center justify-center shrink-0">
						<img src={fact.icon || undefined} alt="" class={fact.icon.includes('/country/') ? '' : 'grid-icon'} hidden={!fact.icon} />
						<FactGlyph name={fact.glyph} />
					</span>
					<a class="text-sm truncate grid-text" style="overflow-wrap:anywhere" title={fact.title || undefined} href={fact.href || undefined} target={fact.href ? '_blank' : undefined} rel="noreferrer noopener">{fact.text}</a>
				</div>
			</div>
		}
	</div>
}

function FactGlyph({ name }: { name: string }) @{
	<span class="inline-flex" hidden={!name}>
		@switch (name) {
			@case 'key': { <lucide.keyround class="w-4 h-4" /> }
			@case 'calendar': { <lucide.calendar class="w-4 h-4" /> }
			@case 'share': { <lucide.share2 class="w-4 h-4" /> }
			@case 'earth': { <lucide.earth class="w-4 h-4" /> }
			@case 'pin': { <lucide.mappin class="w-4 h-4" /> }
			@case 'landmark': { <lucide.landmark class="w-4 h-4" /> }
			@case 'window': { <lucide.appwindow class="w-4 h-4" /> }
			@case 'cpu': { <lucide.cpu class="w-4 h-4" /> }
			@case 'laptop': { <lucide.laptop class="w-4 h-4" /> }
			@case 'network': { <lucide.network class="w-4 h-4" /> }
			@default: { <span></span> }
		}
	</span>
}

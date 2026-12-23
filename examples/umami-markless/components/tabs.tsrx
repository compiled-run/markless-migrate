import { tabs } from '@markless/ui';
import { tab } from '../lib/ui.ts';

/** The row of a page's tabs. What a tab holds is drawn by the page, which asks for it when it is opened. */
export function TabRow({ items, value, label, onChange }: { items: readonly { readonly id: string; readonly label: string }[]; value: string; label: string; onChange: (id: string) => void }) @{
	<tabs.root value={value} onChange={(next: string) => onChange(next)}>
		<tabs.list class="tab-line relative flex items-center gap-6 border-b border-edge" aria-label={label}>
			@for (const one of items; key one.id) {
				<tabs.trigger value={one.id} class={tab}>{one.label}</tabs.trigger>
			}
		</tabs.list>
	</tabs.root>
}

import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { HeaderView } from '../../server/pages/overview.ts';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';

/** The site's name, how many are on it now (asked again every minute), and the way to its settings. */
export function WebsiteHeader({ header, actions = true, linked = true }: { header: HeaderView; actions?: boolean; linked?: boolean }) @{
	let now = state<number | null>(null);
	const active = computed(() => now ?? header.active);
	const words = computed(() => `${active} ${t('label.online')}`);
	<div class="border-b border-edge py-6 mb-6 grid cols" style="--cols:1fr;--cols-md:1fr 1fr" attach={() => {
		const timer = setInterval(async () => {
			if (!document.hidden) now = (await api.get(`/websites/${header.id}/active`))?.visitors ?? 0;
		}, 60000);
		return () => clearInterval(timer);
	}}>
		<div class="flex flex-col gap-2">
			<div class="flex flex-row items-center gap-3">
				@if (header.icon) {
					<span class="inline-flex items-center justify-center shrink-0"><img src={header.icon} width="20" height="20" alt="" class="w-5 h-5 text-fg-muted" /></span>
				}
				@if (linked) {
					<a href={header.href} class={button('quiet')}><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{header.name}</h2></a>
				} @else {
					<h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{header.name}</h2>
				}
			</div>
		</div>
		<div class="flex flex-row justify-end items-center">
			<div class="flex flex-row flex-wrap items-center gap-6">
				@if (active > 0) {
					<a href={actions ? header.live : undefined} class="text-sm font-medium">{words}</a>
				}
				@if (actions) {
					<a href={header.edit} class={button()}><span class="flex flex-row items-center gap-2"><lucide.squarepen class="w-4 h-4" />{t('label.edit')}</span></a>
				}
			</div>
		</div>
	</div>
}

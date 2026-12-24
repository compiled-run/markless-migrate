import { computed } from '@markless/core';
import { lucide } from '@markless/ui';
import type { BoardEditView } from '../../server/pages/boards.ts';
import { t } from '../../lib/i18n.ts';
import { card } from '../../lib/ui.ts';
import { SimpleShares } from '../settings/simple-shares.tsrx';
import { BoardForm } from './board-form.tsrx';

/** A board's own settings and its share links. */
export function BoardSettings({ view }: { view: BoardEditView }) @{
	const id = computed(() => view.form.id);
	const from = computed(() => view.form.from);
	const home = computed(() => view.form.home);
	<div class="flex flex-col" style="margin:8px auto;width:100%;max-width:800px">
		<div class="flex flex-row" style="margin-top:24px"><a href={view.home} class="text-sm flex flex-row items-center gap-2"><lucide.arrowleft class="w-4 h-4" />Board</a></div>
		<div class="border-b border-edge py-6 mb-6 grid cols" style="--cols:1fr;--cols-md:1fr 1fr">
			<div class="flex flex-col gap-2">
				<div class="flex flex-row items-center gap-3"><span class="inline-flex text-fg-muted"><lucide.layoutdashboard class="w-5 h-5" /></span><h2 class="font-semibold tracking-tight text-lg md:text-2xl lg:text-3xl">{view.form.name || t('label.untitled')}</h2></div>
				<span class="text-sm text-fg-muted truncate" style="max-width:600px" title={view.form.description} hidden={!view.form.description}>{view.form.description}</span>
			</div>
		</div>
		<div class="flex flex-col gap-6">
			<div class={card}><BoardForm mode="edit" form={view.form} id={id} from={from} home={home} /></div>
			<div class={card}><SimpleShares path={`/boards/${view.form.id}/shares`} shares={view.shares} /></div>
		</div>
	</div>
}

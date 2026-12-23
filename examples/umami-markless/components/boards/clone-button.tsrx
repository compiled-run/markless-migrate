import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { BoardForm as Form } from '../../server/pages/boards.ts';
import { button } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { BoardForm } from './board-form.tsrx';

/** Makes a copy of a board and opens its designer. */
export function CloneButton({ form }: { form: Form }) @{
	let open = state(false);
	const id = computed(() => form.id);
	const from = computed(() => form.from);
	const home = computed(() => form.home);
	<div>
		<button type="button" class={button()} onClick={() => (open = true)}><lucide.copy class="w-4 h-4" />Clone</button>
		<Dialog title="Clone board" width="600px" open={open} onChange={(next: boolean) => (open = next)}>
			<BoardForm mode="clone" form={form} id={id} from={from} home={home} open={open} onClose={() => (open = false)} />
		</Dialog>
	</div>
}

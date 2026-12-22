// acrm/contacts/ContactMergeButton.tsx: "Merge with another contact", opening the merge dialog
// (components/contacts/merge-dialog-body.tsrx), mounted while open.
import { state } from '@markless/core';
import { MergeIcon } from '../icons/merge.tsrx';
import { MergeDialogBody, type MergeLoser } from './merge-dialog-body.tsrx';
import { button } from '../../lib/ui.ts';

export function MergeButton({ loser }: { loser: MergeLoser }) @{
	let open = state(false);

	<span style="display: contents;" data-merge-dialog="" onMergeclose={() => (open = false)}>
		<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-6 cursor-pointer')} onClick={() => (open = true)}>
			<MergeIcon cls="w-4 h-4" />
			Merge with another contact
		</button>
		@if (open) {
			<MergeDialogBody loser={loser} />
		}
	</span>
}

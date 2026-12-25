// admin/form.tsx: SaveButton: "Save" of a form that waits for the server. While it does, the button is disabled and its icon turns.
import { LoaderIcon } from './icons/loader.tsrx';
import { SaveIcon } from './icons/save.tsrx';
import { button } from '../lib/ui.ts';

export function SaveButton({ saving, label, cls }: { saving: boolean; label: string; cls?: string }) @{
	<button type="submit" tabindex="0" data-slot="button" class={button('default', 'default', [saving ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer', cls])} disabled={saving} data-disabled={saving ? '' : undefined}>
		@if (saving) {
			<LoaderIcon cls="mr-2 h-4 w-4 animate-spin" />
		} @else {
			<SaveIcon cls="h-4 w-4" />
		}
		{label}
	</button>
}

// components/ui/input-group.tsx, InputGroupAddon, as every search in a popup has it: the magnifier before the field. A press on it
// goes to the field.
import { SearchIcon } from './icons/search.tsrx';
import { command } from '../lib/ui.ts';

export function FieldMark() @{
	<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon} onClick={(event: MouseEvent) => (event.target as Element).closest('[data-slot="input-group"]')?.querySelector('input')?.focus()}>
		<SearchIcon cls="size-4 shrink-0 opacity-50" />
	</div>
}

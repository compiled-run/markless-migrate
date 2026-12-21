// One deal stage in the settings' "Pipeline Statuses": a button that is solid while the stage counts as pipeline, with
// the value in a hidden input `dealPipelineStatuses` while it does.
import { state } from '@markless/core';
import { button } from '../../lib/ui.ts';

export function PipelineToggle({ value, label, initial }: { value: string; label: string; initial: boolean }) @{
	let on = state(initial);

	<span style="display: contents;">
		<button type="button" tabindex="0" data-slot="button" class={button(on ? 'default' : 'outline', 'sm')} onClick={() => (on = !on)}>{label}</button>
		<input type="hidden" name={on ? 'dealPipelineStatuses' : 'dealPipelineStatuses-off'} value={value} />
	</span>
}

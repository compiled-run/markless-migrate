// The deals board's filter for someone who may not list the users (acrm/deals/OnlyMineInput.tsx): a switch that sends
// `filterset` {key: 'sales_id', value: their own id, or nothing}.
import { label, switchRoot, switchThumb } from '../../lib/ui.ts';

export function OnlyMine({ on, me }: { on: boolean; me: number }) @{
	const toggle = (event: Event) => {
		const field = (event.target as HTMLElement).closest('[data-me]') as HTMLElement;
		const checked = field.querySelector('[role="switch"]')!.getAttribute('aria-checked') === 'true';
		// Turned at once; the server's page draws it so too.
		for (const part of field.querySelectorAll('[role="switch"], [data-slot="switch-thumb"]')) {
			part.toggleAttribute('data-checked', !checked);
			part.toggleAttribute('data-unchecked', checked);
		}
		field.querySelector('[role="switch"]')!.setAttribute('aria-checked', String(!checked));
		field.dispatchEvent(new CustomEvent('filterset', { bubbles: true, detail: { key: 'sales_id', value: checked ? undefined : Number(field.dataset.me) } }));
	};

	<div class="mt-auto pb-2.25" data-me={String(me)}>
		<div class="flex items-center space-x-2">
			<span id="only-mine" data-checked={on ? '' : undefined} data-unchecked={on ? undefined : ''} role="switch" tabindex="0" aria-checked={on ? 'true' : 'false'} aria-labelledby="only-mine-label" data-slot="switch" data-size="default" class={switchRoot()} onClick={toggle}>
				<span data-checked={on ? '' : undefined} data-unchecked={on ? undefined : ''} data-slot="switch-thumb" class={switchThumb}></span>
			</span>
			<input tabindex="-1" aria-hidden="true" type="checkbox" checked={on} style="clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;" />
			<label data-slot="label" class={label()} id="only-mine-label" onClick={toggle}>Only deals I manage</label>
		</div>
	</div>
}

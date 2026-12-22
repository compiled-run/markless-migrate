import { element, state } from '@markless/core';
import { signOut, whoAmI } from '../lib/api.ts';
import { openPanel } from '../lib/panel.ts';
import { ghostButton, panelClass } from '../lib/ui.ts';
import { visitor } from '../lib/visitor.tsrx';
import { LoginForm } from './login-form.tsrx';

/** The top right corner: "Log in" or the visitor's name, and the panel under it. The panel is outside the underlined corner. */
export function Account() @{
	const me = visitor();
	// 'closed' while the panel's way out plays, then 'gone'.
	let panel = state<'gone' | 'open' | 'closed'>('gone');
	const trigger = element<HTMLButtonElement>();

	<div attach={() => void whoAmI().then((now) => me.status === 'unknown' && me.learn(now))}>
		<div class="absolute right-2 top-2 flex justify-end pt-2 font-sans text-sm hover:underline sm:relative sm:right-0 sm:top-0">
			<button
				el={trigger}
				type="button"
				class="flex flex-row items-center gap-1"
				aria-haspopup="dialog"
				aria-expanded={panel === 'open' ? 'true' : 'false'}
				data-state={panel === 'open' ? 'open' : 'closed'}
				onClick={() => (panel = panel === 'open' ? 'closed' : me.status === 'unknown' ? 'gone' : 'open')}
			>
				<span class="min-h-[20px]">{me.status === 'guest' ? 'Log in ' : me.name}</span>
				<svg viewBox="0 0 10 6" class="h-[6px] w-[10px]"><polygon points="0,0 5,6 10,0"></polygon></svg>
			</button>
		</div>
		@if (panel !== 'gone') {
			<div class="fixed left-0 top-0 z-50 font-[Arial,sans-serif]" attach={(wrapper) => openPanel(wrapper, trigger, () => (panel = 'closed'))}>
				<div
					role="dialog"
					data-side="bottom"
					data-align="center"
					data-state={panel === 'open' ? 'open' : 'closed'}
					tabindex="-1"
					style="transform-origin: 50% 0"
					class={me.status === 'member' ? 'flex w-32 flex-col items-center ' + panelClass : 'w-72 ' + panelClass}
					onAnimationEnd={() => {
						if (panel === 'closed') panel = 'gone';
					}}
				>
					@if (me.status === 'member') {
						<form
							method="post"
							action="/api/sign-out"
							onSubmit={async (event) => {
								event.preventDefault();
								me.learn(await signOut());
								panel = 'closed';
							}}
						>
							<button type="submit" class={ghostButton}>Sign Out</button>
						</form>
					} @else {
						<div>
							<span class="text-sm font-semibold text-accent1">Log in</span>
							<LoginForm onEntered={() => (panel = 'closed')} />
						</div>
					}
				</div>
			</div>
		}
	</div>
}

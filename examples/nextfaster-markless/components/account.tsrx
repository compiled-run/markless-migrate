import { element, state } from '@markless/core';
import { onVisitor, signOut } from '../lib/api.ts';
import { openPanel } from '../lib/panel.ts';
import { ghostButton, panelClass } from '../lib/ui.ts';
import { visitor } from '../lib/visitor.tsrx';
import { LoginForm } from './login-form.tsrx';

/**
 * The top right corner: "Log in" or the visitor's name, and the panel under it, which is outside the underlined corner.
 *
 * The two panels are one flat @if, not an @if (member) inside an @if (open): in a component, a child's callback two @ifs deep
 * is dead (nextfaster-LOG, finding 7).
 */
export function Account() @{
	const me = visitor();
	// 'closed' while the panel's way out plays, then 'gone'. Signing in or out takes the panel away at once.
	let panel = state<'gone' | 'open' | 'closed'>('gone');
	const trigger = element<HTMLButtonElement>();

	<div attach={() => onVisitor((now) => me.learn(now))}>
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
		@if (panel !== 'gone' && me.status === 'member') {
			<div class="fixed left-0 top-0 z-50 font-[Arial,sans-serif]" attach={(wrapper) => openPanel(wrapper, trigger, () => (panel = 'closed'))}>
				<div
					role="dialog"
					data-side="bottom"
					data-align="center"
					data-state={panel}
					tabindex="-1"
					style="transform-origin: 50% 0"
					class={'flex w-32 flex-col items-center ' + panelClass}
					onAnimationEnd={() => panel === 'closed' && (panel = 'gone')}
				>
					<form
						method="post"
						action="/api/sign-out"
						onSubmit={async (event) => {
							event.preventDefault();
							await signOut();
							panel = 'gone';
						}}
					>
						<button type="submit" class={ghostButton}>Sign Out</button>
					</form>
				</div>
			</div>
		} @else if (panel !== 'gone') {
			<div class="fixed left-0 top-0 z-50 font-[Arial,sans-serif]" attach={(wrapper) => openPanel(wrapper, trigger, () => (panel = 'closed'))}>
				<div
					role="dialog"
					data-side="bottom"
					data-align="center"
					data-state={panel}
					tabindex="-1"
					style="transform-origin: 50% 0"
					class={'w-72 ' + panelClass}
					onAnimationEnd={() => panel === 'closed' && (panel = 'gone')}
				>
					<span class="text-sm font-semibold text-accent1">Log in</span>
					<LoginForm onEntered={() => (panel = 'gone')} />
				</div>
			</div>
		}
	</div>
}

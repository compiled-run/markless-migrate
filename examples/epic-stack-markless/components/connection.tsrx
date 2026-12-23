import { state } from '@markless/core';
import sprite from '../assets/sprite.svg?url';
import { send, spinLater } from '../lib/forms.ts';
import { focusFromPress, hoverSoon, leaveHover, pressHover, showTooltip } from '../lib/tooltip.ts';
import { buttonClass } from '../lib/ui.ts';

// The original's shadcn TooltipContent (Radix, not portalled: it goes in after the trigger).
const wrapperStyle = 'position:fixed;left:0px;top:0px;min-width:max-content;z-index:50;--radix-popper-available-width:1280px;--radix-popper-anchor-width:38px;--radix-popper-anchor-height:36px';
const contentClass =
	'bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 overflow-hidden rounded-md border px-3 py-1.5 text-sm shadow-md';
const contentStyle =
	'--radix-tooltip-content-transform-origin:var(--radix-popper-transform-origin);--radix-tooltip-content-available-width:var(--radix-popper-available-width);--radix-tooltip-content-available-height:var(--radix-popper-available-height);--radix-tooltip-trigger-width:var(--radix-popper-anchor-width);--radix-tooltip-trigger-height:var(--radix-popper-anchor-height)';
const hiddenStyle = 'position:absolute;border:0px;width:1px;height:1px;padding:0px;margin:-1px;overflow:hidden;clip:rect(0px, 0px, 0px, 0px);white-space:nowrap;overflow-wrap:normal';

type Tip = 'gone' | 'closed' | 'delayed-open' | 'instant-open';

/**
 * The original's Connection (app/routes/settings/profile/connections.tsx) where the account can be disconnected. Two components, as
 * an `@if` on a prop cannot hold the tooltip's own `@if`.
 */
export function Connection({ id, link, displayName, since }: {
	readonly id: string;
	readonly link: string | null;
	readonly displayName: string;
	readonly since: string;
}) @{
	// 'closed' while the exit animation runs, then 'gone'.
	let tip = state<Tip>('gone');
	let pending = state(false);

	<div class="flex justify-between gap-2">
		<span class="inline-flex items-center gap-1.5">
			<svg class="size-[1em] inline self-center">
				<use href={`${sprite}#github-logo`} />
			</svg>
			<span>
				<a href={link ?? undefined} class={link ? 'underline' : undefined}>{displayName}</a> ({since})
			</span>
		</span>
		<form
			method="post"
			action="/settings/profile/connections"
			onSubmit={async (event) => {
				event.preventDefault();
				const calledOff = spinLater(() => (pending = true));
				try {
					await send(event.target as HTMLFormElement, event.submitter, { fetcher: true });
				} finally {
					calledOff();
					pending = false;
				}
			}}
		>
			<input name="connectionId" value={id} type="hidden" />
			<button
				data-slot="tooltip-trigger"
				class={buttonClass('destructive', 'sm', 'flex justify-center gap-4')}
				name="intent"
				value="delete-connection"
				data-state={tip === 'gone' ? 'closed' : tip}
				aria-describedby={tip === 'gone' || tip === 'closed' ? undefined : 'connection-tooltip'}
				onPointerMove={(event) => hoverSoon(event, () => (tip = 'delayed-open'))}
				onPointerLeave={() => {
					leaveHover();
					if (tip !== 'gone') tip = 'closed';
				}}
				onFocus={() => {
					if (!focusFromPress()) tip = 'instant-open';
				}}
				onBlur={() => {
					if (tip !== 'gone') tip = 'closed';
				}}
				onPointerDown={() => {
					pressHover();
					if (tip !== 'gone') tip = 'closed';
				}}
			>
				<div>
					<svg class="size-[1em] inline self-center">
						<use href={`${sprite}#cross-1`} />
					</svg>
				</div>
				@if (pending) {
					<div role="status" class="inline-flex size-6 items-center justify-center">
						<svg class="size-[1em] inline self-center animate-spin">
							<title>loading</title>
							<use href={`${sprite}#update`} />
						</svg>
					</div>
				}
			</button>
			@if (tip !== 'gone') {
				<div
					data-radix-popper-content-wrapper=""
					style={wrapperStyle}
					attach={(wrapper) => showTooltip(wrapper, () => (tip = 'closed'))}
				>
					<div
						data-side="top"
						data-align="center"
						data-state={tip}
						data-slot="tooltip-content"
						class={contentClass}
						style={contentStyle}
						onAnimationEnd={() => {
							if (tip === 'closed') tip = 'gone';
						}}
					>
						Disconnect this account
						<span id="connection-tooltip" role="tooltip" style={hiddenStyle}>Disconnect this account</span>
					</div>
				</div>
			}
		</form>
	</div>
}

/** The same for the last way in: a button that says why it stays. */
export function LastConnection({ link, displayName, since }: {
	readonly link: string | null;
	readonly displayName: string;
	readonly since: string;
}) @{
	let tip = state<Tip>('gone');

	<div class="flex justify-between gap-2">
		<span class="inline-flex items-center gap-1.5">
			<svg class="size-[1em] inline self-center">
				<use href={`${sprite}#github-logo`} />
			</svg>
			<span>
				<a href={link ?? undefined} class={link ? 'underline' : undefined}>{displayName}</a> ({since})
			</span>
		</span>
		<button
			type="button"
			data-slot="tooltip-trigger"
			data-state={tip === 'gone' ? 'closed' : tip}
			aria-describedby={tip === 'gone' || tip === 'closed' ? undefined : 'connection-tooltip'}
			onPointerMove={(event) => hoverSoon(event, () => (tip = 'delayed-open'))}
			onPointerLeave={() => {
				leaveHover();
				if (tip !== 'gone') tip = 'closed';
			}}
			onFocus={() => {
				if (!focusFromPress()) tip = 'instant-open';
			}}
			onBlur={() => {
				if (tip !== 'gone') tip = 'closed';
			}}
			onPointerDown={() => pressHover()}
			onClick={() => (tip = 'instant-open')}
		>
			<svg class="size-[1em] inline self-center">
				<use href={`${sprite}#question-mark-circled`} />
			</svg>
		</button>
		@if (tip !== 'gone') {
			<div
				data-radix-popper-content-wrapper=""
				style={wrapperStyle}
				attach={(wrapper) => showTooltip(wrapper, () => (tip = 'closed'))}
			>
				<div
					data-side="top"
					data-align="center"
					data-state={tip}
					data-slot="tooltip-content"
					class={contentClass}
					style={contentStyle}
					onAnimationEnd={() => {
						if (tip === 'closed') tip = 'gone';
					}}
				>
					You cannot delete your last connection unless you have a password.
					<span id="connection-tooltip" role="tooltip" style={hiddenStyle}>You cannot delete your last connection unless you have a password.</span>
				</div>
			</div>
		}
	</div>
}

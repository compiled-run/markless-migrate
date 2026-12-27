import { state } from '@markless/core';
import { focusFromPress, hoverSoon, leaveHover, pressHover, showTooltip } from '../lib/tooltip.ts';

// The original's shadcn TooltipContent (Radix, not portalled: it goes in after the trigger, in the logo's list item).
const wrapperStyle = 'position:fixed;left:0px;top:0px;min-width:max-content;z-index:50;--radix-popper-available-width:1280px;--radix-popper-anchor-width:96px;--radix-popper-anchor-height:96px';
const contentClass =
	'bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 overflow-hidden rounded-md border px-3 py-1.5 text-sm shadow-md';
const contentStyle =
	'--radix-tooltip-content-transform-origin:var(--radix-popper-transform-origin);--radix-tooltip-content-available-width:var(--radix-popper-available-width);--radix-tooltip-content-available-height:var(--radix-popper-available-height);--radix-tooltip-trigger-width:var(--radix-popper-anchor-width);--radix-tooltip-trigger-height:var(--radix-popper-anchor-height)';
const hiddenStyle = 'position:absolute;border:0px;width:1px;height:1px;padding:0px;margin:-1px;overflow:hidden;clip:rect(0px, 0px, 0px, 0px);white-space:nowrap;overflow-wrap:normal';

/** One logo with its tooltip, each its own as in the original (a Radix Tooltip around every logo). */
export function Logo({ href, src, alt }: { readonly href: string; readonly src: string; readonly alt: string }) @{
	// 'closed' while the exit animation runs, then 'gone'.
	let tip = state<'gone' | 'closed' | 'delayed-open' | 'instant-open'>('gone');

	<>
		<a
			href={href}
			class="grid size-20 place-items-center rounded-2xl bg-violet-600/10 p-4 transition hover:-rotate-6 hover:bg-violet-600/15 sm:size-24 dark:bg-violet-200 dark:hover:bg-violet-100"
			data-state={tip === 'gone' ? 'closed' : tip}
			aria-describedby={tip === 'gone' || tip === 'closed' ? undefined : 'logo-tooltip'}
			data-slot="tooltip-trigger"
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
			<img src={src} alt="" />
		</a>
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
					{alt}
					<span id="logo-tooltip" role="tooltip" style={hiddenStyle}>{alt}</span>
				</div>
			</div>
		}
	</>
}

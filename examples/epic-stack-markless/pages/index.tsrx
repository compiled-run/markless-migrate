import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../components/layout.tsrx';
import { logos } from '../components/logos/logos.ts';
import { cn } from '../lib/ui.ts';
import { onAgain } from '../lib/again.ts';
import { load } from '../lib/load.ts';
import { answer } from '../lib/answer.ts';
import { cancelHover, hoverSoon, placeTooltip } from '../lib/tooltip.ts';

const columnClasses: Record<number, string> = { 1: 'xl:col-start-1', 2: 'xl:col-start-2', 3: 'xl:col-start-3', 4: 'xl:col-start-4', 5: 'xl:col-start-5' };
const rowClasses: Record<number, string> = { 1: 'xl:row-start-1', 2: 'xl:row-start-2', 3: 'xl:row-start-3', 4: 'xl:row-start-4', 5: 'xl:row-start-5', 6: 'xl:row-start-6' };
const items = logos.map((logo, i) => ({
	...logo,
	class: cn(columnClasses[logo.column], rowClasses[logo.row], 'animate-roll-reveal [animation-fill-mode:backwards]'),
	style: `animation-delay:${i * 0.07}s`,
}));

// The original's shadcn TooltipContent (Radix, not portalled: it goes in after the trigger, in the logo's list item).
const wrapperStyle = 'position:fixed;left:0px;top:0px;min-width:max-content;z-index:50;--radix-popper-available-width:1280px;--radix-popper-anchor-width:96px;--radix-popper-anchor-height:96px';
const contentClass =
	'bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 overflow-hidden rounded-md border px-3 py-1.5 text-sm shadow-md';
const contentStyle =
	'--radix-tooltip-content-transform-origin:var(--radix-popper-transform-origin);--radix-tooltip-content-available-width:var(--radix-popper-available-width);--radix-tooltip-content-available-height:var(--radix-popper-available-height);--radix-tooltip-trigger-width:var(--radix-popper-anchor-width);--radix-tooltip-trigger-height:var(--radix-popper-anchor-height)';
const hiddenStyle = 'position:absolute;border:0px;width:1px;height:1px;padding:0px;margin:-1px;overflow:hidden;clip:rect(0px, 0px, 0px, 0px);white-space:nowrap;overflow-wrap:normal';

/** The original's app/routes/_marketing/index.tsx. */
export default function Index({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('root', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);
	let tip = state('');
	let tipState = state<'closed' | 'delayed-open' | 'instant-open'>('closed');

	@try {
		<Layout root={page.root}>
				<main class="font-poppins grid h-full place-items-center" attach={() => onAgain(() => reloads++)}>
					<div class="grid place-items-center px-4 py-16 xl:grid-cols-2 xl:gap-24">
						<div class="flex max-w-md flex-col items-center text-center xl:order-2 xl:items-start xl:text-left">
							<a href="https://www.epicweb.dev/stack" class="animate-slide-top xl:animate-slide-left [animation-fill-mode:backwards] xl:[animation-delay:0.5s] xl:[animation-fill-mode:backwards]">
								<svg class="text-foreground size-20 xl:-mt-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 65 65">
									<path fill="currentColor" d="M39.445 25.555 37 17.163 65 0 47.821 28l-8.376-2.445Zm-13.89 0L28 17.163 0 0l17.179 28 8.376-2.445Zm13.89 13.89L37 47.837 65 65 47.821 37l-8.376 2.445Zm-13.89 0L28 47.837 0 65l17.179-28 8.376 2.445Z"></path>
								</svg>
							</a>
							<h1 data-heading="true" class="animate-slide-top text-foreground xl:animate-slide-left mt-8 text-4xl font-medium [animation-delay:0.3s] [animation-fill-mode:backwards] md:text-5xl xl:mt-4 xl:text-6xl xl:[animation-delay:0.8s] xl:[animation-fill-mode:backwards]">
								<a href="https://www.epicweb.dev/stack">The Epic Stack</a>
							</h1>
							<p data-paragraph="true" class="animate-slide-top text-muted-foreground xl:animate-slide-left mt-6 text-xl/7 [animation-delay:0.8s] [animation-fill-mode:backwards] xl:mt-8 xl:text-xl/6 xl:leading-10 xl:[animation-delay:1s] xl:[animation-fill-mode:backwards]">
								{'Check the '}
								<a class="underline hover:no-underline" href="https://github.com/epicweb-dev/epic-stack/blob/main/docs/getting-started.md">Getting Started guide</a>
								{' file for how to get your project off the ground!'}
							</p>
						</div>
						<ul class="mt-16 flex max-w-3xl flex-wrap justify-center gap-2 sm:gap-4 xl:mt-0 xl:grid xl:grid-flow-col xl:grid-cols-5 xl:grid-rows-6">
							@for (const logo of items; key logo.href) {
								<li class={logo.class} style={logo.style}>
									<a
										href={logo.href}
										class="grid size-20 place-items-center rounded-2xl bg-violet-600/10 p-4 transition hover:-rotate-6 hover:bg-violet-600/15 sm:size-24 dark:bg-violet-200 dark:hover:bg-violet-100"
										data-state={tip === logo.href ? tipState : 'closed'}
										aria-describedby={tip === logo.href ? 'logo-tooltip' : undefined}
										data-slot="tooltip-trigger"
										onPointerEnter={() =>
											hoverSoon(() => {
												tip = logo.href;
												tipState = 'delayed-open';
											})}
										onPointerLeave={() => {
											cancelHover();
											tip = '';
											tipState = 'closed';
										}}
										onFocus={() => {
											tip = logo.href;
											tipState = 'instant-open';
										}}
										onBlur={() => {
											tip = '';
											tipState = 'closed';
										}}
										onKeyDown={(event) => {
											if (event.key === 'Escape') {
												tip = '';
												tipState = 'closed';
											}
										}}
										onPointerDown={() => {
											cancelHover();
											tip = '';
											tipState = 'closed';
										}}
									>
										<img src={logo.src} alt="" />
									</a>
									@if (tip === logo.href) {
										<div data-radix-popper-content-wrapper="" style={wrapperStyle} attach={placeTooltip(logo.href)}>
											<div data-side="top" data-align="center" data-state={tipState} data-slot="tooltip-content" class={contentClass} style={contentStyle}>
												{logo.alt}
												<span id="logo-tooltip" role="tooltip" style={hiddenStyle}>{logo.alt}</span>
											</div>
										</div>
									}
								</li>
							}
						</ul>
					</div>
				</main>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}

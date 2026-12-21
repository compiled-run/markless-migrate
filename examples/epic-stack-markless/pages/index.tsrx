import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../components/layout.tsrx';
import { logos } from '../components/logos/logos.ts';
import { cn } from '../lib/ui.ts';
import { pageData } from '../server/page-data.ts';
import { rootOnly } from '../server/loaders.ts';
import { answer } from '../lib/answer.ts';
import { cancelHover, hoverSoon, placeTooltip } from '../lib/tooltip.ts';

const columnClasses: Record<number, string> = { 1: 'xl:col-start-1', 2: 'xl:col-start-2', 3: 'xl:col-start-3', 4: 'xl:col-start-4', 5: 'xl:col-start-5' };
const rowClasses: Record<number, string> = { 1: 'xl:row-start-1', 2: 'xl:row-start-2', 3: 'xl:row-start-3', 4: 'xl:row-start-4', 5: 'xl:row-start-5', 6: 'xl:row-start-6' };
const items = logos.map((logo, i) => ({
	...logo,
	class: cn(columnClasses[logo.column], rowClasses[logo.row], 'animate-roll-reveal [animation-fill-mode:backwards]'),
	style: `animation-delay:${i * 0.07}s`,
}));

/** The original's app/routes/_marketing/index.tsx. */
export default function Index({ url, http }: PageProps) @{
	const page = computed(async () => pageData(rootOnly, url));
	if (page.status !== 200 || page.cookies.length) answer(http.response, page);
	let tip = state('');
	let tipState = state<'closed' | 'delayed-open' | 'instant-open'>('closed');

	@try {
		<Layout root={page.root}>
				<main class="font-poppins grid h-full place-items-center">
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

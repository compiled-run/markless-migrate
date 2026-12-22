import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../components/layout.tsrx';
import { LogoList } from '../components/logo-list.tsrx';
import { onAgain } from '../lib/again.ts';
import { load } from '../lib/load.ts';
import { answer } from '../lib/answer.ts';

/** The original's app/routes/_marketing/index.tsx. */
export default function Index({ url, http }: PageProps) @{
	let reloads = state(0);
	const page = computed(async () => {
		reloads;
		return load('root', url);
	});
	if (page.status !== 200 || page.cookies.length) answer(http, page);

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
						<LogoList />
					</div>
				</main>
		</Layout>
	} @catch (error) {
		<p>{error.message}</p>
	}
}

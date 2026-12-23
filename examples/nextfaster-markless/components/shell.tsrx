import type { Children } from '@markless/core';
import { quickLinks } from '../lib/ahead.ts';
import { visitor } from '../lib/visitor.tsrx';
import { welcome } from '../lib/welcome.ts';
import { Account } from './account.tsrx';
import { Search } from './search.tsrx';

/** The original's root layout: the header, the page, the footer and the welcome toast. */
export function Shell({ path, words, children }: { readonly path: string; readonly words: string | null; readonly children?: Children }) @{
	const me = visitor();

	<>
		<div attach={(shell) => quickLinks(shell)}>
			<header class="fixed top-0 z-10 flex h-[90px] w-[100vw] flex-grow items-center justify-between border-b-2 border-accent2 bg-background p-2 pb-[4px] pt-2 sm:h-[70px] sm:flex-row sm:gap-4 sm:p-4 sm:pb-[4px] sm:pt-0">
				<div class="flex flex-grow flex-col">
					<Account />
					<div class="flex w-full flex-col items-start justify-center sm:w-auto sm:flex-row sm:items-center sm:gap-2">
						<a href="/" class="text-4xl font-bold text-accent1">NextFaster</a>
						<div class="items flex w-full flex-row items-center justify-between gap-4">
							<div class="mx-0 flex-grow sm:mx-auto sm:flex-grow-0">
								<Search path={path} words={words} />
							</div>
							<div class="flex flex-row justify-between space-x-4">
								<div class="relative">
									<a href="/order" class="text-lg text-accent1 hover:underline">ORDER</a>
									<div data-cart-count class={me.count > 0 ? 'absolute -right-3 -top-1 rounded-full bg-accent2 px-1 text-xs text-accent1' : 'hidden'}>{me.count}</div>
								</div>
								<a href="/order-history" class="hidden text-lg text-accent1 hover:underline md:block">ORDER HISTORY</a>
								<a href="/order-history" aria-label="Order History" class="block text-lg text-accent1 hover:underline md:hidden">
									<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="12" y2="12"></line><line x1="4" x2="20" y1="6" y2="6"></line><line x1="4" x2="20" y1="18" y2="18"></line></svg>
								</a>
							</div>
						</div>
					</div>
				</div>
			</header>
			<div class="pt-[85px] sm:pt-[70px]">{children}</div>
		</div>
		<footer class="fixed bottom-0 flex h-12 w-screen flex-col items-center justify-between space-y-2 border-t border-gray-400 bg-background px-4 font-sans text-[11px] sm:h-6 sm:flex-row sm:space-y-0">
			<div class="flex flex-wrap justify-center space-x-2 pt-2 sm:justify-start">
				<span class="hover:bg-accent2 hover:underline">Home</span>
				<span>|</span>
				<span class="hover:bg-accent2 hover:underline">FAQ</span>
				<span>|</span>
				<span class="hover:bg-accent2 hover:underline">Returns</span>
				<span>|</span>
				<span class="hover:bg-accent2 hover:underline">Careers</span>
				<span>|</span>
				<span class="hover:bg-accent2 hover:underline">Contact</span>
			</div>
			<div class="text-center sm:text-right">
				{'By using this website, you agree to check out the '}
				<a href="https://github.com/ethanniser/NextFaster" class="font-bold text-accent1 hover:underline" target="_blank">Source Code</a>
			</div>
		</footer>
		<section aria-label="Notifications alt+T" tabindex="-1" attach={(place) => welcome(place)}></section>
	</>
}

// acrm/layout/MobileHeader.tsx: the fixed top bar of a mobile page, what the page puts in it, then the search button
// (an icon here: a phone has no Cmd+K).
import type { Children } from '@markless/core';
import { GlobalSearch } from '../global-search.tsrx';

export function MobileHeader({ children }: { children?: Children }) @{
	<header class="fixed top-0 left-0 right-0 z-10 bg-secondary h-14 px-4 w-full flex justify-between items-center">
		{children}
		<GlobalSearch icon={true} />
	</header>
}

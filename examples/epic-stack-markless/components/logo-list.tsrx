import { Logo } from './logo.tsrx';
import { logos } from './logos/logos.ts';
import { cn } from '../lib/ui.ts';

const columnClasses: Record<number, string> = { 1: 'xl:col-start-1', 2: 'xl:col-start-2', 3: 'xl:col-start-3', 4: 'xl:col-start-4', 5: 'xl:col-start-5' };
const rowClasses: Record<number, string> = { 1: 'xl:row-start-1', 2: 'xl:row-start-2', 3: 'xl:row-start-3', 4: 'xl:row-start-4', 5: 'xl:row-start-5', 6: 'xl:row-start-6' };
const items = logos.map((logo, i) => ({
	...logo,
	class: cn(columnClasses[logo.column], rowClasses[logo.row], 'animate-roll-reveal [animation-fill-mode:backwards]'),
	style: `animation-delay:${i * 0.07}s`,
}));

/** The logos of the original's home page (app/routes/_marketing/index.tsx). */
export function LogoList() @{
	<ul class="mt-16 flex max-w-3xl flex-wrap justify-center gap-2 sm:gap-4 xl:mt-0 xl:grid xl:grid-flow-col xl:grid-cols-5 xl:grid-rows-6">
		@for (const logo of items; key logo.href) {
			<li class={logo.class} style={logo.style}>
				<Logo href={logo.href} src={logo.src} alt={logo.alt} />
			</li>
		}
	</ul>
}

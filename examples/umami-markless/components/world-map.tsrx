import type { Country } from '../server/pages/overview.ts';
import { worldMap } from '../lib/map.ts';

/** Where the visitors are: one picture of the world, each country as blue as its share. */
export function WorldMap({ countries }: { countries: readonly Country[] }) @{
	<div class="world flex flex-col" style="margin:auto 0;overflow:hidden">
		<svg viewBox="0 0 800 600" attach={worldMap} role="img" aria-label="World">
			<rect width="800" height="600" fill="transparent"></rect>
			<g data-land transform="translate(80 153.35) scale(0.8)">
				@for (const country of countries; key country.id) {
					<use href={`/world.svg#${country.id}`} data-code={country.code} data-count={country.count} class={country.share < 0 ? 'land' : 'land land-seen'} style={`--share:${country.share}`}></use>
				}
			</g>
		</svg>
	</div>
}

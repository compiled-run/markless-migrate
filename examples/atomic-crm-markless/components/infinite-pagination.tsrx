// misc/InfinitePagination.tsx at rest: the element under an infinite list that the original watches to load the next
// page, holding an empty item (`&nbsp;`). `more` says whether there is a next page; when this element comes into view
// it sends `loadmore` (lib/behaviors.ts), and the list grows by navigating.
import { loadMore } from '../lib/behaviors.ts';

const ITEM = 'group/item flex w-full flex-wrap items-center rounded-md border text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-muted border-transparent gap-3.5 px-4 py-3.5';

export function InfinitePagination({ more }: { more: boolean }) @{
	<div class="py-2 text-center" data-more={more ? 'true' : undefined} attach={loadMore}>
		<div data-slot="item" data-variant="default" data-size="default" class={ITEM}>
			<div data-slot="item-content" class="flex flex-1 flex-col gap-1 group-data-[size=xs]/item:gap-0 [&+[data-slot=item-content]]:flex-none">
				<div data-slot="item-title" class="w-fit items-center gap-2 text-sm leading-snug font-medium underline-offset-4 line-clamp-1">{'\u00a0'}</div>
			</div>
		</div>
	</div>
}

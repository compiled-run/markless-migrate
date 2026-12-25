// /deals: the board (components/deals/page.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealsPage } from '../../components/deals/page.tsrx';

export default function Deals({ url }: PageProps) @{
	// Not handed on as `url.search`: a page whose address goes to a component is loaded whole for each search and filter.
	const search = computed(() => url.search);

	<DealsPage path={url.pathname} search={search} />
}

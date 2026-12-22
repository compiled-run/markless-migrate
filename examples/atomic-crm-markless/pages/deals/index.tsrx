// /deals: the board (components/deals/page.tsrx).
import type { PageProps } from '@markless/router';
import { DealsPage } from '../../components/deals/page.tsrx';

export default function Deals({ url }: PageProps) @{
	<DealsPage path={url.pathname} search={url.search} />
}

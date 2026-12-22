// /deals/:id/show: the board with the deal open over it (components/deals/page.tsrx).
import type { PageProps } from '@markless/router';
import { DealsPage } from '../../../components/deals/page.tsrx';

export default function DealsShow({ url }: PageProps) @{
	<DealsPage path={url.pathname} search={url.search} />
}

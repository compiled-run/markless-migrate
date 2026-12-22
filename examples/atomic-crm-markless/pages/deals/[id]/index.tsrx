// /deals/:id: the board with the deal's form open over it (components/deals/page.tsrx).
import type { PageProps } from '@markless/router';
import { DealsPage } from '../../../components/deals/page.tsrx';

export default function DealsEdit({ url }: PageProps) @{
	<DealsPage path={url.pathname} search={url.search} />
}

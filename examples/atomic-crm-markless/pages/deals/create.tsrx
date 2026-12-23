// /deals/create: the board with a new deal open over it (components/deals/page.tsrx).
import type { PageProps } from '@markless/router';
import { DealCreate } from '../../components/deals/deal-create.tsrx';
import { DealsPage } from '../../components/deals/page.tsrx';

export default function DealsCreate({ url }: PageProps) @{
	<DealsPage path={url.pathname} search={url.search}>
		<DealCreate />
	</DealsPage>
}

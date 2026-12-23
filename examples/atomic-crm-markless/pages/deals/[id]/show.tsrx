// /deals/:id/show: the board with the deal open over it (components/deals/page.tsrx).
import type { PageProps } from '@markless/router';
import { DealShow } from '../../../components/deals/deal-show.tsrx';
import { DealsPage } from '../../../components/deals/page.tsrx';

export default function DealsShow({ url, params }: PageProps<{ id: string }>) @{
	<DealsPage path={url.pathname} search={url.search}>
		<DealShow dealId={params.id} />
	</DealsPage>
}

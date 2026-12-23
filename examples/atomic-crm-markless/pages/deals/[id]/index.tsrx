// /deals/:id: the board with the deal's form open over it (components/deals/page.tsrx).
import type { PageProps } from '@markless/router';
import { DealEdit } from '../../../components/deals/deal-edit.tsrx';
import { DealsPage } from '../../../components/deals/page.tsrx';

export default function DealsEdit({ url, params }: PageProps<{ id: string }>) @{
	<DealsPage path={url.pathname} search={url.search}>
		<DealEdit dealId={params.id} />
	</DealsPage>
}

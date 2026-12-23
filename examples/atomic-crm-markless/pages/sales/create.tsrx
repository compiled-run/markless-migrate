// /sales/create: acrm/sales/SalesCreate.tsx (administrators): the user is created and invited by email.
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { Layout } from '../../components/layout.tsrx';
import { SalesForm } from '../../components/sales-form.tsrx';
import { salesCreate, type HttpError } from '../../lib/data.ts';
import { notify } from '../../lib/notify.ts';
import { notifySalesError } from '../../lib/my-profile.ts';
import { listAddress } from '../../lib/list-memory.ts';
import { me } from '../../server/pages.ts';

export default function SalesCreate({ url }: PageProps) @{
	const page = computed(async () => ({ me: await me() }));
	const save = async (event: Event) => {
		try {
			await salesCreate((event as CustomEvent<Record<string, unknown>>).detail);
			notify('resources.sales.create.success');
			await navigate(listAddress('/sales'));
		} catch (error) {
			notifySalesError(error, (error as HttpError).message || 'resources.sales.create.error');
		}
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div onSalessave={save}>
				<SalesForm title="Create a new user" sale={{}} self={false} />
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

// /sales/:id: acrm/sales/SalesEdit.tsx: a user's name, email, Admin and Disabled (administrators, or oneself).
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { Layout } from '../../components/layout.tsrx';
import { SalesForm } from '../../components/sales-form.tsrx';
import { salesUpdate } from '../../lib/data.ts';
import { notifySalesError } from '../../lib/my-profile.ts';
import { notify } from '../../lib/notify.ts';
import { listAddress } from '../../lib/list-memory.ts';
import { user } from '../../server/pages.ts';

export default function SalesEdit({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => user(Number(params.id)));
	const save = async (event: Event) => {
		try {
			await salesUpdate(Number(params.id), (event as CustomEvent<Record<string, unknown>>).detail);
			notify('resources.sales.edit.success');
			await navigate(listAddress('/sales'));
		} catch (error) {
			notifySalesError(error, 'resources.sales.edit.error');
		}
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div onSalessave={save}>
				<SalesForm title={page.title} sale={page.sale} self={page.self} />
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

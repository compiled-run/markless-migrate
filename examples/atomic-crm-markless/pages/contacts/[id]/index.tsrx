// /contacts/:id: acrm/contacts/ContactEdit.tsx. Saving updates the contact (undoable, as ra-core's default edit:
// the change is sent when its "Element updated" toast goes) and opens its page.
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { ContactForm } from '../../../components/contact-form.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { getOne, identity, update } from '../../../lib/data.ts';
import { notify } from '../../../lib/notify.ts';
import { activeSales } from '../../../lib/sales.ts';

export default function ContactEdit({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => {
		const contact = await getOne('contacts', Number(params.id));
		const company = contact.company_id != null ? await getOne('companies', contact.company_id).catch(() => null) : null;
		return { me: (await identity())!, sales: await activeSales(), contact, companyName: (company?.name as string | undefined) ?? '' };
	});
	const save = async (event: Event) => {
		const data = (event as CustomEvent<Record<string, unknown>>).detail;
		await update('contacts', Number(params.id), data);
		notify('ra.notification.updated', { messageArgs: { smart_count: 1 } });
		await navigate(`/contacts/${params.id}/show`);
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="mt-2 flex lg:mr-72" onContactsave={save}>
				<div class="flex-1">
					<ContactForm contact={page.contact} sales={page.sales} companyName={page.companyName} meId={page.me.id} formId="contact-edit" />
				</div>
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

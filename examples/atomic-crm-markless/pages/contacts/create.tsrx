// /contacts/create: acrm/contacts/ContactCreate.tsx. Saving creates the contact (first and last seen now, no tags),
// says "Element created" and opens its page.
import { detached } from '../../lib/refresh.ts';
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { ContactForm } from '../../components/contact-form.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { create, identity } from '../../lib/data.ts';
import { notify } from '../../lib/notify.ts';
import { activeSales } from '../../lib/sales.ts';

export default function ContactCreate({ url }: PageProps) @{
	const page = computed(async () => ({ me: (await identity())!, sales: await activeSales() }));
	const save = (event: Event) => {
		const now = new Date().toISOString();
		const data = { ...(event as CustomEvent<Record<string, unknown>>).detail, first_seen: now, last_seen: now, tags: [] };
		detached(async () => {
			const contact = await create('contacts', data);
			notify('ra.notification.created', { messageArgs: { smart_count: 1 } });
			await navigate(`/contacts/${contact.id}/show`);
		});
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="mt-2 flex lg:mr-72" onContactsave={save}>
				<div class="flex-1">
					<ContactForm contact={{}} sales={page.sales} companyName="" meId={page.me.id} formId="contact-create" />
				</div>
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

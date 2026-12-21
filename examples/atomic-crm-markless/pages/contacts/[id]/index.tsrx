// /contacts/:id: acrm/contacts/ContactEdit.tsx. Saving updates the contact and opens its page, with the "Element
// updated" toast and its Undo (ra-core's default edit is undoable). The original holds the write back until the toast
// goes and shows its cache meanwhile; the port's pages are read on the server, so the write goes at once and Undo
// writes the fields back as they were (lib/undo-edit.ts).
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { ContactForm } from '../../../components/contact-form.tsrx';
import { ContactAside } from '../../../components/contacts/contact-aside.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { contactPage } from '../../../lib/contact-show.ts';
import { getOne, identity, update } from '../../../lib/data.ts';
import { notify } from '../../../lib/notify.ts';
import { undoEdit } from '../../../lib/undo-edit.ts';
import { activeSales } from '../../../lib/sales.ts';

export default function ContactEdit({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => {
		const me = (await identity())!;
		const contact = await getOne('contacts', Number(params.id));
		const company = contact.company_id != null ? await getOne('companies', contact.company_id).catch(() => null) : null;
		const [sales, view] = await Promise.all([activeSales(), contactPage(Number(params.id), me.id)]);
		return { me, sales, contact, companyName: (company?.name as string | undefined) ?? '', view };
	});
	const save = async (event: Event) => {
		const data = (event as CustomEvent<Record<string, unknown>>).detail;
		const before = await getOne('contacts', Number(params.id));
		await update('contacts', Number(params.id), data);
		notify('ra.notification.updated', { messageArgs: { smart_count: 1 }, undoable: true, undo: undoEdit('contacts', before, data) });
		await navigate(`/contacts/${params.id}/show`);
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="mt-2 flex gap-8">
				<div class="flex flex-1 flex-col gap-4" onContactsave={save}>
					<ContactForm contact={page.contact} sales={page.sales} companyName={page.companyName} meId={page.me.id} formId="contact-edit" />
				</div>
				<ContactAside link="show" view={page.view} meId={page.me.id} />
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

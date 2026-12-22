// /companies/:id: acrm/companies/CompanyEdit.tsx: the company inputs in a card with Cancel and Save, beside the aside
// (Show company, details, Delete). Saving updates the company and opens its page.
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { CompanyAside } from '../../../components/companies/company-aside.tsrx';
import { CompanyInputs } from '../../../components/companies/company-inputs.tsrx';
import { CircleXIcon } from '../../../components/icons/circle-x.tsrx';
import { SaveIcon } from '../../../components/icons/save.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { companyErrors, companyFromForm } from '../../../lib/company-form.ts';
import { companyPage } from '../../../lib/company-show.ts';
import { getOne, identity, update } from '../../../lib/data.ts';
import { undoEdit } from '../../../lib/undo-edit.ts';
import { pictureFromForm } from '../../../lib/picture.ts';
import { notify, notifyInvalid } from '../../../lib/notify.ts';
import { activeSales } from '../../../lib/sales.ts';
import { configuration } from '../../../lib/configuration.ts';
import { button, card, cardContent } from '../../../lib/ui.ts';

const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';
const FORM_ID = 'company-edit';

export default function CompanyEdit({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => {
		const me = (await identity())!;
		const id = Number(params.id);
		const [company, sales, view, cfg] = await Promise.all([getOne('companies', id), activeSales(), companyPage(id, me.id, 'none', { field: 'last_name', order: 'ASC' }), configuration()]);
		return { me, company, sales, view, sectors: cfg.companySectors };
	});
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const errors = companyErrors(form);
		document.querySelector(`[data-company-inputs="${FORM_ID}"]`)?.dispatchEvent(new CustomEvent('companycheck', { detail: errors }));
		if (Object.keys(errors).length) {
			notifyInvalid();
			return;
		}
		const logo = await pictureFromForm(form, 'logo');
		const data = { ...companyFromForm(form), ...(logo === undefined ? {} : { logo }) };
		const before = await getOne('companies', page.view.id);
		await update('companies', page.view.id, data);
		notify('ra.notification.updated', { messageArgs: { smart_count: 1 }, undoable: true, undo: undoEdit('companies', before, data) });
		await navigate(`/companies/${page.view.id}/show`);
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="mt-2 flex gap-8">
				<form id={FORM_ID} class="flex flex-1 flex-col gap-4 pb-2" onSubmit={save}>
					<div data-slot="card" data-size="default" class={card()}>
						<div data-slot="card-content" class={cardContent()}>
							<CompanyInputs company={page.company} sales={page.sales} sectors={page.sectors} formId={FORM_ID} />
							<div role="toolbar" class={TOOLBAR}>
								<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'cursor-pointer')} onClick={() => history.back()}>
									<CircleXIcon />
									Cancel
								</button>
								<button type="submit" tabindex="0" data-slot="button" class={button('default', 'default', 'cursor-pointer')}>
									<SaveIcon cls="h-4 w-4" />
									Save
								</button>
							</div>
						</div>
					</div>
				</form>
				<CompanyAside link="show" view={page.view} />
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

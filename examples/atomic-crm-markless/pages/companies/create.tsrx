// /companies/create: acrm/companies/CompanyCreate.tsx: the company inputs in a card with Cancel and "Create Company".
// Saving creates the company for the signed-in user (unless another manager is picked) and opens its page.
import { detached } from '../../lib/refresh.ts';
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { CompanyInputs } from '../../components/companies/company-inputs.tsrx';
import { CircleXIcon } from '../../components/icons/circle-x.tsrx';
import { SaveIcon } from '../../components/icons/save.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { companyErrors, companyFromForm } from '../../lib/company-form.ts';
import { create, identity } from '../../lib/data.ts';
import { notify, notifyInvalid } from '../../lib/notify.ts';
import { pictureFromForm } from '../../lib/picture.ts';
import { activeSales } from '../../lib/sales.ts';
import { configuration } from '../../lib/configuration.ts';
import { button, card, cardContent } from '../../lib/ui.ts';

const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';
const FORM_ID = 'company-create';

export default function CompanyCreate({ url }: PageProps) @{
	const page = computed(async () => {
		const me = (await identity())!;
		const [sales, cfg] = await Promise.all([activeSales('newest'), configuration()]);
		return { me, sales, sectors: cfg.companySectors, company: { sales_id: me.id } };
	});
	const save = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const errors = companyErrors(form);
		document.querySelector(`[data-company-inputs="${FORM_ID}"]`)?.dispatchEvent(new CustomEvent('companycheck', { detail: errors }));
		if (Object.keys(errors).length) {
			notifyInvalid();
			return;
		}
		detached(async () => {
			const logo = await pictureFromForm(form, 'logo');
			const company = await create('companies', { ...companyFromForm(form), ...(logo === undefined ? {} : { logo }) });
			notify('ra.notification.created', { messageArgs: { smart_count: 1 } });
			await navigate(`/companies/${company.id}/show`);
		});
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="mt-2 flex lg:mr-72">
				<div class="flex-1">
					<form id={FORM_ID} onSubmit={save}>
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
										Create Company
									</button>
								</div>
							</div>
						</div>
					</form>
				</div>
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

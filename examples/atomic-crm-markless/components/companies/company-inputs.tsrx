// acrm/companies/CompanyInputs.tsx: logo and name; contact details; context (sector, size, revenue, tax id); address;
// additional information (description, up to 10 context links added and removed in place, account manager). The form
// around it checks the fields (lib/company-form.ts) and sends `companycheck` (the errors) to
// `[data-company-inputs=formId]`.
import { state } from '@markless/core';
import { ClearRows } from '../clear-rows.tsrx';
import { ImageEditor } from '../image-editor.tsrx';
import { CirclePlusIcon } from '../icons/circle-plus.tsrx';
import { CircleXIcon } from '../icons/circle-x.tsrx';
import { SelectField } from '../select-field.tsrx';
import { SIZES, type Labeled } from '../../lib/config.ts';
import { LINK_SLOTS } from '../../lib/company-form.ts';
import type { Row } from '../../lib/data.ts';
import { field } from '../../lib/forms.ts';
import { emptyRows } from '../../lib/rows.ts';
import { button, formLabel, input, separator, textarea } from '../../lib/ui.ts';

const ARRAY_LABEL = 'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-muted-foreground text-sm';
const SIZE_OPTIONS = SIZES.map((s) => ({ value: String(s.value), label: s.label }));

function logoOf(company: Row): string | null {
	return (company.logo?.src as string | undefined) ?? null;
}
function initialOf(company: Row): string {
	return String(company.name ?? '').charAt(0);
}
function linkValue(company: Row, i: number): string {
	return ((company.context_links ?? []) as string[])[i] ?? '';
}

export function CompanyInputs({ company, sales, sectors, formId }: { company: Row; sales: { value: string; label: string }[]; sectors: Labeled[]; formId: string }) @{
	let links = state(((company.context_links ?? []) as string[]).length);
	let errors = state<Record<string, string>>({});
	const removeLink = (i: number, count: number) => {
		const form = document.getElementById(formId) as HTMLFormElement;
		for (let j = i; j < count - 1; j++) (form.elements.namedItem(`context_links.${j}`) as HTMLInputElement).value = field(form, `context_links.${j + 1}`);
		(form.elements.namedItem(`context_links.${count - 1}`) as HTMLInputElement).value = '';
	};

	<div class="flex flex-col gap-4 p-1" data-company-inputs={formId} onCompanycheck={(event: Event) => (errors = (event as CustomEvent<Record<string, string>>).detail)}>
		<div class="flex gap-4 flex-1 flex-row">
			<ImageEditor id={`${formId}-logo`} name="logo" src={logoOf(company) ?? ''} round={true} first={initialOf(company)} second="" size="width: 60px; height: 60px;" link="bottom" linkCls="text-xs underline hover:no-underline text-center" background="" />
			<div data-slot="form-item" class="grid gap-2 w-full h-fit" role="group">
				<label data-slot="form-label" class={formLabel()} data-error={errors.name ? 'true' : 'false'} for={`${formId}-name`}><span>Company name<span aria-hidden="true">{'\u2009*'}</span></span></label>
				<input id={`${formId}-name`} data-slot="form-control" placeholder="Company name" aria-invalid={errors.name ? 'true' : 'false'} class={input()} name="name" value={company.name ?? ''} />
				@if (errors.name) {
					<p class="text-sm text-destructive">{errors.name ?? ''}</p>
				}
			</div>
		</div>
		<div class="flex gap-6 flex-row">
			<div class="flex flex-col gap-10 flex-1">
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Contact details</h6>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error={errors.website ? 'true' : 'false'} for={`${formId}-website`}><span>Website</span></label>
						<input id={`${formId}-website`} data-slot="form-control" aria-invalid={errors.website ? 'true' : 'false'} class={input()} name="website" value={company.website ?? ''} />
						@if (errors.website) {
							<p class="text-sm text-destructive">{errors.website ?? ''}</p>
						}
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error={errors.linkedin_url ? 'true' : 'false'} for={`${formId}-linkedin_url`}><span>LinkedIn URL</span></label>
						<input id={`${formId}-linkedin_url`} data-slot="form-control" aria-invalid={errors.linkedin_url ? 'true' : 'false'} class={input()} name="linkedin_url" value={company.linkedin_url ?? ''} />
						@if (errors.linkedin_url) {
							<p class="text-sm text-destructive">{errors.linkedin_url ?? ''}</p>
						}
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-phone_number`}><span>Phone number</span></label>
						<input id={`${formId}-phone_number`} data-slot="form-control" aria-invalid="false" class={input()} name="phone_number" value={company.phone_number ?? ''} />
					</div>
				</div>
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Context</h6>
					<SelectField id={`${formId}-sector`} name="sector" text="Sector" required={false} options={sectors} initial={company.sector ?? ''} cls="grid gap-2 w-full min-w-20" />
					<SelectField id={`${formId}-size`} name="size" text="Size" required={false} options={SIZE_OPTIONS} initial={company.size != null ? String(company.size) : ''} cls="grid gap-2 w-full min-w-20" />
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-revenue`}><span>Revenue</span></label>
						<input id={`${formId}-revenue`} data-slot="form-control" aria-invalid="false" class={input()} name="revenue" value={company.revenue ?? ''} />
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-tax_identifier`}><span>Tax Identifier</span></label>
						<input id={`${formId}-tax_identifier`} data-slot="form-control" aria-invalid="false" class={input()} name="tax_identifier" value={company.tax_identifier ?? ''} />
					</div>
				</div>
			</div>
			<div data-orientation="vertical" role="none" data-slot="separator" class={separator()}></div>
			<div class="flex flex-col gap-8 flex-1">
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Address</h6>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-address`}><span>Address</span></label>
						<input id={`${formId}-address`} data-slot="form-control" aria-invalid="false" class={input()} name="address" value={company.address ?? ''} />
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-city`}><span>City</span></label>
						<input id={`${formId}-city`} data-slot="form-control" aria-invalid="false" class={input()} name="city" value={company.city ?? ''} />
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-zipcode`}><span>Zip code</span></label>
						<input id={`${formId}-zipcode`} data-slot="form-control" aria-invalid="false" class={input()} name="zipcode" value={company.zipcode ?? ''} />
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-state_abbr`}><span>State</span></label>
						<input id={`${formId}-state_abbr`} data-slot="form-control" aria-invalid="false" class={input()} name="state_abbr" value={company.state_abbr ?? ''} />
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-country`}><span>Country</span></label>
						<input id={`${formId}-country`} data-slot="form-control" aria-invalid="false" class={input()} name="country" value={company.country ?? ''} />
					</div>
				</div>
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Additional information</h6>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-description`}><span>Description</span></label>
						<textarea data-slot="form-control" class={textarea()} name="description" id={`${formId}-description`} aria-invalid="false" value={company.description ?? ''}></textarea>
					</div>
					<div data-slot="form-item" id={`${formId}-links`} class="ra-input ra-input-context_links w-full flex flex-col gap-2" role="group" onRowsclear={() => {
						emptyRows(document.querySelector(`#${formId}-links ul`));
						links = 0;
					}} aria-labelledby={`${formId}-links-label`}>
						<label data-slot="label" class={ARRAY_LABEL} id={`${formId}-links-label`}><span>Context links</span></label>
						<div class="w-full">
							<ul class="p-0 m-0 flex flex-col gap-2">
								@for (const slot of LINK_SLOTS; key slot.i) {
									<li class="flex flex-row items-start justify-between gap-2" hidden={slot.i >= links}>
										<div class="flex flex-1 flex-col sm:flex-row gap-2">
											<div data-slot="form-item" class="grid gap-2 w-full" role="group">
												<input data-slot="form-control" aria-invalid="false" class={input()} value={linkValue(company, slot.i)} name={slot.name} />
											</div>
										</div>
										<div class="simple-form-iterator-item-actions flex flex-row items-center">
											<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Remove" data-tip-plain="" class={button('ghost', 'icon', 'button-remove')} onClick={() => {
												removeLink(slot.i, links);
												links = Math.max(0, links - 1);
											}}>
												<CircleXIcon cls="h-5 w-5 text-red-500" />
											</button>
										</div>
									</li>
								}
							</ul>
							<div class="flex flex-row items-center gap-2">
								<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Add" data-tip-plain="" class={button('ghost', 'icon', 'button-add button-add-context_links')} onClick={() => (links = Math.min(LINK_SLOTS.length, links + 1))}>
									<CirclePlusIcon cls="h-5 w-5" />
								</button>
								<div hidden={!links}><ClearRows list={`${formId}-links`} /></div>
							</div>
						</div>
					</div>
					<SelectField id={`${formId}-sales`} name="sales_id" text="Account manager" required={false} options={sales} initial={company.sales_id != null ? String(company.sales_id) : ''} cls="grid gap-2 w-full min-w-20" clearable={true} />
				</div>
			</div>
		</div>
	</div>
}

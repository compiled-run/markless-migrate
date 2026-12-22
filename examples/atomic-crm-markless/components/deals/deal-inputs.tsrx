// acrm/deals/DealInputs.tsx: name and description; "Linked to" (company, contacts); misc (categories, budget,
// expected closing date, stage). Used by the create and edit dialogs; the dialog checks the fields and sends
// `dealcheck` (the names missing) to `[data-deal-inputs]`.
import { state } from '@markless/core';
import { ChoicesInput } from '../choices-input.tsrx';
import { CompanyInput } from '../company-input.tsrx';
import { ContactsInput } from '../contacts-input.tsrx';
import { SelectField } from '../select-field.tsrx';
import type { Labeled } from '../../lib/config.ts';
import type { ContactChoice } from '../../lib/contacts-input-render.ts';
import type { Row } from '../../lib/data.ts';
import { formLabel, input, separator, textarea } from '../../lib/ui.ts';

const DATE = 'ra-input ra-input-expected_closing_date scheme-light dark:scheme-dark relative [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:opacity-100 appearance-none';

function categoriesOf(deal: Row): string[] {
	return (deal.categories ?? []) as string[];
}
function amountOf(deal: Row): string {
	return deal.amount != null ? String(deal.amount) : '0';
}

export function DealInputs({ deal, companyName, contacts, stages, categories }: { deal: Row; companyName: string; contacts: ContactChoice[]; stages: Labeled[]; categories: Labeled[] }) @{
	let errors = state<string[]>([]);

	<div class="flex flex-col gap-10 p-1" data-deal-inputs="" onDealcheck={(event: Event) => (errors = (event as CustomEvent<string[]>).detail)}>
		<div class="flex flex-col gap-4 flex-1">
			<div data-slot="form-item" class="grid gap-2" role="group">
				<label data-slot="form-label" class={formLabel()} data-error={errors.includes('name') ? 'true' : 'false'} for="deal-name"><span>Name<span aria-hidden="true">{'\u2009*'}</span></span></label>
				<input id="deal-name" data-slot="form-control" aria-invalid={errors.includes('name') ? 'true' : 'false'} class={input()} name="name" value={deal.name ?? ''} />
				@if (errors.includes('name')) {
					<p class="text-sm text-destructive">Required</p>
				}
			</div>
			<div data-slot="form-item" class="grid gap-2" role="group">
				<label data-slot="form-label" class={formLabel()} data-error="false" for="deal-description"><span>Description</span></label>
				<textarea id="deal-description" data-slot="form-control" class={textarea()} rows="3" name="description" aria-invalid="false" value={deal.description ?? ''}></textarea>
			</div>
		</div>
		<div class="flex gap-6 flex-row">
			<div class="flex flex-col gap-4 flex-1">
				<h6 class="text-lg font-semibold">Linked to</h6>
				<CompanyInput id="deal-company" name="company_id" text="Company" initialId={deal.company_id ?? null} initialName={companyName} required={true} />
				@if (errors.includes('company_id')) {
					<p class="text-sm text-destructive">Required</p>
				}
				<ContactsInput id="deal-contacts" name="contact_ids" text="Contacts" initial={contacts} />
			</div>
			<div data-orientation="vertical" role="none" data-slot="separator" class={separator()}></div>
			<div class="flex flex-col gap-4 flex-1">
				<h6 class="text-lg font-semibold">Misc</h6>
				<ChoicesInput id="deal-categories" name="categories" text="Categories" choices={categories} initial={categoriesOf(deal)} />
				<div data-slot="form-item" class="grid gap-2" role="group">
					<label data-slot="form-label" class={formLabel()} data-error={errors.includes('amount') ? 'true' : 'false'} for="deal-amount"><span>Budget<span aria-hidden="true">{'\u2009*'}</span></span></label>
					<input id="deal-amount" data-slot="form-control" aria-invalid={errors.includes('amount') ? 'true' : 'false'} class={input()} type="number" step="any" name="amount" value={amountOf(deal)} />
				</div>
				<div data-slot="form-item" class="grid gap-2" role="group">
					<label data-slot="form-label" class={formLabel()} data-error="false" for="deal-closing"><span>Expected closing date</span></label>
					<input id="deal-closing" data-slot="form-control" aria-invalid="false" class={input(DATE)} type="date" name="expected_closing_date" value={deal.expected_closing_date ?? ''} />
				</div>
				<SelectField id="deal-stage" name="stage" text="Stage" required={true} options={stages} initial={deal.stage ?? 'opportunity'} cls="grid gap-2 w-full min-w-20" clearable={true} />
			</div>
		</div>
	</div>
}

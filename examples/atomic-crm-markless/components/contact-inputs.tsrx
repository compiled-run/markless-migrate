// acrm/contacts/ContactInputs.tsx: identity, position (company with inline create), emails and phones (rows
// added and removed in place), LinkedIn, background, newsletter, account manager. Used by the contact card form
// (components/contact-form.tsrx) and the contact sheet (components/contact-sheet.tsrx).
import { state } from '@markless/core';
import { ImageEditor } from './image-editor.tsrx';
import { CompanyInput } from './company-input.tsrx';
import { SelectField } from './select-field.tsrx';
import { TypedList } from './typed-list.tsrx';
import type { Row } from '../lib/data.ts';
import { formLabel, input, radio, switchRoot, switchThumb, textarea } from '../lib/ui.ts';

const GENDERS = [
	{ value: 'male', label: 'He/Him' },
	{ value: 'female', label: 'She/Her' },
	{ value: 'nonbinary', label: 'They/Them' },
];
const HIDDEN = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const SEP_V = 'shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch flex-shrink-0';
const RADIO_LABEL = 'flex items-center gap-2 text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-sm font-normal cursor-pointer';

/** ContactInputs.tsx: the fields, in the form `formId` (a card form or the contact sheet). The form checks the names and
 * sends `contactcheck` (the names missing) to the element `[data-contact-inputs=formId]`. */
export function ContactInputs({ contact, sales, companyName, meId, formId }: { contact: Row; sales: { value: string; label: string }[]; companyName: string; meId: number; formId: string }) @{
	let gender = state(contact.gender ?? 'male');
	let newsletter = state(Boolean(contact.has_newsletter));
	let errors = state<string[]>([]);
	const emails = ((contact.email_jsonb ?? []) as { email: string; type: string }[]).map(({ email, type }) => ({ text: email, type }));
	const phones = ((contact.phone_jsonb ?? []) as { number: string; type: string }[]).map(({ number, type }) => ({ text: number, type }));

	// ContactInputs.tsx: a phone shows the picture alone. The forms a phone has are drawn in the browser.
	const caption = typeof innerWidth === 'number' && innerWidth < 768 ? 'none' : 'bottom';

	<div class="flex flex-col gap-2 p-1 relative md:static" data-contact-inputs={formId} onContactcheck={(event: Event) => (errors = (event as CustomEvent<string[]>).detail)}>
		<div class="absolute top-0 right-1 md:static md:w-fit">
			<ImageEditor id={`${formId}-avatar`} name="avatar" src={contact.avatar?.src ?? ''} round={true} first={(contact.first_name ?? '').charAt(0).toUpperCase()} second={(contact.last_name ?? '').charAt(0).toUpperCase()} size="width: 40px; height: 40px;" link={caption} linkCls="text-xs underline hover:no-underline text-center" background="" />
		</div>
		<div class="flex gap-10 md:gap-6 flex-col md:flex-row">
			<div class="flex flex-col gap-10 flex-1">
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Identity</h6>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<div role="radiogroup" data-slot="form-control" aria-invalid="false" class="w-full flex flex-row gap-4">
							@for (const g of GENDERS; key g.value) {
								<div class="flex items-center space-x-2">
									<span id={`${formId}-gender-${g.value}`} data-checked={gender === g.value ? '' : undefined} data-unchecked={gender === g.value ? undefined : ''} role="radio" tabindex={gender === g.value ? '0' : '-1'} aria-checked={gender === g.value ? 'true' : 'false'} aria-labelledby={`${formId}-gender-${g.value}-label`} data-slot="radio-group-item" class={radio()} onClick={() => (gender = g.value)}>
										@if (gender === g.value) {
											<span data-checked="" data-slot="radio-group-indicator" class="flex size-4 items-center justify-center">
												<span class="absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-foreground"></span>
											</span>
										}
									</span>
									<input tabindex="-1" aria-hidden="true" type="radio" name="gender" value={g.value} checked={gender === g.value} style={HIDDEN} />
									<label data-slot="label" class={RADIO_LABEL} id={`${formId}-gender-${g.value}-label`} onClick={() => (gender = g.value)}>{g.label}</label>
								</div>
							}
						</div>
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error={errors.includes('first_name') ? 'true' : 'false'} for={`${formId}-first_name`}><span>First name<span aria-hidden="true">{'\u2009*'}</span></span></label>
						<input id={`${formId}-first_name`} data-slot="form-control" aria-invalid={errors.includes('first_name') ? 'true' : 'false'} class={input()} value={contact.first_name ?? ''} name="first_name" />
						@if (errors.includes('first_name')) {
							<p class="text-sm text-destructive">Required</p>
						}
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error={errors.includes('last_name') ? 'true' : 'false'} for={`${formId}-last_name`}><span>Last name<span aria-hidden="true">{'\u2009*'}</span></span></label>
						<input id={`${formId}-last_name`} data-slot="form-control" aria-invalid={errors.includes('last_name') ? 'true' : 'false'} class={input()} value={contact.last_name ?? ''} name="last_name" />
						@if (errors.includes('last_name')) {
							<p class="text-sm text-destructive">Required</p>
						}
					</div>
				</div>
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Position</h6>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-title`}><span>Title</span></label>
						<input id={`${formId}-title`} data-slot="form-control" aria-invalid="false" class={input()} value={contact.title ?? ''} name="title" />
					</div>
					<CompanyInput id={`${formId}-company`} name="company_id" text="Company" initialId={contact.company_id ?? null} initialName={companyName} perPage={10} />
				</div>
			</div>
			<div hidden={caption === 'none'} data-orientation="vertical" role="none" data-slot="separator" class={SEP_V}></div>
			<div class="flex flex-col gap-10 flex-1">
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Personal info</h6>
					<TypedList formId={formId} name="email_jsonb" part="email" label="Email addresses" placeholder="Email" items={emails} />
					<TypedList formId={formId} name="phone_jsonb" part="number" label="Phone numbers" placeholder="Phone number" items={phones} />
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-linkedin_url`}><span>LinkedIn URL</span></label>
						<input id={`${formId}-linkedin_url`} data-slot="form-control" aria-invalid="false" class={input()} value={contact.linkedin_url ?? ''} name="linkedin_url" />
					</div>
				</div>
				<div class="flex flex-col gap-4">
					<h6 class="text-lg font-semibold">Misc</h6>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<label data-slot="form-label" class={formLabel()} data-error="false" for={`${formId}-background`}><span>Background info (bio, how you met, etc)</span></label>
						<textarea id={`${formId}-background`} data-slot="form-control" class={textarea()} name="background" aria-invalid="false" value={contact.background ?? ''}></textarea>
					</div>
					<div data-slot="form-item" class="grid gap-2" role="group">
						<div class="flex items-center space-x-2">
							<span id={`${formId}-newsletter`} data-checked={newsletter ? '' : undefined} data-unchecked={newsletter ? undefined : ''} role="switch" tabindex="0" aria-checked={newsletter ? 'true' : 'false'} aria-labelledby={`${formId}-newsletter-label`} data-slot="switch" data-size="default" class={switchRoot()} onClick={() => (newsletter = !newsletter)}>
								<span data-checked={newsletter ? '' : undefined} data-unchecked={newsletter ? undefined : ''} data-slot="switch-thumb" class={switchThumb}></span>
							</span>
							<input tabindex="-1" aria-hidden="true" type="checkbox" name="has_newsletter" checked={newsletter} style={HIDDEN} />
							<label data-slot="form-label" class={formLabel()} data-error="false" id={`${formId}-newsletter-label`} onClick={() => (newsletter = !newsletter)}><span>Has newsletter</span></label>
						</div>
					</div>
					<SelectField id={`${formId}-sales`} name="sales_id" text="Account manager" required={true} options={sales} initial={String(contact.sales_id ?? meId)} />
				</div>
			</div>
		</div>
	</div>
}

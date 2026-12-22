// acrm/contacts/ContactInputs.tsx: identity, position (company with inline create), emails and phones (up to 10 rows
// each, added and removed in place), LinkedIn, background, newsletter, account manager. Used by the contact card form
// (components/contact-form.tsrx) and the contact sheet (components/contact-sheet.tsrx).
import { state } from '@markless/core';
import { ImageEditor } from './image-editor.tsrx';
import { CompanyInput } from './company-input.tsrx';
import { CirclePlusIcon } from './icons/circle-plus.tsrx';
import { CircleXIcon } from './icons/circle-x.tsrx';
import { SelectField } from './select-field.tsrx';
import { field, setSelect } from '../lib/forms.ts';
import type { Row } from '../lib/data.ts';
import { showRows } from '../lib/rows.ts';
import { button, formLabel, input, radio, switchRoot, switchThumb, textarea } from '../lib/ui.ts';

const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const EMAIL_SLOTS = SLOTS.map((i) => ({ i, select: `email_jsonb-${i}`, value: `email_jsonb.${i}.email`, type: `email_jsonb.${i}.type` }));
const PHONE_SLOTS = SLOTS.map((i) => ({ i, select: `phone_jsonb-${i}`, value: `phone_jsonb.${i}.number`, type: `phone_jsonb.${i}.type` }));
const TYPES = [
	{ value: 'Work', label: 'Work' },
	{ value: 'Home', label: 'Home' },
	{ value: 'Other', label: 'Other' },
];
const GENDERS = [
	{ value: 'male', label: 'He/Him' },
	{ value: 'female', label: 'She/Her' },
	{ value: 'nonbinary', label: 'They/Them' },
];
const HIDDEN = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const SEP_V = 'shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch flex-shrink-0';
const ARRAY_LABEL = 'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-muted-foreground text-sm';
const RADIO_LABEL = 'flex items-center gap-2 text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-sm font-normal cursor-pointer';

/** ContactInputs.tsx: the fields, in the form `formId` (a card form or the contact sheet). The form checks the names and
 * sends `contactcheck` (the names missing) to the element `[data-contact-inputs=formId]`. */
export function ContactInputs({ contact, sales, companyName, meId, formId }: { contact: Row; sales: { value: string; label: string }[]; companyName: string; meId: number; formId: string }) @{
	let gender = state(contact.gender ?? 'male');
	let newsletter = state(Boolean(contact.has_newsletter));
	let emails = state(Math.max(1, (contact.email_jsonb ?? []).length));
	let phones = state(Math.max(1, (contact.phone_jsonb ?? []).length));
	let errors = state<string[]>([]);
	const emailValue = (i: number) => (contact.email_jsonb ?? [])[i]?.email ?? '';
	const emailType = (i: number) => (contact.email_jsonb ?? [])[i]?.type ?? 'Work';
	const phoneValue = (i: number) => (contact.phone_jsonb ?? [])[i]?.number ?? '';
	const phoneType = (i: number) => (contact.phone_jsonb ?? [])[i]?.type ?? 'Work';
	const removeRow = (prefix: string, key: string, i: number, count: number) => {
		const form = document.getElementById(formId) as HTMLFormElement;
		for (let j = i; j < count - 1; j++) {
			(form.elements.namedItem(`${prefix}.${j}.${key}`) as HTMLInputElement).value = field(form, `${prefix}.${j + 1}.${key}`);
			setSelect(`${prefix}-${j}`, field(form, `${prefix}.${j + 1}.type`));
		}
		(form.elements.namedItem(`${prefix}.${count - 1}.${key}`) as HTMLInputElement).value = '';
		setSelect(`${prefix}-${count - 1}`, 'Work');
	};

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
					<div data-slot="form-item" class="ra-input ra-input-email_jsonb w-full flex flex-col gap-2" role="group" aria-labelledby={`${formId}-emails-label`}>
						<label data-slot="label" class={ARRAY_LABEL} id={`${formId}-emails-label`}><span>Email addresses</span></label>
						<div class="w-full [&>ul>li]:border-b-0 [&>ul>li]:pb-0">
							<ul class="p-0 m-0 flex flex-col gap-2" attach={showRows(emails)}>
								@for (const slot of EMAIL_SLOTS; key slot.i) {
									<li class="flex flex-row items-start justify-between gap-2" hidden={slot.i >= emails}>
										<div class="flex flex-1 flex-col sm:flex-row gap-2">
											<div data-slot="form-item" class="grid gap-2 w-full" role="group">
												<input data-slot="form-control" placeholder="Email" aria-invalid="false" class={input()} value={emailValue(slot.i)} name={slot.value} />
											</div>
											<SelectField id={slot.select} name={slot.type} text="" required={false} options={TYPES} initial={emailType(slot.i)} cls="grid gap-2 w-24 min-w-24" />
										</div>
										<div class="simple-form-iterator-item-actions flex flex-row items-center">
											<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Remove" data-tip-plain="" class={button('ghost', 'icon', 'button-remove')} onClick={() => {
												removeRow('email_jsonb', 'email', slot.i, emails);
												emails = Math.max(0, emails - 1);
											}}>
												<CircleXIcon cls="h-5 w-5 text-red-500" />
											</button>
										</div>
									</li>
								}
							</ul>
							<div class="flex flex-row items-center gap-2">
								<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Add" data-tip-plain="" class={button('ghost', 'icon')} onClick={() => (emails = Math.min(SLOTS.length, emails + 1))}>
									<CirclePlusIcon cls="h-5 w-5" />
								</button>
							</div>
						</div>
					</div>
					<div data-slot="form-item" class="ra-input ra-input-phone_jsonb w-full flex flex-col gap-2" role="group" aria-labelledby={`${formId}-phones-label`}>
						<label data-slot="label" class={ARRAY_LABEL} id={`${formId}-phones-label`}><span>Phone numbers</span></label>
						<div class="w-full [&>ul>li]:border-b-0 [&>ul>li]:pb-0">
							<ul class="p-0 m-0 flex flex-col gap-2" attach={showRows(phones)}>
								@for (const slot of PHONE_SLOTS; key slot.i) {
									<li class="flex flex-row items-start justify-between gap-2" hidden={slot.i >= phones}>
										<div class="flex flex-1 flex-col sm:flex-row gap-2">
											<div data-slot="form-item" class="grid gap-2 w-full" role="group">
												<input data-slot="form-control" placeholder="Phone number" aria-invalid="false" class={input()} value={phoneValue(slot.i)} name={slot.value} />
											</div>
											<SelectField id={slot.select} name={slot.type} text="" required={false} options={TYPES} initial={phoneType(slot.i)} cls="grid gap-2 w-24 min-w-24" />
										</div>
										<div class="simple-form-iterator-item-actions flex flex-row items-center">
											<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Remove" data-tip-plain="" class={button('ghost', 'icon', 'button-remove')} onClick={() => {
												removeRow('phone_jsonb', 'number', slot.i, phones);
												phones = Math.max(0, phones - 1);
											}}>
												<CircleXIcon cls="h-5 w-5 text-red-500" />
											</button>
										</div>
									</li>
								}
							</ul>
							<div class="flex flex-row items-center gap-2">
								<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Add" data-tip-plain="" class={button('ghost', 'icon')} onClick={() => (phones = Math.min(SLOTS.length, phones + 1))}>
									<CirclePlusIcon cls="h-5 w-5" />
								</button>
							</div>
						</div>
					</div>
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

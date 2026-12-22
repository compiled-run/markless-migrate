// acrm/sales/SalesInputs.tsx in the SalesCreate / SalesEdit card: name, email, Admin and Disabled (read-only for
// one's own user). Submitting dispatches `salessave` with the values.
import { state } from '@markless/core';
import { CircleXIcon } from './icons/circle-x.tsrx';
import { SaveIcon } from './icons/save.tsrx';
import { notifyInvalid } from '../lib/notify.ts';
import { field } from '../lib/forms.ts';
import type { Row } from '../lib/data.ts';
import { button, card, cardContent, cardHeader, cardTitle, formLabel, input, switchRoot, switchThumb } from '../lib/ui.ts';

const HIDDEN = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

export function SalesForm({ title, sale, self }: { title: string; sale: Row; self: boolean }) @{
	// SalesEdit.tsx puts its title and buttons into the form; SalesCreate.tsx has a card title and the kit's toolbar.
	const edit = Boolean(sale.id);
	let admin = state(Boolean(sale.administrator));
	let disabled = state(Boolean(sale.disabled));
	let errors = state<string[]>([]);
	let wrongEmail = state(false);
	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const values = { first_name: field(form, 'first_name').trim(), last_name: field(form, 'last_name').trim(), email: field(form, 'email').trim() };
		const missing = Object.entries(values).filter(([, v]) => !v).map(([k]) => k);
		if (values.email && !EMAIL.test(values.email)) missing.push('email');
		wrongEmail = Boolean(values.email);
		errors = missing;
		if (!missing.length) form.dispatchEvent(new CustomEvent('salessave', { bubbles: true, detail: { ...values, administrator: admin, disabled } }));
		else notifyInvalid();
	};

	<div class="max-w-lg w-full mx-auto mt-8">
		<div data-slot="card" data-size="default" class={card()}>
			@if (!edit) {
				<div data-slot="card-header" class={cardHeader()}>
					<div data-slot="card-title" class={cardTitle()}>{title}</div>
				</div>
			}
			<div data-slot="card-content" class={cardContent()}>
				<form class="flex flex-col gap-4 w-full max-w-lg" onSubmit={submit}>
					@if (edit) {
						<h2 class="text-lg font-semibold mb-4">{title}</h2>
					}
					<div class="space-y-4 w-full">
						<div data-slot="form-item" class="grid gap-2" role="group">
							<label data-slot="form-label" class={formLabel()} data-error={errors.includes('first_name') ? 'true' : 'false'} for="sale-first_name"><span>First name<span aria-hidden="true">{'\u2009*'}</span></span></label>
							<input id="sale-first_name" data-slot="form-control" aria-invalid={errors.includes('first_name') ? 'true' : 'false'} class={input()} value={sale.first_name ?? ''} name="first_name" />
							@if (errors.includes('first_name')) {
								<p class="text-sm text-destructive">Required</p>
							}
						</div>
						<div data-slot="form-item" class="grid gap-2" role="group">
							<label data-slot="form-label" class={formLabel()} data-error={errors.includes('last_name') ? 'true' : 'false'} for="sale-last_name"><span>Last name<span aria-hidden="true">{'\u2009*'}</span></span></label>
							<input id="sale-last_name" data-slot="form-control" aria-invalid={errors.includes('last_name') ? 'true' : 'false'} class={input()} value={sale.last_name ?? ''} name="last_name" />
							@if (errors.includes('last_name')) {
								<p class="text-sm text-destructive">Required</p>
							}
						</div>
						<div data-slot="form-item" class="grid gap-2" role="group">
							<label data-slot="form-label" class={formLabel()} data-error={errors.includes('email') ? 'true' : 'false'} for="sale-email"><span>Email<span aria-hidden="true">{'\u2009*'}</span></span></label>
							<input id="sale-email" data-slot="form-control" aria-invalid={errors.includes('email') ? 'true' : 'false'} class={input()} value={sale.email ?? ''} name="email" />
							@if (errors.includes('email')) {
								<p class="text-sm text-destructive">{wrongEmail ? 'Must be a valid email' : 'Required'}</p>
							}
						</div>
						<div data-slot="form-item" class="grid gap-2" role="group">
							<div class="flex items-center space-x-2">
								<span id="sale-admin" data-checked={admin ? '' : undefined} data-unchecked={admin ? undefined : ''} data-readonly={self ? '' : undefined} role="switch" tabindex="0" aria-checked={admin ? 'true' : 'false'} aria-readonly={self ? 'true' : undefined} aria-labelledby="sale-admin-label" data-slot="switch" data-size="default" class={switchRoot()} onClick={() => !self && (admin = !admin)}>
									<span data-checked={admin ? '' : undefined} data-unchecked={admin ? undefined : ''} data-slot="switch-thumb" class={switchThumb}></span>
								</span>
								<input tabindex="-1" aria-hidden="true" type="checkbox" checked={admin} style={HIDDEN} />
								<label data-slot="form-label" class={formLabel()} data-error="false" id="sale-admin-label"><span>Admin</span></label>
							</div>
						</div>
						<div data-slot="form-item" class="grid gap-2" role="group">
							<div class="flex items-center space-x-2">
								<span id="sale-disabled" data-checked={disabled ? '' : undefined} data-unchecked={disabled ? undefined : ''} data-readonly={self ? '' : undefined} role="switch" tabindex="0" aria-checked={disabled ? 'true' : 'false'} aria-readonly={self ? 'true' : undefined} aria-labelledby="sale-disabled-label" data-slot="switch" data-size="default" class={switchRoot()} onClick={() => !self && (disabled = !disabled)}>
									<span data-checked={disabled ? '' : undefined} data-unchecked={disabled ? undefined : ''} data-slot="switch-thumb" class={switchThumb}></span>
								</span>
								<input tabindex="-1" aria-hidden="true" type="checkbox" checked={disabled} style={HIDDEN} />
								<label data-slot="form-label" class={formLabel()} data-error="false" id="sale-disabled-label"><span>Disabled</span></label>
							</div>
						</div>
					</div>
					<div class={edit ? 'contents' : 'sticky pt-4 pb-4 md:block md:pt-2 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-background to-10%'} role={edit ? undefined : 'toolbar'}>
						<div class={edit ? 'flex justify-end gap-4' : 'flex flex-row gap-2 justify-end'}>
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
				</form>
			</div>
		</div>
	</div>
}

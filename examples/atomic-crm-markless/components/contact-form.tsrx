// acrm/contacts/ContactCreate.tsx, ContactEdit.tsx: ContactInputs (components/contact-inputs.tsrx) in a form card with
// Cancel and Save. `contactsave` gets the record to write.
import { ContactInputs } from './contact-inputs.tsrx';
import { CircleXIcon } from './icons/circle-x.tsrx';
import { SaveIcon } from './icons/save.tsrx';
import { notifyInvalid } from '../lib/notify.ts';
import { checkContact } from '../lib/contact-form.ts';
import type { Row } from '../lib/data.ts';
import { pictureFromForm } from '../lib/picture.ts';
import { button, card, cardContent } from '../lib/ui.ts';

const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';

export function ContactForm({ contact, sales, companyName, meId, formId }: { contact: Row; sales: { value: string; label: string }[]; companyName: string; meId: number; formId: string }) @{
	const validate = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const record = checkContact(form, formId);
		if (!record) {
			notifyInvalid();
			return;
		}
		const avatar = await pictureFromForm(form, 'avatar');
		form.dispatchEvent(new CustomEvent('contactsave', { bubbles: true, detail: avatar === undefined ? record : { ...record, avatar } }));
	};

	<form id={formId} class={formId === 'contact-edit' ? 'flex flex-1 flex-col gap-4' : undefined} onSubmit={validate}>
		<div data-slot="card" data-size="default" class={card()}>
			<div data-slot="card-content" class={cardContent()}>
				<ContactInputs contact={contact} sales={sales} companyName={companyName} meId={meId} formId={formId} />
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
}

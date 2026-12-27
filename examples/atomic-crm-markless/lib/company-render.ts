// The company autocomplete's options (acrm/companies/AutocompleteCompanyInput.tsx), drawn as cmdk draws them
// (see lib/render.ts): `data-id` on a company, `data-create` on "Create <text>".
import { drawHtml, esc } from './render.ts';
import { command } from './ui.ts';

export interface Option {
	readonly id: number;
	readonly name: string;
}

const CHECK = (on: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check mr-2 h-4 w-4 ${on ? 'opacity-100' : 'opacity-0'}" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
const item = (attribute: string, on: boolean, text: string) => `<div role="option" data-slot="command-item" cmdk-item="" aria-selected="false" data-selected="false" class="${esc(command.item)}" ${attribute}>${CHECK(on)}${esc(text)}</div>`;

/** The companies found, the chosen one ticked, then "Create <text>". */
export const drawCompanies = drawHtml((view: { options: Option[]; chosen: number | null; hint?: boolean; asked?: boolean }, create: string) => {
	// Nothing is said of a list that is still on its way.
	if (view?.asked) return '';
	const rows = (view?.options ?? []).map((o) => item(`id="company-option-${o.id}" data-id="${o.id}"`, o.id === view.chosen, o.name)).join('') + (create ? item('data-create=""', false, `Create ${create}`) : view?.hint ? item('aria-disabled="true" data-disabled="true"', false, 'Start typing to create a new company') : '');
	return rows ? `<div data-slot="command-group" class="${command.group}" cmdk-group="" role="presentation"><div cmdk-group-items="" role="group">${rows}</div></div>` : '<div data-slot="command-empty" class="py-6 text-center text-sm" role="presentation">No matching item found.</div>';
});

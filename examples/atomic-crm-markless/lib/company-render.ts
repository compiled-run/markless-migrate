// The company autocomplete's options (acrm/companies/AutocompleteCompanyInput.tsx), drawn as cmdk draws them
// (see lib/render.ts): `data-id` on a company, `data-create` on "Create <text>".
import { drawHtml, esc } from './render.ts';
import { command } from './ui.ts';

export interface Option {
	readonly id: number;
	readonly name: string;
}

const ITEM = command.item;
export const drawCompanies = drawHtml((list: Option[], create: string) =>
	(list ?? []).map((o) => `<div role="option" data-slot="command-item" class="${esc(ITEM)}" data-id="${o.id}">${esc(o.name)}</div>`).join('') +
	(create ? `<div role="option" data-slot="command-item" class="${esc(ITEM)}" data-create="">Create ${esc(create)}</div>` : ''),
);

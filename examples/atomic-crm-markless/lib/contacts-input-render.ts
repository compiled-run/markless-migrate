// The contacts multi autocomplete's chips and option list (acrm/contacts/AutocompleteContactInput.tsx over the kit's
// AutocompleteArrayInput, options drawn by misc/ContactOption.tsx), drawn as cmdk draws them (see lib/render.ts).
import type { Row } from './data.ts';
import { contactPosition } from './deals.ts';
import { drawHtml, esc } from './render.ts';
import { avatar, avatarFallback, avatarImage, badge, command } from './ui.ts';

export interface ContactChoice {
	readonly id: number;
	readonly name: string;
	readonly first: string;
	readonly last: string;
	readonly avatar: string | null;
	readonly position: string;
}

/** A contact row as the pickers show it. */
export const contactChoice = (c: Row): ContactChoice => ({
	id: c.id,
	name: `${c.first_name ?? ''} ${c.last_name ?? ''}`,
	first: String(c.first_name ?? '').charAt(0).toUpperCase(),
	last: String(c.last_name ?? '').charAt(0).toUpperCase(),
	avatar: (c.avatar?.src as string | undefined) ?? null,
	position: contactPosition(c),
});

const X = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x h-3 w-3" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>';
const ITEM = `${command.item.replace('cursor-default ', '')} cursor-pointer`;
const GROUP = 'p-1 text-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground h-full overflow-auto';

/** ui/avatar.tsx: the initials until the picture has loaded (lib/render.ts swaps them), and for good if it does not. */
export const avatarHtml = (src: string | null, first: string, second: string, cls: string, fallbackCls: string) =>
	`<span data-slot="avatar" data-size="default" class="${esc(avatar(cls))}"><span data-slot="avatar-fallback" class="${esc(avatarFallback(first + second, fallbackCls))}">${esc(first)}${esc(second)}</span>${src ? `<img alt="" data-slot="avatar-image" role="presentation" class="${esc(avatarImage())}" src="${esc(src)}" hidden>` : ''}</span>`;

/** The chosen items, as outline badges with a remove button (`data-remove` holds the id). */
export const drawChips = drawHtml((chosen: { id: number | string; name: string }[], _unused: number) =>
	(chosen ?? [])
		.map((c) => `<span data-slot="badge" data-variant="outline" class="${esc(badge('outline'))}">${esc(c.name)}<button type="button" data-remove="${esc(c.id)}" class="ml-1 rounded-full outline-none ring-offset-background focus:ring-2 focus:ring-ring focus:ring-offset-2"><span class="sr-only">Remove</span>${X}</button></span>`)
		.join(''),
);

/** A plain option list (`data-id` on each), as the kit's AutocompleteArrayInput draws choices. */
export const drawChoices = drawHtml((view: { open: boolean; options: { id: string; name: string }[] }, _unused: number) => {
	if (!view?.open || !view.options.length) return '';
	const rows = view.options.map((c) => `<div data-slot="command-item" class="${esc(ITEM)}" cmdk-item="" role="option" aria-disabled="false" aria-selected="false" data-disabled="false" data-selected="false" data-id="${esc(c.id)}">${esc(c.name)}</div>`);
	return `<div class="absolute top-2 z-10 w-full rounded-md border bg-popover text-popover-foreground shadow-md outline-none animate-in"><div data-slot="command-group" class="${GROUP}" cmdk-group="" role="presentation"><div cmdk-group-items="" role="group">${rows.join('')}</div></div></div>`;
});

/** The options under the input (`data-id` on a contact, `data-create` on "Create <text>"), or nothing when closed. */
export const drawOptions = drawHtml((view: { open: boolean; options: ContactChoice[]; query: string }, _unused: number) => {
	if (!view?.open) return '';
	const rows = view.options.map(
		(c) =>
			`<div data-slot="command-item" class="${esc(ITEM)}" cmdk-item="" role="option" aria-disabled="false" aria-selected="false" data-disabled="false" data-selected="false" data-id="${c.id}"><div class="flex flex-row gap-4 items-center justify-start whitespace-normal text-left">${avatarHtml(c.avatar, c.first, c.last, 'w-10 h-10', 'text-sm')}<div class="flex flex-col items-start gap-1"><span>${esc(c.name)}</span><span class="text-xs text-muted-foreground">${esc(c.position)}</span></div></div></div>`,
	);
	if (view.query.trim()) rows.push(`<div data-slot="command-item" class="${esc(ITEM)}" cmdk-item="" role="option" aria-disabled="false" aria-selected="false" data-disabled="false" data-selected="false" data-create="">Create ${esc(view.query.trim())}</div>`);
	else rows.push(`<div data-slot="command-item" class="${esc(ITEM)}" cmdk-item="" role="option" aria-disabled="true" aria-selected="false" data-disabled="true" data-selected="false">Start typing to create a new contact</div>`);
	return `<div class="absolute top-2 z-10 w-full rounded-md border bg-popover text-popover-foreground shadow-md outline-none animate-in"><div data-slot="command-group" class="${GROUP}" cmdk-group="" role="presentation"><div cmdk-group-items="" role="group">${rows.join('')}</div></div></div>`;
});

const CHECK = (on: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check mr-2 h-4 w-4 ${on ? 'opacity-100' : 'opacity-0'}" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
/** The merge dialog's target list (admin/autocomplete-input.tsx's CommandList in its popover): the contacts found, or
 * "No matching item found." */
export const drawMergeOptions = drawHtml((view: { open: boolean; options: ContactChoice[]; query: string }, chosen: ContactChoice | null) => {
	if (!view?.open) return '';
	if (!view.options.length) return '<div data-slot="command-empty" class="py-6 text-center text-sm" role="presentation">No matching item found.</div>';
	const rows = view.options.map((c) => `<div data-slot="command-item" class="${esc(command.item)}" cmdk-item="" role="option" aria-disabled="false" aria-selected="false" data-disabled="false" data-selected="false" data-id="${c.id}">${CHECK(c.id === chosen?.id)}${contactOptionHtml(c)}</div>`);
	return `<div data-slot="command-group" class="${GROUP}" cmdk-group="" role="presentation"><div cmdk-group-items="" role="group">${rows.join('')}</div></div>`;
});

/** misc/ContactOption.tsx as HTML (the merge dialog's chosen target), or the picker's "Search" when none. */
export const contactOptionHtml = (c: ContactChoice) =>
	`<div class="flex flex-row gap-4 items-center justify-start whitespace-normal text-left">${avatarHtml(c.avatar, c.first, c.last, 'w-10 h-10', 'text-sm')}<div class="flex flex-col items-start gap-1"><span>${esc(c.name)}</span><span class="text-xs text-muted-foreground">${esc(c.position)}</span></div></div>`;
export const drawChosen = drawHtml((chosen: ContactChoice | null, _unused: number) => (chosen ? contactOptionHtml(chosen) : '<span class="text-muted-foreground">Search</span>'));

/** What a merge moves (ContactMergeButton.tsx), as the dialog lists it. */
export const drawMergeSummary = drawHtml((lines: string[], _unused: number) =>
	(lines ?? []).length ? lines.map((l) => `<li>• ${esc(l)}</li>`).join('') : '<li class="text-muted-foreground/60">No additional data to merge</li>',
);

export interface Currency {
	readonly id: string;
	readonly name: string;
}
/** The settings' currencies: the chosen one is ticked. */
export const drawCurrencies = drawHtml((options: Currency[], chosen: string) => {
	if (!options?.length) return '<div data-slot="command-empty" class="py-6 text-center text-sm" role="presentation">No matching item found.</div>';
	const rows = options.map((c) => `<div data-slot="command-item" class="${esc(command.item)}" cmdk-item="" role="option" aria-disabled="false" aria-selected="false" data-disabled="false" data-selected="false" data-id="${esc(c.id)}">${CHECK(c.id === chosen)}${esc(c.name)}</div>`);
	return `<div data-slot="command-group" class="${GROUP.replace(' h-full overflow-auto', '')} overflow-hidden" cmdk-group="" role="presentation"><div cmdk-group-items="" role="group">${rows.join('')}</div></div>`;
});

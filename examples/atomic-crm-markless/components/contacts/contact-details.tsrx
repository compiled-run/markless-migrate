// What a contact's page tells of the contact, in the aside on a desktop (ContactAside.tsx) and under Details on a phone
// (ContactShow.tsx): ContactPersonalInfo.tsx, ContactBackgroundInfo.tsx, TagsListEdit.tsx with tags/TagChip.tsx, and the
// phone's own status control (ContactStatusSelector on a phone: a native select under the kit's trigger).
// The rows' clicks are read off `data-*` attributes: where the browser draws them they do not get their item (LOG M28).
import { computed, state } from '@markless/core';
import { SquarePenIcon } from '../icons/square-pen.tsrx';
import { GenderIcon } from '../gender-icon.tsrx';
import { LinkedinIcon } from '../icons/linkedin.tsrx';
import { PlusIcon } from '../icons/plus.tsrx';
import { TagDialog } from '../tag-dialog.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { hexToRgb } from '../../lib/contacts.ts';
import type { contactPage } from '../../lib/contact-show.ts';
import { update } from '../../lib/data.ts';
import { badge, button, menu } from '../../lib/ui.ts';

export type ContactView = Awaited<ReturnType<typeof contactPage>>;

/** Copies the address and shows a check mark for two seconds. */
const copy = (event: MouseEvent) => {
	const el = (event.target as Element).closest<HTMLElement>('[data-copy]')!;
	void navigator.clipboard?.writeText(el.dataset.copy!);
	const show = (done: boolean) => {
		const [mail, check] = el.querySelectorAll('svg');
		mail!.toggleAttribute('hidden', done);
		check!.toggleAttribute('hidden', !done);
	};
	show(true);
	setTimeout(() => show(false), 2000);
};

export function ContactPersonalInfo({ view }: { view: ContactView }) @{
	<div>
		<div class="flex gap-2 flex-col gap-y-0">
			@for (const e of view.emails; key e.key) {
				<div class="flex flex-row items-center gap-x-2 py-1 min-h-6">
					<button type="button" title="Copy" class="text-muted-foreground hover:text-foreground transition-colors cursor-pointer" data-copy={e.email} onClick={(event: MouseEvent) => copy(event)}>
						<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-mail w-4 h-4" aria-hidden="true"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><rect x="2" y="4" width="20" height="16" rx="2" /></svg>
						<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check w-4 h-4 text-green-500" aria-hidden="true" hidden={true}><path d="M20 6 9 17l-5-5" /></svg>
					</button>
					<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
						<a class="underline hover:no-underline" href={`mailto:${e.email}`}>{e.email}</a>
					</div>
				</div>
			}
		</div>
		@if (view.newsletter) {
			<p class="pl-6 py-1 text-sm text-muted-foreground">Has newsletter</p>
		}
		<div hidden={!view.linkedin} class="flex flex-row items-center gap-x-2 py-1 min-h-6">
			<LinkedinIcon cls="w-4 h-4 text-muted-foreground" />
			<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
				<a class="underline hover:no-underline text-sm text-muted-foreground" href={view.linkedin} target="_blank" rel="noopener noreferrer" title={view.linkedin}>LinkedIn</a>
			</div>
		</div>
		<div class="flex gap-2 flex-col gap-y-0">
			@for (const p of view.phones; key p.key) {
				<div class="flex flex-row items-center gap-x-2 py-1 min-h-6">
					<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-phone w-4 h-4 text-muted-foreground" aria-hidden="true"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" /></svg>
					<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
						<a class="underline hover:no-underline" href={p.href}>{p.number}</a>
						<span class="text-muted-foreground" hidden={p.type === 'Other'}>{p.type}</span>
					</div>
				</div>
			}
		</div>
		<div hidden={!view.gender} class="flex flex-row items-center gap-x-2 py-1 min-h-6">
			<GenderIcon gender={view.genderValue} />
			<div class="flex flex-wrap gap-x-2 gap-y-0 text-sm">
				<div>{view.gender}</div>
			</div>
		</div>
	</div>
}

export function ContactBackgroundInfo({ view }: { view: ContactView }) @{
	<div>
		@if (view.background) {
			<div class="pb-2 text-sm"><span>{view.background}</span></div>
		}
		<div class="text-muted-foreground md:py-0.5"><span class="text-sm">{view.addedOn}</span></div>
		<div class="text-muted-foreground md:py-0.5"><span class="text-sm">{view.lastActivity}</span></div>
		<div class="inline-flex text-muted-foreground text-sm md:py-0.5">{view.followedBy}</div>
	</div>
}

export function ContactTags({ view }: { view: ContactView }) @{
	let tagMenu = state(false);
	/** The contact's tags as chosen here, until they are loaded with it. */
	let chosen = state<number[] | null>(null);
	const all = computed(() => [...view.tags, ...view.otherTags].sort((a, b) => a.name.localeCompare(b.name)));
	const ids = computed(() => chosen ?? view.tags.map((tag) => tag.id));
	const tags = computed(() => all.filter((tag) => ids.includes(tag.id)));
	const others = computed(() => all.filter((tag) => !ids.includes(tag.id)));
	const save = async (next: number[]) => {
		chosen = next;
		try {
			await update('contacts', view.contact.id, { tags: next });
		} finally {
			chosen = null;
		}
	};
	const chip = (event: MouseEvent) => {
		const el = (event.target as Element).closest<HTMLElement>('[data-tag]');
		if (!el) return;
		const id = Number(el.dataset.tag);
		if ((event.target as Element).closest('[data-unlink]')) return save(ids.filter((t) => t !== id));
		else document.querySelector('[data-tag-dialog]')?.dispatchEvent(new CustomEvent('opentag', { detail: { id, name: el.dataset.tagName, color: el.dataset.tagColor } }));
	};
	const add = (event: MouseEvent) => {
		const id = Number((event.target as Element).closest<HTMLElement>('[data-add]')?.dataset.add);
		if (!id) return;
		tagMenu = false;
		return save([...ids, id]);
	};
	const saved = (event: Event) => {
		const { id, created } = (event as CustomEvent<{ id: number; created: boolean }>).detail;
		if (created) return save([...ids, id]);
	};

	<span style="display: contents;" onTagsaved={saved}>
		<div class="flex flex-wrap gap-2" onClick={chip}>
			@for (const tag of tags; key tag.id) {
				<div>
					<div class="text-black inline-flex items-center gap-1 px-4 md:px-2 py-2 md:py-1 text-sm md:text-xs rounded-md cursor-pointer hover:opacity-80 transition-opacity" style={tag.style} data-tag={String(tag.id)} data-tag-name={tag.name} data-tag-color={tag.color}>
						{tag.name}
						<button class="transition-colors p-0 ml-1 cursor-pointer" data-unlink="">
							<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x w-4 h-4 md:w-3 md:h-3" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
						</button>
					</div>
				</div>
			}
			<div>
				<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={tagMenu ? 'true' : 'false'} id="add-tag-trigger" class={button('outline', 'sm', 'h-9 md:h-6 cursor-pointer')} onClick={() => {
					tagMenu = !tagMenu;
					if (tagMenu) placePopup('add-tag-trigger', 'add-tag-pos', 'bottom', 'center');
				}}>
					<PlusIcon cls="w-4 h-4 md:w-3 md:h-3 mr-1" />
					Add tag
				</button>
			</div>
		</div>
		<TagDialog />
		@if (tagMenu) {
			<div data-base-ui-portal="">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (tagMenu = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="add-tag-pos">
					<div data-side="bottom" data-align="center" data-open="" tabindex="-1" role="menu" aria-labelledby="add-tag-trigger" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (tagMenu = false)}>
						<div role="presentation" onClick={add}>
						@for (const tag of others; key tag.id) {
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} data-add={String(tag.id)}>
								<span data-slot="badge" data-variant="secondary" class={badge('secondary', 'text-sm md:text-xs font-normal text-black')} style={tag.style}>{tag.name}</span>
							</div>
						}
						</div>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => {
							tagMenu = false;
							document.querySelector('[data-tag-dialog]')?.dispatchEvent(new CustomEvent('opentag', { detail: null }));
						}}>
							<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'sm', 'w-full justify-start p-0 cursor-pointer text-base md:text-sm')}>
								<SquarePenIcon cls="w-4 h-4 md:w-3 md:h-3 mr-2" />
								Create new tag
							</button>
						</div>
					</div>
				</div>
			</div>
		}
	</span>
}

const labelOf = (choices: ContactView['noteStatuses'], value: string) => choices?.find((s) => s.value === value)?.label ?? 'None';
const dotOf = (choices: ContactView['noteStatuses'], value: string) => `background-color: ${hexToRgb(choices?.find((s) => s.value === value)?.color ?? '#000000')};`;

export function ContactStatusSelect({ view }: { view: ContactView }) @{
	let value = state(view.statusValue);
	// State, not the prop: after the page is read again a change finds it gone (LOG M28).
	let choices = state(view.noteStatuses);
	const change = async (event: Event) => {
		const was = value;
		const next = (event.target as HTMLSelectElement).value;
		value = next;
		try {
			await update('contacts', view.contact.id, { status: next || null });
		} catch (error) {
			value = was;
			throw error;
		}
	};

	<div class="[&_button]:w-auto">
		<div class="relative w-full">
			<div aria-hidden="true" class="border-input flex w-full items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs h-9">
				<span class="flex items-center gap-2 line-clamp-1">
					<span hidden={!value} class="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={dotOf(choices, value)}></span>
					{labelOf(choices, value)}
				</span>
				<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down size-4 opacity-50 shrink-0" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
			</div>
			<select aria-label="Status" class="absolute inset-0 opacity-0 w-full h-full cursor-pointer" onChange={change}>
				<option value="" selected={!value}>None</option>
				@for (const s of choices; key s.value) {
					<option value={s.value} selected={s.value === value}>{s.label}</option>
				}
			</select>
		</div>
	</div>
}

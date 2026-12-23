// acrm/tags/TagDialog.tsx with TagForm.tsx and RoundButton.tsx: a tag's name and one of ten colours, for a new tag
// (TagCreateModal) or an existing one (TagEditModal). Opened by `opentag` on [data-tag-dialog] ({ id, name, color }, or
// nothing for a new tag); it saves the tag, then tells its page with `tagsaved` ({ id, created }).
import { detached } from '../lib/refresh.ts';
import { state } from '@markless/core';
import { closestHome } from '../lib/popups.ts';
import { SaveIcon } from './icons/save.tsrx';
import { XIcon } from './icons/x.tsrx';
import { hexToRgb } from '../lib/contacts.ts';
import { update } from '../lib/data.ts';
import { field } from '../lib/forms.ts';
import { createTag, TAG_COLORS } from '../lib/tags.ts';
import { button, dialog, input } from '../lib/ui.ts';

const LABEL = 'flex items-center gap-2 text-sm leading-none font-medium text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50';

export function TagDialog() @{
	let open = state(false);
	let id = state<number | null>(null);
	let name = state('');
	let color = state(TAG_COLORS[0]!);
	let saving = state(false);
	const show = (event: Event) => {
		const tag = (event as CustomEvent<{ id: number; name: string; color: string } | null>).detail;
		id = tag?.id ?? null;
		name = tag?.name ?? '';
		color = tag?.color ?? TAG_COLORS[0]!;
		saving = false;
		open = true;
	};
	const pick = (event: MouseEvent) => {
		const chosen = (event.target as Element).closest<HTMLElement>('[data-color]')?.dataset.color;
		if (chosen) color = chosen;
	};
	const save = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const data = { name: field(form, 'tag_name').trim(), color };
		if (!data.name) return;
		const host = closestHome(form, '[data-tag-dialog]')!;
		const known = id;
		saving = true;
		detached(async () => {
			try {
				const saved = known === null ? await createTag(data.name, data.color) : known;
				if (known !== null) await update('tags', known, data);
				open = false;
				host.dispatchEvent(new CustomEvent('tagsaved', { bubbles: true, detail: { id: saved, created: known === null } }));
			} finally {
				saving = false;
			}
		});
	};

	<span style="display: contents;" data-tag-dialog="" onOpentag={show}>
		@if (open) {
			<div data-base-ui-portal="" data-slot="dialog-portal">
				<div role="presentation" data-base-ui-inert="" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
				<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={() => (open = false)}></div>
				<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content('sm:max-w-lg')} aria-labelledby="tag-dialog-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
					<div data-slot="dialog-header" class={dialog.header}>
						<h2 id="tag-dialog-title" data-slot="dialog-title" class={dialog.title}>{id === null ? 'Create a new tag' : 'Edit tag'}</h2>
					</div>
					<form onSubmit={save}>
						<div class="space-y-4 py-4">
							<div class="space-y-2">
								<label data-slot="label" class={LABEL} for="tag-name">Tag name</label>
								<input id="tag-name" data-slot="input" data-autofocus="true" placeholder="Enter tag name" class={input()} name="tag_name" value={name} onInput={(event: InputEvent) => (name = (event.target as HTMLInputElement).value)} />
							</div>
							<div class="space-y-2">
								<label data-slot="label" class={LABEL}>Color</label>
								<div class="flex flex-wrap" onClick={pick}>
									@for (const c of TAG_COLORS; key c) {
										<button type="button" data-color={c} class={`w-8 h-8 rounded-full inline-block m-1 transition-all ${c === color ? 'ring-2 ring-gray-500 ring-offset-1' : ''}`} style={`background-color: ${hexToRgb(c)};`}></button>
									}
								</div>
							</div>
						</div>
						<div class="flex justify-end gap-2 pt-4">
							<button type="submit" tabindex="0" data-slot="button" disabled={!name.trim() || saving} class={button('outline', 'default', 'text-primary cursor-pointer')}>
								<SaveIcon />
								Save
							</button>
						</div>
					</form>
					<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={() => (open = false)}>
						<XIcon />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
		}
	</span>
}

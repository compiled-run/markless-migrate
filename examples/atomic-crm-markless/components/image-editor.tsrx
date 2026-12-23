// acrm/misc/ImageEditorField.tsx: the picture with "Change", opening "Upload and resize image" (drop or pick a file,
// crop it, "Update Image" or "Delete"). The result goes to the hidden field `name` (lib/picture.ts), and to the page as
// a bubbling `picturechange` (detail: the picture, or null) where a change is saved at once.
import { state } from '@markless/core';
import { Avatar } from './avatar.tsrx';
import { XIcon } from './icons/x.tsrx';
import { t } from '../lib/i18n.ts';
import { croppedPicture, editorSoon, imageEditor, type Picture } from '../lib/image-editor.ts';
import { avatar, avatarImage, button, cn, dialog } from '../lib/ui.ts';

const ROUND = '[data-round="true"] :is(.cropper-crop-box, .cropper-view-box) { border-radius: 50%; }';
const BUTTON = 'items-center cursor-pointer rounded outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
const HIDDEN = 'border: 0px; clip: rect(0px, 0px, 0px, 0px); clip-path: inset(50%); height: 1px; margin: 0px -1px -1px 0px; overflow: hidden; padding: 0px; position: absolute; width: 1px; white-space: nowrap;';

/** The dialog, mounted while open. */
function ImageEditorDialog({ id, src, round }: { id: string; src: string; round: boolean }) @{
	const send = (type: string, detail?: Picture | null) => document.getElementById(id)?.dispatchEvent(new CustomEvent(type, { detail }));
	const close = () => send('editorclose');
	const update = () => {
		const picture = croppedPicture(document.getElementById(`${id}-body`)!);
		if (picture) send('editorsave', picture);
	};

	<div data-base-ui-portal="" data-slot="dialog-portal">
		<style>{ROUND}</style>
		<div role="presentation" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content('')} aria-labelledby={`${id}-title`} style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			<div data-slot="dialog-header" class={dialog.header}>
				<h2 id={`${id}-title`} data-slot="dialog-title" class={dialog.title}>{t('crm.image_editor.title')}</h2>
			</div>
			<div id={`${id}-body`} class="flex flex-col gap-2 justify-center" data-src={src || undefined} data-round={round ? 'true' : 'false'} attach={imageEditor}>
				<div data-drop="" role="presentation" tabindex="0" class="flex flex-row justify-center bg-gray-50 cursor-pointer p-4 border-2 border-dashed border-gray-300 rounded-lg hover:bg-gray-100 transition-colors">
					<input accept="image/jpeg,.jpeg,.png" tabindex="-1" type="file" style={HIDDEN} />
					<p class="text-gray-600">{t('crm.image_editor.drop_hint')}</p>
				</div>
				<div data-crop="" hidden></div>
			</div>
			<div data-slot="dialog-footer" class={dialog.footer}>
				<button type="button" tabindex="0" data-slot="button" class={button('default')} onClick={update}>{t('crm.image_editor.update_image')}</button>
				<button type="button" tabindex="0" data-slot="button" class={button('destructive')} onClick={() => send('editorsave', null)}>{t('ra.action.delete')}</button>
			</div>
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
	</div>
}

export function ImageEditor({ id, name, src, round, first, second, size, link, linkCls, background, fresh, cls }: { cls?: string; id: string; name: string; src: string; round: boolean; first: string; second: string; size: string; link: 'right' | 'bottom' | 'none'; linkCls: string; background: string; fresh?: boolean }) @{
	let open = state(false);
	let changed = state(false);
	let shown = state(src);
	/** What the dialog starts with: `fresh`, on the settings' logos, nothing until one is chosen (the original looks for a picture where only its address is). */
	let editing = state(fresh ? '' : src);
	// Shown and hidden, not `@if`s: in the contact drawer, itself drawn in the browser, a nested `@if` here failed at
	// run time with `Unknown async symbol` (LOG M26).
	let circle = state(round);
	const change = (event: Event) => {
		const picture = (event as CustomEvent<Picture | null>).detail ?? null;
		changed = true;
		shown = picture?.src ?? '';
		editing = shown;
		open = false;
		const el = document.getElementById(id)!;
		el.querySelector<HTMLInputElement>('input[data-picture]')!.value = JSON.stringify(picture);
		el.dispatchEvent(new CustomEvent('picturechange', { bubbles: true, detail: picture }));
	};

	<div id={id} style="display: contents;" attach={editorSoon} onEditorclose={() => (open = false)} onEditorsave={change}>
		<button type="button" aria-label="Change" class={cn(link === 'right' ? `flex flex-row gap-2 ${BUTTON}` : `flex flex-col gap-1 ${BUTTON}`, cls)} onClick={() => (open = true)}>
			<div class={background ? 'rounded p-4' : 'rounded p-0'} style={`background-color: ${background || 'transparent'};`}>
				<img hidden={circle} class="object-cover" alt="" src={shown || undefined} style={size} />
				<span hidden={!circle || changed}><Avatar src={src || null} first={first} second={second} size={size} /></span>
				<span hidden={!circle || !changed} data-slot="avatar" data-size="default" class={avatar()} style={size}><img data-slot="avatar-image" alt="" class={avatarImage()} src={shown || undefined} /></span>
			</div>
			<span hidden={link === 'none'} class={linkCls}>Change</span>
		</button>
		<input type="hidden" name={name} data-picture="" />
		@if (open) {
			<ImageEditorDialog id={id} src={editing} round={circle} />
		}
	</div>
}

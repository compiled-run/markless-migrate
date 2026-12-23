// The picture editor's drop zone and cropper (acrm/misc/ImageEditorField.tsx: react-dropzone and Cropper.js, the same
// Cropper.js here), on the dialog's element. The library is fetched when a dialog opens.
import type Cropper from 'cropperjs';

/** On a picture that can be changed: the library comes while the page is at rest, so the dialog opens with the picture in it. */
export const editorSoon = () => {
	const fetch = () => void import('cropperjs').catch(() => {});
	const wait = setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(fetch) : fetch()), 800);
	return () => clearTimeout(wait);
};

const MAX_AVATAR_SIZE = 256;
const editors = new WeakMap<Element, { cropper?: Cropper; name: string }>();

/** Behaviour on the dialog's body: `data-src` is the picture to start from (Markless M10: no props here). */
export const imageEditor = (el: HTMLElement) => {
	const editor: { cropper?: Cropper; name: string } = { name: el.dataset.src ?? '' };
	editors.set(el, editor);
	const zone = el.querySelector<HTMLElement>('[data-drop]')!;
	const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
	const area = el.querySelector<HTMLElement>('[data-crop]')!;
	let url = '';
	let gone = false;
	let turn = 0;
	const show = async (src: string) => {
		// The last picture asked for wins: the first one can still wait for the library when a file is picked.
		const mine = ++turn;
		const { default: Cropper } = await import('cropperjs');
		if (gone || mine !== turn) return;
		editor.cropper?.destroy();
		area.hidden = false;
		area.replaceChildren(Object.assign(document.createElement('img'), { alt: 'picture', src, style: 'opacity: 0; max-width: 100%;' }));
		editor.cropper = new Cropper(area.querySelector('img')!, { aspectRatio: 1, guides: false, cropBoxResizable: false });
	};
	const take = (files: FileList | null | undefined) => {
		const file = [...(files ?? [])].find((f) => /^image\/(jpeg|png)$/.test(f.type));
		if (!file) return;
		if (url) URL.revokeObjectURL(url);
		url = URL.createObjectURL(file);
		editor.name = file.name;
		void show(url);
	};
	const pick = () => input.click();
	const key = (event: KeyboardEvent) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		pick();
	};
	const over = (event: DragEvent) => event.preventDefault();
	const drop = (event: DragEvent) => {
		event.preventDefault();
		take(event.dataTransfer?.files);
	};
	const change = () => {
		take(input.files);
		input.value = '';
	};
	zone.addEventListener('click', pick);
	zone.addEventListener('keydown', key);
	zone.addEventListener('dragover', over);
	zone.addEventListener('drop', drop);
	input.addEventListener('click', (event) => event.stopPropagation());
	input.addEventListener('change', change);
	if (el.dataset.src) void show(el.dataset.src);
	return () => {
		gone = true;
		editor.cropper?.destroy();
		if (url) URL.revokeObjectURL(url);
		editors.delete(el);
	};
};

export interface Picture {
	readonly src: string;
	readonly title: string;
}

/** The picture as cropped in the editor on `el` (a `data-round` one at most 256 px), or null when there is none. */
export function croppedPicture(el: HTMLElement): Picture | null {
	const editor = editors.get(el);
	const cropper = editor?.cropper;
	if (!cropper) return null;
	const { width, height } = cropper.getData();
	const canvas = cropper.getCroppedCanvas(el.dataset.round === 'true' ? { width: Math.min(width, MAX_AVATAR_SIZE), height: Math.min(height, MAX_AVATAR_SIZE), imageSmoothingQuality: 'high' } : undefined);
	return canvas ? { src: canvas.toDataURL(), title: editor!.name } : null;
}

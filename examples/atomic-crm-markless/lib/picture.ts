// What a form's picture editor (components/image-editor.tsrx) leaves to save: its hidden field `name` is empty while
// the picture is untouched, `null` once deleted, else the new picture, which is uploaded here as the original's data
// provider does before a write (`uploadToBucket`).
import { uploadFile } from './data.ts';
import { field } from './forms.ts';
import type { Picture } from './image-editor.ts';

export interface StoredPicture {
	readonly src: string;
	readonly title: string;
	readonly path: string;
	readonly type: string;
}

export async function storePicture(picture: Picture): Promise<StoredPicture> {
	const blob = await (await fetch(picture.src)).blob();
	const stored = await uploadFile(new File([blob], picture.title, { type: blob.type }));
	// Fetched while the record is saved, so that the page drawn again has it at once.
	new Image().src = stored.src;
	return { title: picture.title, ...stored };
}

/** `undefined`: leave the record's picture as it is. */
export async function pictureFromForm(form: HTMLFormElement, name: string): Promise<StoredPicture | null | undefined> {
	const value = field(form, name);
	if (!value) return undefined;
	const picture = JSON.parse(value) as Picture | null;
	return picture ? storePicture(picture) : null;
}

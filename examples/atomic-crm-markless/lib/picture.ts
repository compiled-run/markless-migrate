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

/** Held: let go, the browser may ask for it again. */
let ahead: HTMLImageElement;
/** Fetched while the record is saved, so that the page drawn with it has it at once, and the one before stands until then. */
export const pictureAhead = (src: string): Promise<void> => {
	ahead = new Image();
	ahead.src = src;
	return ahead.decode().catch(() => {});
};

/** The file a data URL holds. */
function fileOf({ src, title }: Picture): File {
	const [, type, data] = /^data:([^;,]*)(?:;[^,]*)?,(.*)$/s.exec(src)!;
	return new File([Uint8Array.from(atob(data!), (char) => char.charCodeAt(0))], title, { type: type! });
}

/** Sent before anything is waited for: the save that follows is then of the same press, and the page is read again after both. */
export async function storePicture(picture: Picture): Promise<StoredPicture> {
	const stored = await uploadFile(fileOf(picture));
	void pictureAhead(stored.src);
	return { title: picture.title, ...stored };
}

/** `undefined`: leave the record's picture as it is. */
export async function pictureFromForm(form: HTMLFormElement, name: string): Promise<StoredPicture | null | undefined> {
	const value = field(form, name);
	if (!value) return undefined;
	const picture = JSON.parse(value) as Picture | null;
	return picture ? storePicture(picture) : null;
}

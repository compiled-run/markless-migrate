export type ImageRow = { key: number; stored: { id: string; objectKey: string; altText: string } };
type NoteImages = { readonly images: ReadonlyArray<{ readonly id: string; readonly altText: string | null; readonly objectKey: string }> } | null;

/** The editor's image rows as the note has them, one empty row for none; each time it is asked, rows of their own. */
export function imageRows(note: NoteImages, firstKey: number): ImageRow[] {
	if (!note?.images.length) return [{ key: firstKey, stored: { id: '', objectKey: '', altText: '' } }];
	return note.images.map((image, i) => ({ key: firstKey + i, stored: { id: image.id, objectKey: image.objectKey, altText: image.altText ?? '' } }));
}

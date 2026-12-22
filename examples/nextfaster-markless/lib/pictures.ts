// The original's next/image: each picture at its drawn width, and at twice that for sharp screens.
const TWICE = { 48: 96, 256: 640 } as const;
export const PICTURE_WIDTHS: readonly number[] = [48, 96, 256, 640];

/** `image_url` names a picture in the shop's store; only its file name is used, so a page can ask for nothing else. */
const address = (imageUrl: string) =>
	`/api/picture/${encodeURIComponent(imageUrl.slice(imageUrl.lastIndexOf('/') + 1))}`;

export function pictureSrc(imageUrl: string | null, width: 48 | 256): string {
	return imageUrl ? `${address(imageUrl)}?w=${TWICE[width]}` : '/placeholder.svg';
}

export function pictureSet(imageUrl: string | null, width: 48 | 256): string {
	return imageUrl
		? `${address(imageUrl)}?w=${width} 1x, ${address(imageUrl)}?w=${TWICE[width]} 2x`
		: '';
}

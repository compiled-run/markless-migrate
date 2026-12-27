import { imgSet, noteImgSrc } from '../lib/img.ts';

/** One image of a note, linked to the stored file. */
export function NoteImage({ objectKey, altText }: { readonly objectKey: string; readonly altText: string }) @{
	const image = imgSet(noteImgSrc(objectKey), 512, 512);

	<a href={noteImgSrc(objectKey)}>
		<picture>
			<source width="512" height="512" srcset={image.sources[0]!.srcset} sizes="512px" type="image/avif" />
			<source width="512" height="512" srcset={image.sources[1]!.srcset} sizes="512px" type="image/webp" />
			<img
				width="512"
				height="512"
				loading="lazy"
				decoding="async"
				fetchpriority="low"
				src={image.src}
				alt={altText}
				class="size-32 rounded-lg object-cover"
				style="background-repeat:no-repeat"
			/>
		</picture>
	</a>
}

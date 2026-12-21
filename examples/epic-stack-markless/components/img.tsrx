import { imgSet } from '../lib/img.ts';

/** The original's openimg <Img>: a <picture> with avif and webp sources. */
export function Img({ src, width, height, alt, class: className, fit, hidden = false, aboveFold = false }: {
	readonly src: string;
	readonly width: number;
	readonly height: number;
	readonly alt?: string;
	readonly class?: string;
	readonly fit?: string;
	readonly hidden?: boolean;
	readonly aboveFold?: boolean;
}) @{
	const set = imgSet(src, width, height, fit);

	<picture>
		@for (const source of set.sources; key source.type) {
			<source width={width} height={height} srcset={source.srcset} sizes={source.sizes} type={source.type} />
		}
		<img
			width={width}
			height={height}
			role={alt ? undefined : 'presentation'}
			loading={aboveFold ? 'eager' : 'lazy'}
			decoding={aboveFold ? 'auto' : 'async'}
			fetchpriority={aboveFold ? 'high' : 'low'}
			src={set.src}
			srcset={set.srcset}
			sizes={set.sizes}
			alt={alt}
			class={className}
			aria-hidden={hidden ? 'true' : undefined}
			style="background-repeat:no-repeat"
		/>
	</picture>
}

export function UserImg({ objectKey, alt, size, class: className, hidden = false }: {
	readonly objectKey?: string | null;
	readonly alt: string;
	readonly size: number;
	readonly class?: string;
	readonly hidden?: boolean;
}) @{
	<Img src={objectKey ? `/resources/images?objectKey=${encodeURIComponent(objectKey)}` : '/img/user.png'} width={size} height={size} alt={alt} class={className} hidden={hidden} />
}

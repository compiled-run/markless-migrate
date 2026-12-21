// What the original's openimg <Img> renders (avif and webp sources, breakpoints at 640, 768, 1024, 1280 and 1536px,
// through /resources/images), with the original's own getImgSrc for its stored images.
const endpoint = '/resources/images';
const breakpoints = [640, 768, 1024, 1280, 1536];

export const userImgSrc = (objectKey?: string | null) =>
	objectKey ? `${endpoint}?objectKey=${encodeURIComponent(objectKey)}` : '/img/user.png';
export const noteImgSrc = (objectKey: string) => `${endpoint}?objectKey=${encodeURIComponent(objectKey)}`;

function getSrc(src: string, width: number, height: number, fit?: string, format?: string) {
	if (src.startsWith(endpoint)) {
		const [path, query] = src.split('?');
		const params = new URLSearchParams(query);
		params.set('h', height.toString());
		params.set('w', width.toString());
		if (fit) params.set('fit', fit);
		if (format) params.set('format', format);
		return `${path}?${params.toString()}`;
	}
	const params = new URLSearchParams({ src, w: width.toString(), h: height.toString() });
	if (fit) params.set('fit', fit);
	if (format) params.set('format', format);
	return `${endpoint}?${params.toString()}`;
}

export function imgSet(src: string, width: number, height: number, fit?: string) {
	const ratio = width / height;
	const fitting = breakpoints.filter((bp) => bp <= width);
	const set = (format?: string) =>
		fitting.length
			? [...fitting, width].map((w) => `${getSrc(src, w, w / ratio, fit, format)} ${w}w`).join(', ')
			: undefined;
	const sizes = fitting.length ? `${fitting.map((w) => `(max-width: ${w}px) ${w}px`).join(', ')}, ${width}px` : undefined;
	return {
		sources: ['avif', 'webp'].map((format) => ({
			type: `image/${format}`,
			srcset: set(format) ?? getSrc(src, width, height, fit, format),
			sizes: sizes ?? `${width}px`,
		})),
		src: getSrc(src, width, height, fit),
		srcset: set(),
		sizes,
	};
}

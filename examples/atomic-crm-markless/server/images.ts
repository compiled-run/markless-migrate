// Which picture a file is, judged from its own bytes: never from the type or name its sender gave. Only raster formats
// every browser draws; not SVG, which is a document that can carry scripts.
export type RasterType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

export const EXTENSION: Readonly<Record<RasterType, string>> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

export function rasterType(bytes: Uint8Array): RasterType | undefined {
	// Shorter than the smallest header below: not a picture, whatever it starts with.
	if (bytes.length < 16) return undefined;
	// PNG: its signature, then the IHDR chunk, which must come first.
	if (bytes[0] === 0x89 && ascii(bytes, 1, 8) === 'PNG\r\n\x1a\n' && ascii(bytes, 12, 16) === 'IHDR') return 'image/png';
	// JPEG: start of image, then a marker.
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes[3]! >= 0xc0 && bytes[3] !== 0xff) return 'image/jpeg';
	if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') return 'image/gif';
	if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP' && /^VP8[ LX]$/.test(ascii(bytes, 12, 16))) return 'image/webp';
	return undefined;
}

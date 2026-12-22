import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';

const making = new Map<string, Promise<Buffer | null>>();

/** The store: a folder (`PICTURES`), where the two digits at the end of a name pick one of its files, as the local set is made. */
async function original(name: string): Promise<Buffer | null> {
	const number = /-(\d\d)\.jpg$/.exec(name)?.[1];
	return number && process.env.PICTURES
		? readFile(join(process.env.PICTURES, `${number}.jpg`)).catch(() => null)
		: null;
}

/** A picture at one width as WebP, kept on disk after the first time (`PICTURE_CACHE`). */
export async function resized(name: string, width: number): Promise<Buffer | null> {
	const folder = process.env.PICTURE_CACHE;
	const key = createHash('sha256').update(`${width} ${name}`).digest('hex');
	const file = folder && join(folder, `${key}.webp`);
	const kept = file && (await readFile(file).catch(() => null));
	if (kept) return kept;
	let made = making.get(key);
	if (!made) {
		made = (async () => {
			const source = await original(name);
			if (!source) return null;
			const small = await sharp(source)
				.resize({ width, withoutEnlargement: true })
				.webp({ quality: 75 })
				.toBuffer();
			if (file) {
				await mkdir(folder, { recursive: true });
				const part = `${file}.${randomUUID()}`;
				await writeFile(part, small);
				await rename(part, file);
			}
			return small;
		})().finally(() => making.delete(key));
		making.set(key, made);
	}
	return made;
}

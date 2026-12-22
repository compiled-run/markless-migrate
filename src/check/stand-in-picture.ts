/**
 * The picture `--stand-in-pictures` answers with for one on a host `--block` names. Blocked, such a picture is missing on
 * both sides, so they agree on what stands in its place (initials, an empty box) and nothing compares how the picture
 * itself is drawn: cropped, stretched, too small. Each address has one picture, wide, tall or square, the same every time.
 */
export function standInPicture(url: string): string {
	let hash = 7;
	for (const c of url) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
	const [w, h] = ([[240, 60], [60, 240], [120, 120]] as const)[hash % 3]!;
	const hue = (hash >>> 3) % 360;
	// The frame shows a cut edge, the disc a wrong shape.
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="hsl(${hue} 70% 80%)"/><rect x="4" y="4" width="${w - 8}" height="${h - 8}" fill="none" stroke="hsl(${hue} 80% 30%)" stroke-width="8"/><circle cx="${w / 2}" cy="${h / 2}" r="14" fill="hsl(${(hue + 180) % 360} 80% 40%)"/></svg>`;
}

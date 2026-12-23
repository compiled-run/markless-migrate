// Pictures for the demo data's addresses: every logo and avatar in it is on a host the tools do not ask, so without this
// both sides only ever show the initials, and nothing sees how a picture is drawn. Each address always has the same
// picture, wide, tall or square, as a drawn SVG; the hosts themselves are never asked.
export const HOSTS = /marmelab\.com|gravatar\.com|favicon\.show/;
const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function picture(url) {
	const h = hash(url);
	const [w, t] = [[240, 60], [60, 240], [120, 120]][h % 3];
	const hue = (h >>> 3) % 360;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${t}" viewBox="0 0 ${w} ${t}"><rect width="${w}" height="${t}" fill="hsl(${hue} 70% 80%)"/><rect x="4" y="4" width="${w - 8}" height="${t - 8}" fill="none" stroke="hsl(${hue} 80% 30%)" stroke-width="8"/><circle cx="${w / 2}" cy="${t / 2}" r="14" fill="hsl(${(hue + 180) % 360} 80% 40%)"/></svg>`;
}
/** Answers them in this browser context, `wait` ms after each is asked. */
export const showPictures = (context, wait = 0) =>
	context.route(HOSTS, async (route) => {
		if (wait) await new Promise((ok) => setTimeout(ok, wait));
		await route.fulfill({ contentType: 'image/svg+xml', headers: { 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' }, body: picture(route.request().url()) }).catch(() => {});
	});

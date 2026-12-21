// The visitor's time zone, for texts the original writes in the browser and the port on the server. In the browser
// `Date` is already in it; on the server it comes from the `atomic_zone` cookie (document.tsrx's boot script), which
// server/zone.ts reads for the request being answered. Without one, the server's own zone.
type Reader = () => string | undefined;
const zone = () => (globalThis as { __atomicZone?: Reader }).__atomicZone?.();

const formats = new Map<string, Intl.DateTimeFormat>();
function format(timeZone: string): Intl.DateTimeFormat {
	let f = formats.get(timeZone);
	if (!f) formats.set(timeZone, (f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })));
	return f;
}
function parts(at: Date, timeZone: string): [number, number, number, number, number, number, number] {
	const p: Record<string, number> = {};
	for (const { type, value } of format(timeZone).formatToParts(at)) if (type !== 'literal') p[type] = Number(value);
	return [p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!, at.getUTCMilliseconds()];
}

/** A Date whose local getters (and Intl texts without a zone) give the visitor's clock at `value`; now by default. */
export function wall(value?: string | number | Date): Date {
	const at = value === undefined ? new Date() : new Date(value);
	const timeZone = zone();
	return !timeZone || Number.isNaN(at.valueOf()) ? at : new Date(...parts(at, timeZone));
}

/** The moment at which the visitor's clock shows `local` (what `wall` gives, turned back). */
export function instant(local: Date): Date {
	const timeZone = zone();
	if (!timeZone) return local;
	const wanted = Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes(), local.getSeconds(), local.getMilliseconds());
	let at = wanted;
	// Twice: the offset at the first guess can be the other side of a clock change.
	for (let i = 0; i < 2; i++) at -= Date.UTC(...parts(new Date(at), timeZone)) - wanted;
	return new Date(at);
}

// The original's limits (Upstash, a sliding window), counted in this process: a host with many copies counts in each.
const WINDOW = 15 * 60 * 1000;
const limits = { signIn: 5, signUp: 1 };
const counts = new Map<string, number>();
let counted = 0;

export function allowed(what: keyof typeof limits, request: Request, now = Date.now()): boolean {
	const current = Math.floor(now / WINDOW);
	if (current !== counted) {
		for (const key of counts.keys())
			if (Number(key.split(' ', 1)[0]) < current - 1) counts.delete(key);
		counted = current;
	}
	const who = `${what} ${request.headers.get('x-real-ip') ?? 'local'}`;
	const before = Math.floor(
		(1 - (now % WINDOW) / WINDOW) * (counts.get(`${current - 1} ${who}`) ?? 0),
	);
	const held = counts.get(`${current} ${who}`) ?? 0;
	if (before + held >= limits[what]) return false;
	counts.set(`${current} ${who}`, held + 1);
	return true;
}

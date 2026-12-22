// Runs against a started port: SHOP=http://localhost:47380 (deploy/nextfaster/local.sh new postgres | sqlite).
export const SHOP = process.env.SHOP ?? 'http://localhost:47380';

/** One visitor: a cookie jar and nothing else. */
export class Visitor {
	readonly cookies = new Map<string, string>();
	constructor(
		readonly address = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
	) {}

	async ask(path: string, init: RequestInit = {}): Promise<Response> {
		const headers = new Headers(init.headers);
		headers.set('x-real-ip', this.address);
		headers.set('origin', SHOP);
		if (this.cookies.size)
			headers.set('cookie', [...this.cookies].map((pair) => pair.join('=')).join('; '));
		const response = await fetch(SHOP + path, { ...init, headers, redirect: 'manual' });
		for (const line of response.headers.getSetCookie()) {
			const [pair, ...rest] = line.split(';');
			const at = pair!.indexOf('=');
			if (rest.some((part) => /^\s*max-age=0$/i.test(part)))
				this.cookies.delete(pair!.slice(0, at));
			else this.cookies.set(pair!.slice(0, at), pair!.slice(at + 1));
		}
		return response;
	}

	async post<T>(path: string, fields: Record<string, string>): Promise<T> {
		const response = await this.ask(path, {
			method: 'POST',
			body: new URLSearchParams(fields),
			headers: { accept: 'application/json' },
		});
		return (await response.json()) as T;
	}

	who = async () =>
		(await (await this.ask('/api/visitor')).json()) as { name: string | null; count: number };
}

export const name = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
export const unescape = (html: string) => html.replaceAll('&amp;', '&');

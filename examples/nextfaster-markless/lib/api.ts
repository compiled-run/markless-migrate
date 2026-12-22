export type Visitor = { name: string | null; count: number };
export type Credentials = 'sign-in' | 'sign-up';

let asked: Promise<Visitor> | undefined;

/** Asked once in the life of the document; what the visitor does after that answers with the new values itself. */
export function whoAmI(): Promise<Visitor> {
	return (asked ??= fetch('/api/visitor').then((response) => {
		if (!response.ok) throw new Error(`Visitor: ${response.status}`);
		return response.json() as Promise<Visitor>;
	}));
}

/**
 * The cart is one cookie, read and written back by every change, so changes take turns: in this window and, by the browser's
 * own lock, in every other window of this shop. A change sent while another is out would put back the cart from before it.
 */
const inTurn = <T>(work: () => Promise<T>): Promise<T> =>
	navigator.locks ? navigator.locks.request('cart', work) : work();

async function post<T>(path: string, fields: Record<string, string>): Promise<T> {
	const response = await fetch(path, {
		method: 'POST',
		body: new URLSearchParams(fields),
		headers: { accept: 'application/json' },
	});
	if (!response.headers.get('content-type')?.includes('application/json'))
		throw new Error(`${path}: ${response.status}`);
	return response.json() as Promise<T>;
}

export type Added = { message: string; count: number };
const waiting = new Map<string, { quantity: number; answer: Promise<Added> }>();

/** Adds one. Presses made while an earlier change is out go together in the next request. */
export function addToCart(productSlug: string): Promise<Added> {
	const next = waiting.get(productSlug);
	if (next && next.quantity < 99) {
		next.quantity++;
		return next.answer;
	}
	const batch = { quantity: 1, answer: undefined as unknown as Promise<Added> };
	batch.answer = inTurn(() => {
		if (waiting.get(productSlug) === batch) waiting.delete(productSlug);
		return post<Added>('/api/cart/add', { productSlug, quantity: String(batch.quantity) });
	});
	waiting.set(productSlug, batch);
	return batch.answer;
}

export const removeFromCart = (productSlug: string) =>
	inTurn(() => post<{ count: number }>('/api/cart/remove', { productSlug }));

export const enter = (how: Credentials, username: string, password: string) =>
	post<(Visitor & { error?: undefined }) | { error: string }>(`/api/${how}`, {
		username,
		password,
	});

/** Signing out empties the cart, so it takes its turn after the changes already pressed. */
export const signOut = () => inTurn(() => post<Visitor>('/api/sign-out', {}));

export type Found = { slug: string; name: string; image_url: string | null; href: string };

export async function find(text: string, signal: AbortSignal): Promise<Found[]> {
	const response = await fetch(`/api/search?q=${encodeURIComponent(text)}`, { signal });
	if (!response.ok) throw new Error(`Search: ${response.status}`);
	return response.json() as Promise<Found[]>;
}

export type Visitor = { name: string | null; count: number };
export type Credentials = 'sign-in' | 'sign-up';

let latest: Visitor | undefined;
/** What changes said before the first answer to "who is this?"; they know better than it does. */
let early: Partial<Visitor> = {};
const listeners = new Set<(now: Visitor) => void>();

function learned(now: Partial<Visitor>): void {
	if (!latest && (now.name === undefined || now.count === undefined)) {
		early = { ...early, ...now };
		return;
	}
	latest = { ...latest, ...now } as Visitor;
	for (const listener of listeners) listener(latest);
}

/**
 * Tells who this browser is, now and after every change. Asked once in the life of the document (/api/visitor); every change
 * after that is answered with the new values.
 *
 * A listener rather than a write to the shared state by whoever made the change: such a write is lost once the visitor has
 * moved on to another page (nextfaster-LOG, finding 6), and people do add to the cart and go to the order at once.
 */
export function onVisitor(listener: (now: Visitor) => void): () => void {
	listeners.add(listener);
	if (latest) listener(latest);
	else if (listeners.size === 1)
		void fetch('/api/visitor').then(async (response) => {
			if (!response.ok) throw new Error(`Visitor: ${response.status}`);
			const now = (await response.json()) as Visitor;
			if (!latest) learned({ ...now, ...early });
		});
	return () => listeners.delete(listener);
}

/**
 * The cart is one cookie, read and written back by every change, so changes take turns: in this window and, by the browser's
 * own lock, in every other window of this shop. A change sent while another is out would put back the cart from before it.
 */
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
	const change = navigator.locks ? navigator.locks.request('cart', work) : work();
	const settled = change.then(
		() => {},
		() => {},
	);
	unsettled.add(settled);
	void settled.then(() => unsettled.delete(settled));
	return change;
};
const unsettled = new Set<Promise<void>>();

/** How many things are in the cart once every change already pressed has been answered; undefined when nothing has said yet. */
export async function countAfterChanges(): Promise<number | undefined> {
	await Promise.all(unsettled);
	return latest?.count ?? early.count;
}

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

/** A change answers with what the header shows after it. */
async function change<T extends Partial<Visitor> | { error: string }>(
	path: string,
	fields: Record<string, string>,
): Promise<T> {
	const answer = await post<T>(path, fields);
	if (!('error' in answer)) {
		const { name, count } = answer as Partial<Visitor>;
		learned({
			...(name === undefined ? {} : { name }),
			...(count === undefined ? {} : { count }),
		});
	}
	return answer;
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
		return change<Added>('/api/cart/add', { productSlug, quantity: String(batch.quantity) });
	});
	waiting.set(productSlug, batch);
	return batch.answer;
}

export const removeFromCart = (productSlug: string) =>
	inTurn(() => change<{ count: number }>('/api/cart/remove', { productSlug }));

export const enter = (how: Credentials, username: string, password: string) =>
	change<Visitor | { error: string }>(`/api/${how}`, {
		username,
		password,
	});

/** Signing out empties the cart, so it takes its turn after the changes already pressed. */
export const signOut = () => inTurn(() => change<Visitor>('/api/sign-out', {}));

export type Found = { slug: string; name: string; image_url: string | null; href: string };

export async function find(text: string, signal: AbortSignal): Promise<Found[]> {
	const response = await fetch(`/api/search?q=${encodeURIComponent(text)}`, { signal });
	if (!response.ok) throw new Error(`Search: ${response.status}`);
	return response.json() as Promise<Found[]>;
}

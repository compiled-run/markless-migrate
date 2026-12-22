import type { Order } from '../server/cart.ts';

/** The cart with its products. The page asks again by raising `asked`, which a server function cannot be given (nextfaster-LOG, finding 8). */
export async function readOrder(asked: number): Promise<Order> {
	if (import.meta.env.SSR) return (await import('../server/cart.ts')).loadOrder();
	const response = await fetch(`/api/order?asked=${asked}`);
	if (!response.ok) throw new Error('Your order could not be loaded.');
	return response.json() as Promise<Order>;
}

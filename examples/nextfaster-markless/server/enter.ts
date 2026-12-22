import { answer } from './answer.ts';
import { countCart, readCart } from './cart.ts';
import { allowed } from './rate-limit.ts';
import { sessionCookie, type Entered } from './session.ts';

const MISSING = 'String must contain at least 1 character(s)';

/** Signing in and signing up: the same checks in the original's order, then the session cookie. The cart stays. */
export async function enter(
	request: Request,
	what: 'signIn' | 'signUp',
	check: (username: string, password: string) => Promise<Entered>,
	tooMany: string,
): Promise<Response> {
	const form = await request.formData();
	const username = form.get('username');
	const password = form.get('password');
	if (
		typeof username !== 'string' ||
		typeof password !== 'string' ||
		!username ||
		!password ||
		username.length > 100 ||
		password.length > 100
	)
		return answer(request, { error: MISSING }, [], 422);
	if (!allowed(what, request)) return answer(request, { error: tooMany }, [], 429);
	const entered = await check(username, password);
	if (!entered.ok)
		return answer(request, { error: entered.error }, [], what === 'signIn' ? 401 : 409);
	return answer(request, { name: entered.name, count: countCart(readCart(request)) }, [
		await sessionCookie(entered.userId),
	]);
}

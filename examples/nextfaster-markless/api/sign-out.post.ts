import type { EndpointHttpContext } from '@markless/router';
import { answer } from '../server/answer.ts';
import { cookieNames } from '../server/cookies.ts';

/** As the original: every cookie goes, the cart with it. */
export default function signOut({ request }: EndpointHttpContext) {
	const names = new Set([...cookieNames(request), 'session', 'cart']);
	return answer(
		request,
		{ name: null, count: 0 },
		[...names].map((name) => `${name}=; Path=/; Max-Age=0; Secure; SameSite=Lax`),
	);
}

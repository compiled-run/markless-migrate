import type { EndpointHttpContext } from '@markless/router';
import { sessionCookie } from '../../server/sign-in.ts';

export default function close({ request }: EndpointHttpContext) {
	return new Response(null, { status: 204, headers: { 'set-cookie': sessionCookie('', request) } });
}

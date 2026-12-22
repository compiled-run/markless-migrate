import type { EndpointHttpContext } from '@markless/router';
import { enter } from '../server/enter.ts';
import { signIn } from '../server/session.ts';

export default ({ request }: EndpointHttpContext) =>
	enter(request, 'signIn', signIn, 'Too many attempts. Try again later');

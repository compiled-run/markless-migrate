import type { EndpointHttpContext } from '@markless/router';
import { enter } from '../server/enter.ts';
import { signUp } from '../server/session.ts';

export default ({ request }: EndpointHttpContext) =>
	enter(request, 'signUp', signUp, 'Too many signups. Try again later');

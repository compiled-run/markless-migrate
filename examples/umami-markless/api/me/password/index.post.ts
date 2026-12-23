// Written by scripts/api-routes.mjs.
import type { EndpointHttpContext } from '@markless/router';
import { answer } from '@/app/endpoint';
import { POST } from '@/app/api/me/password/route';
import { withSession } from '../../../server/sign-in.ts';

export default function endpoint(http: EndpointHttpContext) {
	return withSession(answer(http, POST), http.request);
}

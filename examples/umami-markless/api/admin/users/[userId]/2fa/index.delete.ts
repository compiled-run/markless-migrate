// Written by scripts/api-routes.mjs.
import type { EndpointHttpContext } from '@markless/router';
import { answer } from '@/app/endpoint';
import { DELETE } from '@/app/api/admin/users/[userId]/2fa/route';

export default function endpoint(http: EndpointHttpContext) {
	return answer(http, DELETE);
}

// Written by scripts/api-routes.mjs.
import type { EndpointHttpContext } from '@markless/router';
import { answer } from '@/app/endpoint';
import { POST } from '@/app/api/admin/teams/[teamId]/2fa/route';

export default function endpoint(http: EndpointHttpContext) {
	return answer(http, POST);
}

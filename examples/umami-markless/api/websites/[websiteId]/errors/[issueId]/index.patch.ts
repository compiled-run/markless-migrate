// Written by scripts/api-routes.mjs.
import type { EndpointHttpContext } from '@markless/router';
import { answer } from '@/app/endpoint';
import { PATCH } from '@/app/api/websites/[websiteId]/errors/[issueId]/route';

export default function endpoint(http: EndpointHttpContext) {
	return answer(http, PATCH);
}

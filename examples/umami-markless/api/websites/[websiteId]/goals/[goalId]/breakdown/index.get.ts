// Written by scripts/api-routes.mjs.
import type { EndpointHttpContext } from '@markless/router';
import { answer } from '@/app/endpoint';
import { GET } from '@/app/api/websites/[websiteId]/goals/[goalId]/breakdown/route';

export default function endpoint(http: EndpointHttpContext) {
	return answer(http, GET);
}

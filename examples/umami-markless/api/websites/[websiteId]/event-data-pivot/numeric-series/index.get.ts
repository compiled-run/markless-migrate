// Written by scripts/api-routes.mjs.
import type { EndpointHttpContext } from '@markless/router';
import { answer } from '@/app/endpoint';
import { GET } from '@/app/api/websites/[websiteId]/event-data-pivot/numeric-series/route';

export default function endpoint(http: EndpointHttpContext) {
	return answer(http, GET);
}

import type { EndpointHttpContext } from '@markless/router';

type Handler = (request: Request, context: { params: Promise<any> }) => Response | Promise<Response>;

/** Runs one of the original's route handlers, which take a web Request and answer a web Response, for an api/ file. */
export function answer({ request, params }: Pick<EndpointHttpContext, 'request' | 'params'>, handler: Handler) {
  return handler(request, { params: Promise.resolve(params) });
}
